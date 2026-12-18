"""Native customer-care contract: ownership, persistence, staff verification and retries."""
import os
import tempfile
import unittest
from pathlib import Path
from io import BytesIO

_temp = tempfile.TemporaryDirectory(prefix="avtovozom-garage-tests-")
os.environ.setdefault("DATABASE_URL", "sqlite:///" + str(Path(_temp.name) / "bootstrap.sqlite"))
os.environ["GARAGE_PRIVATE_ROOT"] = str(Path(_temp.name) / "private")

from fastapi import FastAPI, Depends, Header, HTTPException
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import create_engine, select, func
from sqlalchemy.orm import sessionmaker, joinedload
from sqlalchemy.pool import StaticPool

from app.db import Base, get_db
from app.models import User, Role, Chat, ChatMessage
from app.garage import create_garage_router, GarageServiceRequest, GarageBodyLimit


class GarageContract(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        relevant = [table for name, table in Base.metadata.tables.items() if name.startswith("garage_") or name in ("roles", "users", "chats", "chat_messages")]
        Base.metadata.create_all(self.engine, tables=relevant)
        self.Session = sessionmaker(self.engine)
        with self.Session() as db:
            db.add_all([Role(id=1, code="client", name="Клиент"), Role(id=2, code="admin", name="Менеджер")])
            db.flush()
            for uid in [1, 2, 3]:
                db.add(User(id=uid, email=f"test{uid}@example.invalid", full_name=f"Клиент {uid}", password_hash="not-a-real-password", role_id=2 if uid == 3 else 1))
            db.commit()

        def get_test_db():
            with self.Session() as db:
                yield db

        def account(x_test_user: int = Header(default=1), db=Depends(get_db)):
            return db.scalar(select(User).options(joinedload(User.role)).where(User.id == x_test_user))

        def staff(user=Depends(account)):
            if user.role.code != "admin":
                raise HTTPException(403)
            return user

        def chat(db, uid):
            item = db.scalar(select(Chat).where(Chat.user_id == uid, Chat.chat_type == "platform"))
            if item is None:
                item = Chat(user_id=uid, chat_type="platform")
                db.add(item)
                db.flush()
            return item

        app = FastAPI()
        app.add_middleware(GarageBodyLimit)
        app.dependency_overrides[get_db] = get_test_db
        app.include_router(create_garage_router(account, staff, chat))
        self.client = TestClient(app)
        self.vehicle = self.client.post("/garage/vehicles", json={"brand": "BMW", "model": "320Li M", "year": 2022, "mileage_km": 40000, "purchase_claimed": True}).json()
        self.vid = self.vehicle["id"]

    def tearDown(self):
        self.client.close()
        self.engine.dispose()

    def service(self, **values):
        payload = {"vehicle_id": self.vid, "kind": "parts", "description": "Переднее правое крыло", "idempotency_key": "test_request_retry_000001"}
        return self.client.post("/garage/services", json={**payload, **values})

    def test_new_account_can_open_an_empty_garage(self):
        response = self.client.get("/garage", headers={"X-Test-User": "2"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"avatar_url": None, "vehicles": []})
        saved = self.client.get("/garage")
        self.assertEqual(saved.status_code, 200)
        self.assertEqual([car["id"] for car in saved.json()["vehicles"]], [self.vid])

    def test_purchase_claim_does_not_grant_priority(self):
        self.assertFalse(self.vehicle["purchase_verified"])
        self.assertFalse(self.service().json()["priority"])
        rejected = self.client.patch(f"/garage/vehicles/{self.vid}", json={"mileage_km": 40000, "purchase_verified": True})
        self.assertEqual(rejected.status_code, 422)
        self.assertEqual(self.client.patch(f"/staff/garage/vehicles/{self.vid}", json={"purchase_verified": True}).status_code, 403)

    def test_accounts_are_isolated(self):
        headers = {"x-test-user": "2"}
        self.assertEqual(self.client.get("/garage", headers=headers).json()["vehicles"], [])
        self.assertEqual(self.client.get(f"/garage/vehicles/{self.vid}", headers=headers).status_code, 404)
        self.assertEqual(self.client.patch(f"/garage/vehicles/{self.vid}", headers=headers, json={"mileage_km": 45000}).status_code, 404)
        self.assertEqual(self.client.post("/garage/services", headers=headers, json={"vehicle_id": self.vid, "kind": "support", "description": "Тест", "idempotency_key": "other_customer_key_001"}).status_code, 404)

    def test_verified_purchase_enables_priority_and_context(self):
        self.client.post(f"/garage/vehicles/{self.vid}/events", json={"kind": "maintenance", "title": "Замена масла", "body": "Фильтр и масло", "mileage_km": 41000})
        response = self.client.patch(f"/staff/garage/vehicles/{self.vid}", headers={"x-test-user": "3"}, json={"purchase_verified": True, "purchase_date": "2026-10-01"})
        self.assertEqual(response.status_code, 200)
        self.assertTrue(self.service().json()["priority"])
        with self.Session() as db:
            text = db.scalar(select(ChatMessage.text))
            self.assertIn("ПРИОРИТЕТ", text)
            self.assertIn("BMW 320Li M", text)
            self.assertIn("Замена масла", text)
            self.assertIn("2026-10-01", text)

    def test_retry_is_idempotent_and_payload_conflict_is_explicit(self):
        a = self.service()
        b = self.service()
        self.assertEqual(a.status_code, 201)
        self.assertEqual(a.json()["id"], b.json()["id"])
        self.assertEqual(self.service(description="Другое обращение").status_code, 409)
        with self.Session() as db:
            self.assertEqual(db.scalar(select(func.count()).select_from(ChatMessage)), 1)
            self.assertEqual(db.scalar(select(func.count()).select_from(GarageServiceRequest)), 1)

    def test_order_updates_are_real_and_staff_only(self):
        update = {"stage": 2, "total_rub": 3220000, "paid_rub": 1000000, "next_payment_rub": 345000, "next_due_at": "2026-12-20"}
        self.assertEqual(self.client.patch(f"/staff/garage/vehicles/{self.vid}", json=update).status_code, 403)
        response = self.client.patch(f"/staff/garage/vehicles/{self.vid}", headers={"x-test-user": "3"}, json=update)
        self.assertEqual(response.status_code, 200, response.text)
        order = self.client.get(f"/garage/vehicles/{self.vid}").json()["vehicle"]["order"]
        self.assertEqual((order["stage"], order["next_payment_rub"]), (2, 345000))
        self.assertEqual(self.client.patch(f"/staff/garage/vehicles/{self.vid}", headers={"x-test-user": "3"}, json={"paid_rub": 4000000}).status_code, 422)

    def test_private_media_persists_and_is_not_shared_between_users(self):
        buffer = BytesIO()
        Image.new("RGB", (512, 512), "blue").save(buffer, "JPEG")
        response = self.client.post("/garage/profile/avatar", files={"file": ("avatar.jpg", buffer.getvalue(), "image/jpeg")})
        self.assertEqual(response.status_code, 200, response.text)
        url = response.json()["avatar_url"]
        self.assertEqual(self.client.get("/garage").json()["avatar_url"], url)
        self.assertEqual(self.client.get(url).status_code, 200)
        self.assertEqual(self.client.get(url, headers={"x-test-user": "2"}).status_code, 404)
        self.assertEqual(self.client.get(url, headers={"x-test-user": "3"}).status_code, 200)
        self.assertIn("no-store", self.client.get(url).headers["cache-control"])

    def test_unknown_paid_amount_is_not_reported_as_zero(self):
        staff = {"x-test-user": "3"}
        response = self.client.patch(f"/staff/garage/vehicles/{self.vid}", headers=staff, json={"stage": 1, "total_rub": 3220000})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertIsNone(response.json()["order"]["paid_rub"])
        response = self.client.patch(f"/staff/garage/vehicles/{self.vid}", headers=staff, json={"paid_rub": 0})
        self.assertEqual(response.json()["order"]["paid_rub"], 0)
        response = self.client.patch(f"/staff/garage/vehicles/{self.vid}", headers=staff, json={"paid_rub": None})
        self.assertIsNone(response.json()["order"]["paid_rub"])

    def test_disguised_executable_is_rejected(self):
        response = self.client.post(f"/garage/vehicles/{self.vid}/files", files={"file": ("photo.jpg", b"MZ not an image", "image/jpeg")})
        self.assertEqual(response.status_code, 415)

    def test_documents_keep_original_bytes_and_staff_upload_belongs_to_customer(self):
        buffer = BytesIO()
        Image.new("RGB", (60, 80), "green").save(buffer, "PNG")
        original = buffer.getvalue()
        response = self.client.post(f"/garage/vehicles/{self.vid}/files", headers={"x-test-user": "3"}, files={"file": ("document.png", original, "image/png")})
        self.assertEqual(response.status_code, 201, response.text)
        url = response.json()["url"]
        self.assertEqual(self.client.get(url).content, original)
        self.assertEqual(self.client.get(url, headers={"x-test-user": "2"}).status_code, 404)
        details = self.client.get(f"/garage/vehicles/{self.vid}", headers={"x-test-user": "3"})
        self.assertEqual(details.status_code, 200)
        self.assertEqual(details.json()["customer"]["id"], 1)

    def test_vehicle_photo_is_not_listed_as_a_document(self):
        buffer = BytesIO()
        Image.new("RGB", (1200, 750), "white").save(buffer, "JPEG")
        response = self.client.post(f"/garage/vehicles/{self.vid}/photo", files={"file": ("car.jpg", buffer.getvalue(), "image/jpeg")})
        self.assertEqual(response.status_code, 200)
        self.assertIsNotNone(response.json()["photo_url"])
        self.assertEqual(self.client.get(f"/garage/vehicles/{self.vid}").json()["files"], [])

    def test_oversized_body_is_rejected_before_parsing(self):
        response = self.client.post("/garage/profile/avatar", content=b"x", headers={"content-length": str(20*1024*1024)})
        self.assertEqual(response.status_code, 413)

    def test_resolved_service_and_revoked_purchase_update_priority(self):
        item = self.service().json()
        staff = {"x-test-user": "3"}
        self.client.patch(f"/staff/garage/vehicles/{self.vid}", headers=staff, json={"purchase_verified": True})
        self.assertTrue(self.client.get("/staff/garage", headers=staff).json()["services"][0]["priority"])
        self.client.patch(f"/staff/garage/vehicles/{self.vid}", headers=staff, json={"purchase_verified": False})
        self.assertFalse(self.client.get("/staff/garage", headers=staff).json()["services"][0]["priority"])
        result = self.client.patch(f"/staff/garage/services/{item['id']}", headers=staff, json={"status": "resolved"})
        self.assertEqual(result.json()["status"], "resolved")


if __name__ == "__main__":
    unittest.main(verbosity=2)
