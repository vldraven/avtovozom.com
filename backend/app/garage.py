"""Account-owned vehicles and after-sales care. Existing catalogue/auth/chat stay unchanged.

Only new tables are used. A purchase claim never grants priority. Staff must verify it.
Private images/documents live outside the publicly mounted MEDIA_ROOT.
"""
from datetime import date, datetime
from io import BytesIO
import os
from pathlib import Path
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from starlette.responses import JSONResponse
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, select
from sqlalchemy.orm import Mapped, Session, mapped_column
from sqlalchemy.exc import IntegrityError

from .db import Base, get_db
from .models import ChatMessage, User

STAGES = ["Договор и аванс", "Проверка и покупка", "Доставка к границе", "Таможня в России", "Доставка и выдача"]
CARE_TITLES = {"parts": "Запчасти", "maintenance": "Техническое обслуживание", "upgrade": "Русификация и доработки", "trip": "Подготовка к поездке", "support": "Помощь по автомобилю", "purchase_verification": "Подтверждение покупки"}
CASE_STATUSES = {"new": "Принято", "in_progress": "В работе", "waiting": "Ожидаем ответ", "resolved": "Завершено"}


class GarageProfile(Base):
    __tablename__ = "garage_profiles"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    avatar_file_id: Mapped[str | None] = mapped_column(String(32), nullable=True)


class GarageVehicle(Base):
    __tablename__ = "garage_vehicles"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    brand: Mapped[str] = mapped_column(String(80))
    model: Mapped[str] = mapped_column(String(120))
    year: Mapped[int] = mapped_column(Integer)
    mileage_km: Mapped[int] = mapped_column(Integer, default=0)
    vin: Mapped[str] = mapped_column(String(32), default="")
    photo_file_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    purchase_claimed: Mapped[bool] = mapped_column(Boolean, default=False)
    purchase_verified_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    purchase_date: Mapped[date | None] = mapped_column(nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class GarageOrder(Base):
    __tablename__ = "garage_orders"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("garage_vehicles.id"), unique=True)
    stage: Mapped[int] = mapped_column(Integer, default=0)
    delivered: Mapped[bool] = mapped_column(Boolean, default=False)
    origin: Mapped[str] = mapped_column(String(120), default="Китай")
    destination: Mapped[str] = mapped_column(String(120), default="Россия")
    total_rub: Mapped[int | None] = mapped_column(Integer, nullable=True)
    paid_rub: Mapped[int | None] = mapped_column(Integer, nullable=True)
    next_payment_rub: Mapped[int | None] = mapped_column(Integer, nullable=True)
    next_due_at: Mapped[date | None] = mapped_column(nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class GarageEvent(Base):
    __tablename__ = "garage_events"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("garage_vehicles.id"), index=True)
    actor_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    kind: Mapped[str] = mapped_column(String(32))
    title: Mapped[str] = mapped_column(String(160))
    body: Mapped[str] = mapped_column(Text, default="")
    mileage_km: Mapped[int | None] = mapped_column(Integer, nullable=True)
    happened_at: Mapped[date] = mapped_column(default=date.today)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class GarageFile(Base):
    __tablename__ = "garage_files"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    vehicle_id: Mapped[int | None] = mapped_column(ForeignKey("garage_vehicles.id"), nullable=True, index=True)
    original_name: Mapped[str] = mapped_column(String(160))
    content_type: Mapped[str] = mapped_column(String(80))
    disk_name: Mapped[str] = mapped_column(String(64))
    purpose: Mapped[str] = mapped_column(String(16), default="document")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class GarageServiceRequest(Base):
    __tablename__ = "garage_service_requests"
    __table_args__ = (UniqueConstraint("user_id", "idempotency_key", name="uq_garage_service_retry"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("garage_vehicles.id"), index=True)
    chat_id: Mapped[int] = mapped_column(ForeignKey("chats.id"), index=True)
    kind: Mapped[str] = mapped_column(String(32))
    description: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(32), default="new")
    priority: Mapped[bool] = mapped_column(Boolean, default=False)
    idempotency_key: Mapped[str] = mapped_column(String(80))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class VehicleInput(Input):
    brand: str = Field(min_length=1, max_length=80)
    model: str = Field(min_length=1, max_length=120)
    year: int = Field(ge=1900, le=2100)
    mileage_km: int = Field(default=0, ge=0, le=10_000_000)
    vin: str = Field(default="", max_length=32, pattern=r"^[A-Za-z0-9-]*$")
    purchase_claimed: bool = False


class VehiclePatch(Input):
    mileage_km: int = Field(ge=0, le=10_000_000)


