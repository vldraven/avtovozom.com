"""Login OTP contract. No real mail or application database."""

import re
import unittest
from datetime import datetime, timedelta
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db import get_db
from app.main import app
from app.pd_consent import AUTH_CONSENT_VERSION, CONSENT_VERSION
from app.models import AppSetting, PdConsentLog, LoginOtp, OtpRegistration, Role, User, UserSession
from app.security import decode_access_token, hash_password


class LoginOtpTests(unittest.TestCase):
    def _patch(self, patcher):
        self.addCleanup(patcher.stop)
        return patcher.start()

    def setUp(self):
        engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        self.addCleanup(engine.dispose)
        # SQLite doesn't implement the PostgreSQL NOW() server default.
        with engine.begin() as conn:
            conn.exec_driver_sql("CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT, updated_at DATETIME)")
        for table in (PdConsentLog, Role, User, UserSession, LoginOtp, OtpRegistration):
            table.__table__.create(engine)
        self.Session = sessionmaker(bind=engine, autoflush=False)
        self.email = "client@example.com"
        with self.Session.begin() as db:
            db.add(Role(id=1, code="user", name="User"))
            db.add(User(
                id=1, email=self.email, role_id=1, password_hash=hash_password("test-password"),
                verification_code="654321", password_reset_token_hash="pending",
            ))

        def override_db():
            with self.Session() as db:
                yield db

        app.dependency_overrides[get_db] = override_db
        self.addCleanup(app.dependency_overrides.pop, get_db)
        self.client = TestClient(app)
        self.addCleanup(self.client.close)
        self._patch(patch("app.login_otp._request_counts", {}))
        self._patch(patch.dict("os.environ", SMTP_HOST="smtp.example.invalid"))
        self.send = self._patch(patch("app.login_otp.send_email"))
        self.clock = self._patch(patch("app.login_otp.datetime"))
        self.clock.utcnow.return_value = datetime(2026, 1, 1)

    def start(self, email=None):
        return self.client.post("/auth/login/otp/start", json={
            "email": email or self.email, "pd_consent": True, "consent_version": AUTH_CONSENT_VERSION,
        })

    def test_explicit_current_consent_before_issuing_code(self):
        for fields, status in [
            ({}, 400),
            ({"pd_consent": False, "consent_version": AUTH_CONSENT_VERSION}, 400),
            ({"pd_consent": "true", "consent_version": AUTH_CONSENT_VERSION}, 422),
            ({"pd_consent": True, "consent_version": CONSENT_VERSION}, 400),
        ]:
            response = self.client.post("/auth/login/otp/start", json={"email": self.email, **fields})
            self.assertEqual(response.status_code, status)
        self.send.assert_not_called()
        with self.Session() as db:
            self.assertIsNone(db.scalar(select(LoginOtp)))
            self.assertIsNone(db.scalar(select(PdConsentLog)))
        self.start()
        self.start()
        with self.Session() as db:
            log = db.scalars(select(PdConsentLog)).one()
            self.assertEqual(log.form_code, "login_otp")
            self.assertEqual(log.document_version, AUTH_CONSENT_VERSION)
            self.assertEqual(log.subject_email, self.email)
            self.assertTrue(log.ip and log.accepted and log.created_at)

    def test_review_mode_blocks_intake(self):
        with self.Session.begin() as db:
            db.add(AppSetting(key="review_mode", value="1"))
        self.assertEqual(self.start().status_code, 403)
        self.assertEqual(self.verify("123456").status_code, 403)
        self.assertEqual(self.profile("x"*32).status_code, 403)
        self.send.assert_not_called()

    def verify(self, code, email=None):
        return self.client.post("/auth/login/otp/verify", json={
            "email": email or self.email, "code": code, "device_name": "Test device", "terms_accepted": True,
        })

    def mailed_code(self):
        recipient, _, body = self.send.call_args.args
        self.assertEqual(recipient, self.email)
        return re.search(r"\b[0-9]{6}\b", body).group()

    def test_login_once_preserves_other_flows_and_refresh(self):
        with patch("app.login_otp.secrets.randbelow", return_value=123):
            self.assertEqual(self.start(" CLIENT@example.com ").json(), {"ok": True})
        code = self.mailed_code()
        self.assertEqual(code, "000123")
        with self.Session() as db:
            self.assertNotEqual(db.scalars(select(LoginOtp)).one().code_hash, code)
        self.assertEqual(self.verify("654321").status_code, 401)
        self.assertEqual(self.verify(code, "other@example.com").status_code, 401)
        result = self.verify(code)
        self.assertEqual(result.status_code, 200, result.text)
        tokens = result.json()
        self.assertEqual(decode_access_token(tokens["access_token"]), "1")
        self.assertEqual(self.verify(code).status_code, 401)
        with self.Session() as db:
            self.assertEqual(db.scalars(select(UserSession)).one().device_name, "Test device")
            user = db.get(User, 1)
            self.assertEqual(user.verification_code, "654321")
            self.assertEqual(user.password_reset_token_hash, "pending")
        refreshed = self.client.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
        self.assertEqual(refreshed.status_code, 200)
        self.assertIsNone(refreshed.json()["refresh_token"])
        again = self.client.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
        self.assertEqual(again.status_code, 200)

    def test_send_and_verify_require_active_verified_account(self):
        self.start()
        code = self.mailed_code()
        self.clock.utcnow.return_value += timedelta(minutes=1)
        for field in ("is_active", "email_verified"):
            with self.Session.begin() as db:
                setattr(db.get(User, 1), field, False)
            self.assertEqual(self.start().json(), {"ok": True})
            self.assertEqual(self.verify(code).status_code, 401)
            with self.Session.begin() as db:
                setattr(db.get(User, 1), field, True)
        self.send.assert_called_once()
        with self.Session() as db:
            self.assertEqual(len(db.scalars(select(User)).all()), 1)
            self.assertIsNone(db.scalar(select(UserSession)))

    def _legacy_signup(self):
        self.email = "legacy@example.com"
        with patch("app.main.send_email"):
            response = self.client.post("/auth/register/start", json={
                "email": self.email, "phone": "+79000000011", "full_name": "Старые данные",
                "terms_accepted": True, "pd_consent": True, "consent_version": CONSENT_VERSION,
            })
        self.assertEqual(response.status_code, 200, response.text)
        with self.Session.begin() as db:
            user = db.scalars(select(User).where(User.email == self.email)).one()
            user.verification_expires_at = self.clock.utcnow() - timedelta(days=1)
            return user.id, user.verification_code

    def test_legacy_registration_resumes_after_new_proof_on_same_user(self):
        uid, old_code = self._legacy_signup()
        self.start()
        with self.Session() as db:
            user = db.get(User, uid)
            self.assertFalse(user.email_verified)
            self.assertEqual(user.verification_code, old_code)
            self.assertIsNone(db.get(OtpRegistration, uid))
        result = self.verify(self.mailed_code()).json()
        self.assertNotIn("access_token", result)
        with self.Session() as db:
            user = db.get(User, uid)
            self.assertFalse(user.is_active)
            self.assertTrue(user.email_verified)
            self.assertIsNone(user.verification_code)
            self.assertIsNone(user.verification_expires_at)
            self.assertIsNone(db.scalar(select(UserSession)))
        self.assertEqual(self.client.post("/auth/register/verify", json={
            "email": self.email, "code": old_code,
        }).status_code, 403)
        token = result["setup_token"]
        self.assertEqual(self.profile(token, pd_consent=False).status_code, 400)
        session = self.profile(token).json()
        self.assertEqual(decode_access_token(session["access_token"]), str(uid))
        with self.Session() as db:
            self.assertEqual(db.get(User, uid).full_name, "Клиент")
            self.assertIsNotNone(db.get(OtpRegistration, uid).consent_at)

    def test_admin_block_cancels_legacy_registration_challenge(self):
        from app.main import admin_update_user
        from app.schemas import AdminUserUpdateIn

        uid, _ = self._legacy_signup()
        self.start()
        with self.Session() as db:
            admin_update_user(uid, AdminUserUpdateIn(is_active=False), db=db)
        self.assertEqual(self.verify(self.mailed_code()).status_code, 401)
        self.clock.utcnow.return_value += timedelta(minutes=1)
        self.start()
        self.send.assert_called_once()
        with patch("app.main.send_email") as send:
            for path in ("/auth/register", "/auth/register/start"):
                result = self.client.post(path, json={
                    "email": self.email, "phone": "+79000000011", "terms_accepted": True,
                    "pd_consent": True, "consent_version": CONSENT_VERSION,
                })
                self.assertEqual(result.status_code, 403)
            send.assert_not_called()

    def test_admin_name_edit_preserves_pending_profile(self):
        from app.main import admin_update_user
        from app.schemas import AdminUserUpdateIn

        self.email = "edited@example.com"
        self.start()
        token = self.verify(self.mailed_code()).json()["setup_token"]
        with self.Session() as db:
            user = db.scalars(select(User).where(User.email == self.email)).one()
            admin_update_user(user.id, AdminUserUpdateIn(
                email=self.email, full_name="Администратор исправил имя", role="user",
            ), db=db)
        self.assertEqual(self.profile(token).status_code, 200)

    def test_resend_limits_and_replacement(self):
        with patch("app.login_otp.secrets.randbelow", side_effect=range(6)):
            self.start()
            old = self.mailed_code()
            self.clock.utcnow.return_value += timedelta(seconds=59)
            self.start()
            self.send.assert_called_once()
            self.clock.utcnow.return_value += timedelta(seconds=1)
            self.start()
            self.assertEqual(self.send.call_count, 2)
            self.assertEqual(self.verify(old).status_code, 401)
            self.assertEqual(self.verify(self.mailed_code()).status_code, 200)
            for _ in range(4):
                self.clock.utcnow.return_value += timedelta(minutes=1)
                self.start()
            self.assertEqual(self.send.call_count, 5)
            self.clock.utcnow.return_value += timedelta(minutes=55)
            self.start()
            self.assertEqual(self.send.call_count, 6)

    def test_failed_attempts_do_not_lock_password_login(self):
        self.start()
        code = self.mailed_code()
        wrong = "111111" if code != "111111" else "222222"
        for _ in range(5):
            self.assertEqual(self.verify(wrong).status_code, 401)
        self.assertEqual(self.verify(code).status_code, 401)
        result = self.client.post("/auth/login", json={"email": self.email, "password": "test-password"})
        self.assertEqual(result.status_code, 200)

    def test_expiration_boundary_and_password_change(self):
        self.start()
        self.clock.utcnow.return_value += timedelta(minutes=10)
        self.assertEqual(self.verify(self.mailed_code()).status_code, 401)
        self.start()
        with self.Session.begin() as db:
            db.get(User, 1).password_hash = hash_password("new-password")
        self.assertEqual(self.verify(self.mailed_code()).status_code, 401)

    def test_mail_error_does_not_disclose_account_or_log_message(self):
        self.send.side_effect = OSError("sensitive message body")
        with self.assertLogs("app.login_otp", level="ERROR") as logs:
            result = self.start()
        self.assertEqual(result.json(), self.start("unknown@example.com").json())
        self.assertNotIn("sensitive message body", str(logs.output))
        self.assertNotIn(self.email, str(logs.output))

    def test_invalid_input_and_missing_mail_service(self):
        self.assertEqual(self.start("not-an-email").status_code, 400)
        for code in ("12345", "1234567", "12345x"):
            self.assertEqual(self.verify(code).status_code, 422)
        with patch.dict("os.environ", SMTP_HOST=""):
            self.assertEqual(self.start().status_code, 503)
        self.send.assert_not_called()

    def profile(self, token, **overrides):
        return self.client.post("/auth/login/otp/profile", json={
            "setup_token": token, "full_name": " Клиент ", "phone": "+7 (900) 000-00-01",
            "device_name": "Test device", "pd_consent": True, "consent_version": AUTH_CONSENT_VERSION, **overrides,
        })

    def test_new_email_creates_only_after_proof_and_activates_once(self):
        self.email = "new@example.com"
        self.assertEqual(self.start(" NEW@example.com ").json(), {"ok": True})
        code = self.mailed_code()
        wrong = "123456" if code != "123456" else "654321"
        self.assertEqual(self.verify(wrong).status_code, 401)
        self.assertEqual(self.client.post("/auth/login/otp/verify", json={
            "email": self.email, "code": code,
        }).status_code, 400)
        with self.Session() as db:
            self.assertIsNone(db.scalar(select(User).where(User.email == self.email)))
        result = self.verify(code).json()
        self.assertTrue(result["profile_required"])
        self.assertNotIn("access_token", result)
        token = result["setup_token"]
        self.assertEqual(self.client.post("/auth/register/verify", json={
            "email": self.email, "code": code,
        }).status_code, 403)
        self.assertEqual(self.verify(code).status_code, 401)
        for override in ({"pd_consent": False}, {"full_name": " "}, {"phone": "1"}):
            self.assertEqual(self.profile(token, **override).status_code, 400)
        with self.Session() as db:
            user = db.scalars(select(User).where(User.email == self.email)).one()
            self.assertTrue(user.email_verified)
            self.assertFalse(user.is_active)
            self.assertEqual(user.role.code, "user")
            self.assertIsNone(db.scalar(select(UserSession)))
            self.assertIsNone(db.get(OtpRegistration, user.id).consent_at)
            uid = user.id
        self.assertEqual(self.profile(token, consent_version=CONSENT_VERSION).status_code, 400)
        result = self.profile(token)
        self.assertEqual(result.status_code, 200, result.text)
        self.assertEqual(decode_access_token(result.json()["access_token"]), str(uid))
        self.assertEqual(self.profile(token).status_code, 401)
        with self.Session() as db:
            self.assertEqual(db.get(User, uid).full_name, "Клиент")
            self.assertEqual(db.get(User, uid).phone, "+79000000001")
            profile_log = db.scalars(select(PdConsentLog).where(PdConsentLog.form_code == "otp_profile")).one()
            self.assertEqual(profile_log.user_id, uid)
            self.assertEqual(profile_log.document_version, AUTH_CONSENT_VERSION)
            record = db.get(OtpRegistration, uid)
            self.assertIsNotNone(record.terms_accepted_at)
            self.assertIsNotNone(record.consent_at)
            self.assertIsNone(record.setup_hash)
        self.clock.utcnow.return_value += timedelta(minutes=1)
        self.start()
        self.assertIn("access_token", self.verify(self.mailed_code()).json())

    def test_expired_or_replaced_setup_can_resume_without_duplicate(self):
        self.email = "resume@example.com"
        self.start()
        token = self.verify(self.mailed_code()).json()["setup_token"]
        self.clock.utcnow.return_value += timedelta(minutes=30)
        self.assertEqual(self.profile(token).status_code, 401)
        self.start()
        token = self.verify(self.mailed_code()).json()["setup_token"]
        self.clock.utcnow.return_value += timedelta(minutes=1)
        self.start()
        replacement = self.verify(self.mailed_code()).json()["setup_token"]
        self.assertEqual(self.profile(token).status_code, 401)
        self.assertEqual(self.profile(replacement).status_code, 200)
        with self.Session() as db:
            self.assertEqual(len(db.scalars(select(User)).all()), 2)

    def test_forwarded_clients_share_limit_only_without_trusted_proxy(self):
        def start_from(ip):
            return self.client.post("/auth/login/otp/start", headers={"X-Forwarded-For": ip}, json={
                "email": self.email, "pd_consent": True, "consent_version": AUTH_CONSENT_VERSION,
            }).status_code

        with patch("app.login_otp.time.monotonic", return_value=600):
            for behind_proxy, expected in [("1", 200), ("0", 429)]:
                with patch.dict("os.environ", OTP_BEHIND_CADDY=behind_proxy):
                    for _ in range(30):
                        self.assertEqual(start_from("192.0.2.1"), 200)
                    self.assertEqual(start_from("192.0.2.1"), 429)
                    self.assertEqual(start_from("192.0.2.2"), expected)

    def test_request_burst_limit(self):
        with patch("app.login_otp.time.monotonic", return_value=600):
            for _ in range(30):
                self.assertEqual(self.start().status_code, 200)
            self.assertEqual(self.start("another@example.com").status_code, 429)
        self.send.assert_called_once()

    def test_incomplete_registration_cannot_use_legacy_quote_or_admin_block(self):
        from app.models import Car
        from app.main import admin_update_user
        from app.schemas import AdminUserUpdateIn

        self.email = "pending@example.com"
        self.start()
        token = self.verify(self.mailed_code()).json()["setup_token"]
        with self.Session.begin() as db:
            Car.__table__.create(db.connection())
            db.add(Car(
                id=1, title="Test", source_listing_id="test", brand_id=1, model_id=1,
                year=2025, engine_volume_cc=1500, horsepower=100, price_cny=100000,
            ))
        with patch("app.main.send_email") as send:
            response = self.client.post("/requests/lead", json={
                "email": self.email, "car_id": 1, "pd_consent": True,
                "terms_accepted": True, "consent_version": CONSENT_VERSION,
            })
            self.assertEqual(response.status_code, 403, response.text)
            send.assert_not_called()
        with self.Session() as db:
            user = db.scalars(select(User).where(User.email == self.email)).one()
            admin_update_user(user.id, AdminUserUpdateIn(is_active=False), db=db)
        self.clock.utcnow.return_value += timedelta(minutes=1)
        self.assertEqual(self.profile(token).status_code, 401)
        self.start()
        self.send.assert_called_once()

    def test_shared_contact_phone_never_merges_accounts(self):
        with self.Session.begin() as db:
            db.connection().connection.driver_connection.create_function(
                "regexp_replace", 4, lambda value, pattern, replacement, flags: re.sub(pattern, replacement, value),
            )
            db.get(User, 1).phone = "+7 (900) 000-00-01"
        self.email = "second@example.com"
        self.start()
        token = self.verify(self.mailed_code()).json()["setup_token"]
        self.assertEqual(self.profile(token).status_code, 200)
        credentials = {"email": "79000000001", "password": "test-password"}
        result = self.client.post("/auth/login", json=credentials)
        self.assertEqual(decode_access_token(result.json()["access_token"]), "1")
        with self.Session.begin() as db:
            second = db.scalars(select(User).where(User.email == self.email)).one()
            second.password_hash = hash_password("test-password")
        self.assertEqual(self.client.post("/auth/login", json=credentials).status_code, 409)
        credentials["email"] = self.email
        self.assertEqual(self.client.post("/auth/login", json=credentials).status_code, 200)
