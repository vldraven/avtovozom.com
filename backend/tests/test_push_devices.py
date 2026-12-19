"""Authenticated API -> SQLite -> Expo transport, with no external deliveries."""
import unittest
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db import get_db
from app.main import app
from app.models import CalculationRequest, Chat, ChatMessage, DealerOffer, Role, User, UserPushDevice
from app.push_notify import get_user_push_tokens, send_push_to_user
from app.security import create_access_token


class PushDevicesTest(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        for table in (Role, User, CalculationRequest, DealerOffer, Chat, ChatMessage, UserPushDevice):
            table.__table__.create(self.engine)
        self.db = sessionmaker(bind=self.engine)()
        for i, name in enumerate(("user", "admin"), 1):
            self.db.add(Role(id=i, code=name, name=name))
            self.db.add(User(id=i, email=f"{name}@example.invalid", password_hash="unused",
                             full_name=name, email_verified=True, role_id=i))
        self.db.add(Chat(id=5, user_id=1, chat_type="platform", status="open"))
        self.db.add(CalculationRequest(id=9, user_id=1, user_name="test", user_contact="test",
                                       status="open", source="freeform", comment="test"))
        self.db.commit()
        app.dependency_overrides[get_db] = lambda: self.db
        self.http = TestClient(app)
        self.addCleanup(self.engine.dispose)
        self.addCleanup(self.db.close)
        self.addCleanup(self.http.close)
        self.addCleanup(app.dependency_overrides.pop, get_db)
        # Patch only external httpx.Client.post, not TestClient's request transport.
        client = patch("app.push_notify.httpx.Client")
        self.addCleanup(client.stop)
        self.post = client.start().return_value.__enter__.return_value.post
        self.post.return_value = httpx.Response(200, json={"data": [{"status": "ok", "id": "ticket"}]},
                                                 request=httpx.Request("POST", "https://example.invalid"))

    def auth(self, uid):
        return {"Authorization": f"Bearer {create_access_token(str(uid))}"}

    def register(self, uid, token="ExpoPushToken[local-test]"):
        res = self.http.post("/devices/register", headers=self.auth(uid),
                             json={"push_token": token, "platform": "ios", "device_name": "test"})
        self.assertEqual(res.status_code, 200, res.text)
        self.assertTrue(res.json()["ok"])

    def test_login_switch_preserves_other_devices(self):
        self.register(1)
        self.register(1)
        self.register(1, "ExpoPushToken[second]")
        self.assertEqual(len(get_user_push_tokens(self.db, 1)), 2)
        self.register(2)
        self.assertEqual(get_user_push_tokens(self.db, 1), ["ExpoPushToken[second]"])
        for uid, expected in [(1, 1), (2, 0)]:
            res = self.http.delete("/devices/ExpoPushToken%5Blocal-test%5D", headers=self.auth(uid))
            self.assertEqual(res.status_code, 200)
            self.assertEqual(len(get_user_push_tokens(self.db, 2)), expected)

    def test_guest_cannot_register(self):
        response = self.http.post("/devices/register", json={"push_token":"ExpoPushToken[test]", "platform":"ios"})
        self.assertEqual(response.status_code, 401)

    @patch("app.main.schedule_chat_email_notification")
    def test_manager_chat_targets_only_its_customer(self, email):
        self.register(1)
        self.register(2, "ExpoPushToken[staff]")
        res = self.http.post("/chats/5/messages", headers=self.auth(2), data={"text": "private-message"})
        self.assertEqual(res.status_code, 200, res.text)
        self.post.assert_called_once()
        payload = self.post.call_args.kwargs["json"]
        self.assertEqual(len(payload), 1)
        self.assertEqual(payload[0]["to"], "ExpoPushToken[local-test]")
        self.assertEqual(payload[0]["data"], {"chat_id":5, "recipient_id":1})
        self.assertNotIn("private-message", str(payload))

    def test_offer(self):
        self.register(1)
        res = self.http.post("/requests/9/offers", headers=self.auth(2),
                             json={"total_price":10, "terms_text":"test", "currency":"RUB"})
        self.assertEqual(res.status_code, 200, res.text)
        self.assertEqual(self.post.call_args.kwargs["json"][0]["data"], {"request_id":9, "recipient_id":1})

    def test_invalid_ticket_is_visible_without_token_or_chat_body(self):
        self.register(1)
        self.post.return_value = httpx.Response(200, json={"data":[{
            "status":"error", "message":"ExpoPushToken[local-test]", "details":{"error":"InvalidCredentials"}
        }]}, request=httpx.Request("POST", "https://example.invalid"))
        with self.assertLogs("app.push_notify", level="WARNING") as logs:
            send_push_to_user(self.engine, user_id=1, title="Title", body="private-message")
        self.assertIn("InvalidCredentials", str(logs.output))
        self.assertNotIn("local-test", str(logs.output))
        self.assertNotIn("private-message", str(logs.output))

    def test_no_target_and_network_failure(self):
        send_push_to_user(self.engine, user_id=1, title="Title", body="private-message")
        self.post.assert_not_called()
        self.register(1)
        self.post.side_effect = httpx.ConnectTimeout("hidden")
        with self.assertLogs("app.push_notify", level="WARNING") as logs:
            send_push_to_user(self.engine, user_id=1, title="Title", body="private-message")
        self.assertNotIn("hidden", str(logs.output))