class EventInput(Input):
    kind: Literal["maintenance", "note", "trip"]
    title: str = Field(min_length=1, max_length=160)
    body: str = Field(default="", max_length=5000)
    mileage_km: int | None = Field(default=None, ge=0, le=10_000_000)
    happened_at: date = Field(default_factory=date.today)


class ServiceInput(Input):
    vehicle_id: int
    kind: Literal["parts", "maintenance", "upgrade", "trip", "support", "purchase_verification"]
    description: str = Field(min_length=3, max_length=5000)
    idempotency_key: str = Field(min_length=16, max_length=80, pattern=r"^[A-Za-z0-9_-]+$")


class StaffOrderInput(Input):
    purchase_verified: bool | None = None
    purchase_date: date | None = None
    stage: int | None = Field(default=None, ge=0, le=4)
    delivered: bool | None = None
    origin: str | None = Field(default=None, min_length=1, max_length=120)
    destination: str | None = Field(default=None, min_length=1, max_length=120)
    total_rub: int | None = Field(default=None, ge=0, le=1_000_000_000)
    paid_rub: int | None = Field(default=None, ge=0, le=1_000_000_000)
    next_payment_rub: int | None = Field(default=None, ge=0, le=1_000_000_000)
    next_due_at: date | None = None


class ServiceStatusInput(Input):
    status: Literal["new", "in_progress", "waiting", "resolved"]


def file_url(file_id):
    return f"/garage/files/{file_id}" if file_id else None


def row_dict(row, fields):
    return {name: getattr(row, name) for name in fields.split()}


def vehicle_out(db, vehicle):
    out = row_dict(vehicle, "id brand model year mileage_km vin purchase_claimed purchase_date created_at")
    out["photo_url"] = file_url(vehicle.photo_file_id)
    out["owner_user_id"] = vehicle.user_id
    out["purchase_verified"] = vehicle.purchase_verified_at is not None
    order = db.scalar(select(GarageOrder).where(GarageOrder.vehicle_id == vehicle.id))
    out["order"] = None if order is None else {
        **row_dict(order, "id stage delivered origin destination total_rub paid_rub next_payment_rub next_due_at updated_at"),
        "code": f"АВ-{order.id:05d}", "stages": STAGES,
    }
    return out


def enrich_chat_priority(db, items):
    if not items:
        return items
    ids = set(db.scalars(select(GarageServiceRequest.chat_id).where(
        GarageServiceRequest.chat_id.in_([item.id for item in items]),
        GarageServiceRequest.priority.is_(True), GarageServiceRequest.status != "resolved",
    )).all())
    for item in items:
        item.priority_service = item.id in ids
    return sorted(items, key=lambda item: not item.priority_service)


