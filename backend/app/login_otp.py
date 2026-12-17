"""One OTP per address. New accounts remain inactive until profile completion."""

import hashlib
import hmac
import logging
import os
import re
import secrets
import time
from datetime import datetime, timedelta
from threading import Lock

from fastapi import BackgroundTasks, HTTPException, Request
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .email_utils import send_email
from .models import LoginOtp, OtpRegistration, Role, User
from .pd_consent import AUTH_CONSENT_VERSION, record_consent, validate_processing_consent
from .schemas import LoginOtpStartIn, LoginOtpVerifyIn, OtpProfileIn, OtpProfileRequired
from .security import SECRET_KEY, hash_password

TTL_MINUTES = 10
RESEND_DELAY = timedelta(seconds=60)
MAX_SENDS_PER_HOUR = 5
MAX_ATTEMPTS = 5
TERMS_VERSION = "2026-12-17"
logger = logging.getLogger(__name__)

# Bound bursts across many different recipients on the same API worker.
_request_lock = Lock()
_request_minute = -1
_request_counts: dict[str, int] = {}


def limit_requests(client_host: str) -> None:
    global _request_minute
    minute = int(time.monotonic() // 60)
    with _request_lock:
        if minute != _request_minute:
            _request_counts.clear()
            _request_minute = minute
        count = _request_counts.get(client_host, 0)
        if count >= 30:
            raise HTTPException(429, "Слишком много запросов. Повторите через минуту.")
        _request_counts[client_host] = count + 1


def _email(raw: str) -> str:
    email = raw.strip().lower()
    if not re.fullmatch(r"[^\s@,;<>:\\]+@[^\s@,;<>:\\]+\.[^\s@,;<>:\\]+", email):
        raise HTTPException(400, "Укажите корректный email")
    return email


def _digest(data: str) -> str:
    return hmac.digest(SECRET_KEY.encode(), data.encode(), "sha256").hex()


def _code_hash(email: str, user: User | None, sent_at: datetime, code: str) -> str:
    # A code cannot cross accounts or survive a password change.
    identity = f"{user.id}:{user.password_hash}" if user else "new"
    return _digest(f"login-otp:{email}:{identity}:{sent_at.isoformat()}:{code}")


def _deliver(email: str, code: str) -> None:
    try:
        send_email(
            email,
            "Код для входа в avtovozom",
            f"Ваш код для входа: {code}\nОн действует {TTL_MINUTES} минут. Никому его не сообщайте.\n"
            "Если аккаунта ещё нет, после подтверждения почты он будет создан.\n"
            "Если вы не запрашивали код, просто проигнорируйте письмо.",
        )
    except Exception as exc:
        logger.error("Ошибка отправки кода входа (%s)", type(exc).__name__)


def _account(db: Session, email: str) -> tuple[User | None, OtpRegistration | None]:
    user = db.scalar(select(User).where(User.email == email).with_for_update())
    if not user or user.is_active:
        return user, None
    return user, db.get(OtpRegistration, user.id)


def _eligible(user: User | None, pending: OtpRegistration | None) -> bool:
    if not user:
        return True
    if user.is_active:
        return user.email_verified
    if user.role.code != "user":
        return False
    if pending:
        return bool(user.email_verified and pending.setup_hash and not pending.consent_at)
    # A previous registration/quote can have an expired confirmation code.
    # This marker permits a fresh challenge only, never verification with the old code.
    return bool(
        not user.email_verified and user.must_change_password
        and user.verification_code and user.verification_expires_at
    )


def _validate_consent(payload: LoginOtpStartIn | OtpProfileIn) -> None:
    validate_processing_consent(
        pd_consent=payload.pd_consent,
        consent_version=payload.consent_version,
        expected_version=AUTH_CONSENT_VERSION,
    )


def request_code(db: Session, payload: LoginOtpStartIn, request: Request, tasks: BackgroundTasks) -> None:
    _validate_consent(payload)
    if not os.getenv("SMTP_HOST", "").strip():
        raise HTTPException(503, "Отправка кода недоступна. Войдите по паролю.")
    email = _email(payload.email)
    key = _digest(f"email:{email}")
    now = datetime.utcnow()
    # Reserve and lock the address even before a user exists.
    db.execute(
        insert(LoginOtp).values(email_hash=key, sent_at=now, attempts_left=0, window_start=now, sent_count=0)
        .on_conflict_do_nothing(index_elements=["email_hash"])
    )
    otp = db.get(LoginOtp, key, with_for_update=True)
    if otp.sent_count and now < otp.sent_at + RESEND_DELAY:
        return
    if now >= otp.window_start + timedelta(hours=1):
        otp.window_start = now
        otp.sent_count = 0
    if otp.sent_count >= MAX_SENDS_PER_HOUR:
        return
    user, pending = _account(db, email)
    if not _eligible(user, pending):
        return

    code = f"{secrets.randbelow(1_000_000):06d}"
    otp.code_hash = _code_hash(email, user, now, code)
    otp.sent_at = now
    otp.sent_count += 1
    otp.attempts_left = MAX_ATTEMPTS
    db.execute(delete(LoginOtp).where(LoginOtp.sent_at < now - timedelta(days=1), LoginOtp.email_hash != key))
    record_consent(db, request, form_code="login_otp", email=email, document_version=AUTH_CONSENT_VERSION)
    db.commit()
    tasks.add_task(_deliver, email, code)


def consume_code(db: Session, payload: LoginOtpVerifyIn) -> User | OtpProfileRequired:
    email = _email(payload.email)
    otp = db.get(LoginOtp, _digest(f"email:{email}"), with_for_update=True)
    invalid = HTTPException(401, "Код неверный или устарел. Проверьте последнее письмо или запросите новый код.")
    now = datetime.utcnow()
    if not otp or not otp.code_hash or now >= otp.sent_at + timedelta(minutes=TTL_MINUTES):
        raise invalid
    user, pending = _account(db, email)
    if not _eligible(user, pending):
        raise invalid
    if not hmac.compare_digest(otp.code_hash, _code_hash(email, user, otp.sent_at, payload.code)):
        otp.attempts_left -= 1
        if otp.attempts_left == 0:
            otp.code_hash = None
        db.commit()
        raise invalid

    otp.code_hash = None
    if user and user.is_active:
        return user  # _issue_session_tokens commits the code and session together.
    if not payload.terms_accepted:
        raise HTTPException(400, "Для регистрации примите пользовательское соглашение.")
    if not user:
        user = User(
            email=email, email_verified=True, is_active=False,
            role_id=db.scalars(select(Role.id).where(Role.code == "user")).one(),
            password_hash=hash_password(secrets.token_urlsafe(32)),
        )
        db.add(user)
        try:
            db.flush()
        except IntegrityError:
            db.rollback()
            raise HTTPException(409, "Аккаунт уже создан. Запросите новый код.") from None
    elif not user.email_verified:
        # Keep the original ID and any quotes linked to it. Only profile completion
        # can activate the account after switching from the legacy flow.
        user.email_verified = True
        user.verification_code = None
        user.verification_expires_at = None
        user.password_hash = hash_password(secrets.token_urlsafe(32))
        user.password_reset_token_hash = None
        user.password_reset_expires_at = None
        user.must_change_password = False
    if not pending:
        pending = OtpRegistration(user_id=user.id, terms_version=TERMS_VERSION, terms_accepted_at=now)
        db.add(pending)

    token = secrets.token_urlsafe(32)
    pending.setup_hash = hashlib.sha256(token.encode()).hexdigest()
    pending.setup_expires_at = now + timedelta(minutes=30)
    db.commit()
    return OtpProfileRequired(setup_token=token)


def complete_profile(db: Session, payload: OtpProfileIn, request: Request) -> User:
    _validate_consent(payload)
    name = payload.full_name.strip()
    phone = re.sub(r"[ ()-]", "", payload.phone)
    if not name or not re.fullmatch(r"\+?[0-9]{10,15}", phone):
        raise HTTPException(400, "Укажите имя и корректный номер телефона.")
    digest = hashlib.sha256(payload.setup_token.encode()).hexdigest()
    user = db.scalar(
        select(User).join(OtpRegistration).where(OtpRegistration.setup_hash == digest).with_for_update()
    )
    now = datetime.utcnow()
    invalid = HTTPException(401, "Подтвердите почту заново. Запросите новый код.")
    if not user or user.is_active or not user.email_verified or user.role.code != "user":
        raise invalid
    pending = db.get(OtpRegistration, user.id)
    if not pending.setup_expires_at or pending.setup_expires_at <= now or pending.consent_at:
        raise invalid
    user.full_name = name
    user.phone = phone
    user.is_active = True
    pending.setup_hash = None
    pending.setup_expires_at = None
    pending.consent_version = AUTH_CONSENT_VERSION
    record_consent(
        db, request, form_code="otp_profile", user_id=user.id,
        email=user.email, phone=phone, document_version=AUTH_CONSENT_VERSION,
    )
    pending.consent_at = now
    return user