def create_garage_router(current_user_dependency, staff_dependency, ensure_platform_chat):
    router = APIRouter(tags=["garage"])
    storage = Path(os.environ.get("GARAGE_PRIVATE_ROOT", "/app/private-garage"))

    def vehicle_for(db, user, vehicle_id, *, staff=False):
        vehicle = db.get(GarageVehicle, vehicle_id)
        if not vehicle or (vehicle.user_id != user.id and not staff):
            raise HTTPException(404, "Автомобиль не найден")
        return vehicle

    def event_out(event):
        return row_dict(event, "id kind title body mileage_km happened_at created_at")

    def service_out(item):
        return row_dict(item, "id vehicle_id chat_id kind description status priority created_at")

    @router.get("/garage")
    def garage(db: Session = Depends(get_db), user: User = Depends(current_user_dependency)):
        profile = db.get(GarageProfile, user.id)
        vehicles = db.scalars(select(GarageVehicle).where(GarageVehicle.user_id == user.id).order_by(GarageVehicle.created_at.desc())).all()
        return {"avatar_url": file_url(profile.avatar_file_id) if profile else None,
                "vehicles": [vehicle_out(db, vehicle) for vehicle in vehicles]}

    @router.post("/garage/vehicles", status_code=201)
    def add_vehicle(data: VehicleInput, db: Session = Depends(get_db), user: User = Depends(current_user_dependency)):
        vehicle = GarageVehicle(user_id=user.id, **data.model_dump())
        db.add(vehicle)
        db.flush()
        db.add(GarageEvent(vehicle_id=vehicle.id, actor_user_id=user.id, kind="created", title="Автомобиль добавлен в гараж"))
        db.commit()
        return vehicle_out(db, vehicle)

    @router.get("/garage/vehicles/{vehicle_id}")
    def details(vehicle_id: int, db: Session = Depends(get_db), user: User = Depends(current_user_dependency)):
        vehicle = vehicle_for(db, user, vehicle_id, staff=user.role.code in ("admin", "moderator"))
        events = db.scalars(select(GarageEvent).where(GarageEvent.vehicle_id == vehicle_id).order_by(GarageEvent.happened_at.desc(), GarageEvent.id.desc()).limit(200)).all()
        services = db.scalars(select(GarageServiceRequest).where(GarageServiceRequest.vehicle_id == vehicle_id).order_by(GarageServiceRequest.id.desc()).limit(100)).all()
        files = db.scalars(select(GarageFile).where(GarageFile.vehicle_id == vehicle_id, GarageFile.purpose == "document").order_by(GarageFile.created_at.desc()).limit(100)).all()
        owner = db.get(User, vehicle.user_id)
        profile = db.get(GarageProfile, vehicle.user_id)
        customer = {"id": owner.id, "full_name": owner.full_name, "email": owner.email, "phone": owner.phone,
                    "registered_at": owner.created_at, "avatar_url": file_url(profile.avatar_file_id) if profile else None}
        return {"vehicle": vehicle_out(db, vehicle), "customer": customer, "events": [event_out(e) for e in events],
                "services": [service_out(s) for s in services],
                "files": [{"id": f.id, "name": f.original_name, "url": file_url(f.id), "content_type": f.content_type} for f in files]}

    @router.patch("/garage/vehicles/{vehicle_id}")
    def mileage(vehicle_id: int, data: VehiclePatch, db: Session = Depends(get_db), user: User = Depends(current_user_dependency)):
        vehicle = vehicle_for(db, user, vehicle_id, staff=user.role.code in ("admin", "moderator"))
        vehicle.mileage_km = data.mileage_km
        db.add(GarageEvent(vehicle_id=vehicle.id, actor_user_id=user.id, kind="mileage", title="Обновлён пробег", mileage_km=data.mileage_km))
        db.commit()
        return vehicle_out(db, vehicle)

    @router.post("/garage/vehicles/{vehicle_id}/events", status_code=201)
    def add_event(vehicle_id: int, data: EventInput, db: Session = Depends(get_db), user: User = Depends(current_user_dependency)):
        vehicle = vehicle_for(db, user, vehicle_id, staff=user.role.code in ("admin", "moderator"))
        event = GarageEvent(vehicle_id=vehicle.id, actor_user_id=user.id, **data.model_dump())
        db.add(event)
        if data.mileage_km is not None:
            vehicle.mileage_km = max(vehicle.mileage_km, data.mileage_km)
        db.commit()
        return event_out(event)

    async def save_file(upload, db, user, vehicle_id=None, *, photo=False):
        raw = await upload.read(8 * 1024 * 1024 + 1)
        if not raw or len(raw) > 8 * 1024 * 1024:
            raise HTTPException(413, "Выберите файл до 8 МБ")
        content_type, extension = "application/pdf", ".pdf"
        if photo or not raw.startswith(b"%PDF-"):
            try:
                with Image.open(BytesIO(raw)) as image:
                    if image.width * image.height > 60_000_000:
                        raise HTTPException(413, "Слишком большое изображение")
                    image.load()
                    if photo:
                        image = image.convert("RGB")
                        image.thumbnail((1600, 1600))
                        output = BytesIO()
                        image.save(output, format="JPEG", quality=88)
                        raw = output.getvalue()
                        content_type, extension = "image/jpeg", ".jpg"
                    else:
                        image_types = {"JPEG": ("image/jpeg", ".jpg"), "PNG": ("image/png", ".png"), "WEBP": ("image/webp", ".webp")}
                        if image.format not in image_types:
                            raise HTTPException(415, "Подойдёт JPG, PNG, WebP или PDF")
                        content_type, extension = image_types[image.format]
            except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
                raise HTTPException(415, "Подойдёт изображение или PDF")
        file_id = uuid4().hex
        storage.mkdir(parents=True, exist_ok=True)
        disk_name = file_id + extension
        with (storage / disk_name).open("xb") as target:
            target.write(raw)
        owner_id = db.get(GarageVehicle, vehicle_id).user_id if vehicle_id else user.id
        record = GarageFile(id=file_id, user_id=owner_id, vehicle_id=vehicle_id,
                            purpose=("avatar" if vehicle_id is None else "photo") if photo else "document",
                            original_name=(Path(upload.filename or "Файл").name[:150]), content_type=content_type, disk_name=disk_name)
        db.add(record)
        db.flush()
        return record

    @router.post("/garage/profile/avatar")
    async def avatar(file: UploadFile = File(...), db: Session = Depends(get_db), user: User = Depends(current_user_dependency)):
        record = await save_file(file, db, user, photo=True)
        profile = db.get(GarageProfile, user.id)
        if profile is None:
            profile = GarageProfile(user_id=user.id)
            db.add(profile)
        profile.avatar_file_id = record.id
        db.commit()
        return {"avatar_url": file_url(record.id)}

    @router.post("/garage/vehicles/{vehicle_id}/photo")
    async def photo(vehicle_id: int, file: UploadFile = File(...), db: Session = Depends(get_db), user: User = Depends(current_user_dependency)):
        vehicle = vehicle_for(db, user, vehicle_id, staff=user.role.code in ("admin", "moderator"))
        record = await save_file(file, db, user, vehicle_id, photo=True)
        vehicle.photo_file_id = record.id
        db.commit()
        return vehicle_out(db, vehicle)

    @router.post("/garage/vehicles/{vehicle_id}/files", status_code=201)
    async def document(vehicle_id: int, file: UploadFile = File(...), db: Session = Depends(get_db), user: User = Depends(current_user_dependency)):
        vehicle_for(db, user, vehicle_id, staff=user.role.code in ("admin", "moderator"))
        record = await save_file(file, db, user, vehicle_id)
        db.add(GarageEvent(vehicle_id=vehicle_id, actor_user_id=user.id, kind="document", title="Добавлен документ", body=record.original_name))
        db.commit()
        return {"id": record.id, "url": file_url(record.id)}

    @router.get("/garage/files/{file_id}")
    def get_file(file_id: str, db: Session = Depends(get_db), user: User = Depends(current_user_dependency)):
        record = db.get(GarageFile, file_id)
        if not record or (record.user_id != user.id and user.role.code not in ("admin", "moderator")):
            raise HTTPException(404, "Файл не найден")
        path = storage / record.disk_name
        if not path.is_file():
            raise HTTPException(404, "Файл не найден")
        return FileResponse(path, media_type=record.content_type, filename=record.original_name,
                            headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"})

    @router.post("/garage/services", status_code=201)
    def service(data: ServiceInput, db: Session = Depends(get_db), user: User = Depends(current_user_dependency)):
        vehicle = vehicle_for(db, user, data.vehicle_id)
        prior = db.scalar(select(GarageServiceRequest).where(GarageServiceRequest.user_id == user.id, GarageServiceRequest.idempotency_key == data.idempotency_key))
        if prior:
            if (prior.vehicle_id, prior.kind, prior.description) != (data.vehicle_id, data.kind, data.description):
                raise HTTPException(409, "Повторите отправку из нового обращения")
            return service_out(prior)
        chat = ensure_platform_chat(db, user.id)
        db.flush()
        item = GarageServiceRequest(user_id=user.id, vehicle_id=vehicle.id, chat_id=chat.id, kind=data.kind,
                                    description=data.description, idempotency_key=data.idempotency_key,
                                    priority=vehicle.purchase_verified_at is not None)
        db.add(item)
        try:
            db.flush()
        except IntegrityError:
            db.rollback()
            prior = db.scalar(select(GarageServiceRequest).where(GarageServiceRequest.user_id == user.id, GarageServiceRequest.idempotency_key == data.idempotency_key))
            if prior and (prior.vehicle_id, prior.kind, prior.description) == (data.vehicle_id, data.kind, data.description):
                return service_out(prior)
            raise HTTPException(409, "Обновите обращение и попробуйте ещё раз")
        events = db.scalars(select(GarageEvent).where(GarageEvent.vehicle_id == vehicle.id).order_by(GarageEvent.id.desc()).limit(8)).all()
        lines = [f"Обращение по обслуживанию №{item.id}" + (" · ПРИОРИТЕТ" if item.priority else ""),
                 f"Клиент: {user.full_name or user.display_name} · аккаунт #{user.id}",
                 f"Автомобиль: {vehicle.brand} {vehicle.model}, {vehicle.year}, {vehicle.mileage_km} км",
                 f"Покупка у Avtovozom: {'подтверждена' if item.priority else 'не подтверждена'}"]
        if vehicle.purchase_date:
            lines.append(f"Дата покупки: {vehicle.purchase_date.isoformat()}")
        if vehicle.vin:
            lines.append(f"VIN: {vehicle.vin}")
        lines += [f"Тема: {CARE_TITLES[data.kind]}", data.description, "История автомобиля:"]
        lines += [f"{e.happened_at.isoformat()} · {e.title}: {e.body[:400]}" for e in reversed(events)]
        db.add(ChatMessage(chat_id=chat.id, sender_user_id=user.id, message_type="text", text="\n".join(lines)))
        chat.last_message_at = datetime.utcnow()
        db.add(GarageEvent(vehicle_id=vehicle.id, actor_user_id=user.id, kind="service", title=f"Обращение №{item.id}", body=data.description[:1000]))
        db.commit()
        return service_out(item)

    @router.get("/staff/garage")
    def staff_garage(db: Session = Depends(get_db), staff: User = Depends(staff_dependency)):
        vehicles = db.scalars(select(GarageVehicle).order_by(GarageVehicle.id.desc()).limit(200)).all()
        cases = db.scalars(select(GarageServiceRequest).order_by(GarageServiceRequest.priority.desc(), GarageServiceRequest.id.desc()).limit(200)).all()
        return {"vehicles": [{**vehicle_out(db, v), "user_id": v.user_id,
                              "customer_name": (db.get(User, v.user_id).full_name)} for v in vehicles],
                "services": [service_out(s) for s in cases]}

    @router.patch("/staff/garage/vehicles/{vehicle_id}")
    def staff_order(vehicle_id: int, data: StaffOrderInput, db: Session = Depends(get_db), staff: User = Depends(staff_dependency)):
        vehicle = vehicle_for(db, staff, vehicle_id, staff=True)
        values = data.model_dump(exclude_unset=True)
        if "purchase_verified" in values:
            vehicle.purchase_verified_at = datetime.utcnow() if values.pop("purchase_verified") else None
            for item in db.scalars(select(GarageServiceRequest).where(GarageServiceRequest.vehicle_id == vehicle.id, GarageServiceRequest.status != "resolved")).all():
                item.priority = vehicle.purchase_verified_at is not None
        if "purchase_date" in values:
            vehicle.purchase_date = values.pop("purchase_date")
        if values:
            order = db.scalar(select(GarageOrder).where(GarageOrder.vehicle_id == vehicle_id))
            if order is None:
                order = GarageOrder(vehicle_id=vehicle_id, stage=0, delivered=False, paid_rub=None)
                db.add(order)
            for name, value in values.items():
                if value is None and name in ("stage", "delivered", "origin", "destination"):
                    raise HTTPException(422, "Обязательное поле не может быть пустым")
                setattr(order, name, value)
            if order.delivered:
                order.stage = 4
            if order.total_rub is not None and order.paid_rub is not None and order.paid_rub > order.total_rub:
                raise HTTPException(422, "Оплаченная сумма больше полной стоимости")
            order.updated_at = datetime.utcnow()
        labels = {"purchase_verified": "подтверждение покупки", "purchase_date": "дата покупки", "stage": "этап доставки", "delivered": "выдача автомобиля", "origin": "город отправления", "destination": "город получения", "total_rub": "стоимость", "paid_rub": "внесённая сумма", "next_payment_rub": "следующий платёж", "next_due_at": "срок платежа"}
        db.add(GarageEvent(vehicle_id=vehicle.id, actor_user_id=staff.id, kind="manager", title="Менеджер обновил данные", body=", ".join(labels[field] for field in data.model_fields_set)))
        db.commit()
        return vehicle_out(db, vehicle)

    @router.patch("/staff/garage/services/{service_id}")
    def staff_service(service_id: int, data: ServiceStatusInput, db: Session = Depends(get_db), staff: User = Depends(staff_dependency)):
        item = db.get(GarageServiceRequest, service_id)
        if item is None:
            raise HTTPException(404, "Обращение не найдено")
        item.status = data.status
        db.add(GarageEvent(vehicle_id=item.vehicle_id, actor_user_id=staff.id, kind="manager", title=f"Обращение №{item.id}: {CASE_STATUSES[data.status]}"))
        db.commit()
        return service_out(item)

    return router


class GarageBodyLimit:
    """Bound multipart bodies before FastAPI spools uploads, including chunked requests."""
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not scope.get("path", "").startswith("/garage") or scope.get("method") not in ("POST", "PATCH"):
            return await self.app(scope, receive, send)
        limit = 9 * 1024 * 1024
        headers = dict(scope.get("headers", []))
        try:
            length = int(headers.get(b"content-length", b"0"))
        except ValueError:
            length = 0
        if length > limit:
            return await JSONResponse({"detail": "Выберите файл до 8 МБ"}, status_code=413)(scope, receive, send)
        size = 0

        async def bounded_receive():
            nonlocal size
            message = await receive()
            size += len(message.get("body", b""))
            if size > limit:
                raise HTTPException(413, "Выберите файл до 8 МБ")
            return message

        await self.app(scope, bounded_receive, send)
