"""Tests for SMTP helpers used by password reset and registration emails."""

from __future__ import annotations

import smtplib
import unittest
from email import message_from_bytes
from unittest.mock import patch

from app.email_utils import EmailSendError, send_email


class EmailUtilsTests(unittest.TestCase):
    def test_dry_run_without_smtp_host(self):
        with patch.dict("os.environ", {"SMTP_HOST": ""}, clear=False):
            # Must not raise — local/dev without mailbox.
            send_email("user@example.com", "Тема", "Тело\nhttps://avtovozom.com/reset-password?token=abc")

    def test_multipart_keeps_reset_url_intact(self):
        token = "FAKESECRET_i1j2k3l4m5n6o7p8q9r0"
        reset_url = f"https://avtovozom.com/reset-password?token={token}"
        text_body = (
            "Вы запросили восстановление пароля.\n\n"
            "Перейдите по ссылке, чтобы задать новый пароль:\n"
            f"{reset_url}\n\n"
            "Ссылка действует 30 минут."
        )
        html_body = f'<p><a href="{reset_url}">Задать новый пароль</a></p>'

        captured = {}

        class FakeSMTP:
            def __init__(self, *args, **kwargs):
                pass

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def ehlo(self):
                return None

            def starttls(self, *args, **kwargs):
                return None

            def login(self, *args):
                return None

            def send_message(self, msg, from_addr=None, to_addrs=None):
                captured["raw"] = msg.as_bytes()

        env = {
            "SMTP_HOST": "mail.example.com",
            "SMTP_PORT": "465",
            "SMTP_USER": "noreply@avtovozom.com",
            "SMTP_PASSWORD": "secret",
            "SMTP_FROM": "Avtovozom <noreply@avtovozom.com>",
        }
        with patch.dict("os.environ", env, clear=False), patch(
            "app.email_utils.smtplib.SMTP_SSL", FakeSMTP
        ):
            send_email("user@example.com", "Восстановление пароля avtovozom", text_body, html_body=html_body)

        self.assertIn("raw", captured)
        parsed = message_from_bytes(captured["raw"])
        self.assertTrue(parsed.is_multipart())
        bodies = []
        for part in parsed.walk():
            if part.get_content_maintype() == "multipart":
                continue
            payload = part.get_payload(decode=True)
            if payload:
                bodies.append(payload.decode("utf-8", errors="replace"))
        joined = "\n".join(bodies)
        self.assertIn(reset_url, joined)

    def test_auth_failure_does_not_raise_generic_oserror(self):
        class AuthFailSMTP:
            def __init__(self, *args, **kwargs):
                pass

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def login(self, *args):
                raise smtplib.SMTPAuthenticationError(535, b"auth failed")

            def send_message(self, *args, **kwargs):
                raise AssertionError("should not send after auth failure")

        env = {
            "SMTP_HOST": "mail.example.com",
            "SMTP_PORT": "465",
            "SMTP_USER": "noreply@avtovozom.com",
            "SMTP_PASSWORD": "bad",
            "SMTP_FROM": "noreply@avtovozom.com",
        }
        with patch.dict("os.environ", env, clear=False), patch(
            "app.email_utils.smtplib.SMTP_SSL", AuthFailSMTP
        ):
            with self.assertRaises(EmailSendError):
                send_email("user@example.com", "Тема", "Тело")

    def test_falls_back_to_plain_when_html_send_fails(self):
        calls = {"n": 0}

        class FlakySMTP:
            def __init__(self, *args, **kwargs):
                pass

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def login(self, *args):
                return None

            def send_message(self, msg, from_addr=None, to_addrs=None):
                calls["n"] += 1
                if msg.is_multipart():
                    raise smtplib.SMTPDataError(550, b"multipart rejected")
                calls["plain_ok"] = True

        env = {
            "SMTP_HOST": "mail.example.com",
            "SMTP_PORT": "465",
            "SMTP_USER": "noreply@avtovozom.com",
            "SMTP_PASSWORD": "secret",
            "SMTP_FROM": "noreply@avtovozom.com",
        }
        with patch.dict("os.environ", env, clear=False), patch(
            "app.email_utils.smtplib.SMTP_SSL", FlakySMTP
        ):
            send_email(
                "user@example.com",
                "Тема",
                "https://avtovozom.com/reset-password?token=abc",
                html_body="<a href='https://avtovozom.com/reset-password?token=abc'>x</a>",
            )
        self.assertTrue(calls.get("plain_ok"))
        self.assertGreaterEqual(calls["n"], 2)

    def test_strips_crlf_from_smtp_env(self):
        captured = {}

        class FakeSMTP:
            def __init__(self, host, port, timeout=None, context=None):
                captured["host"] = host
                captured["port"] = port

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def login(self, user, password):
                captured["user"] = user
                captured["password"] = password

            def send_message(self, msg, from_addr=None, to_addrs=None):
                return None

        env = {
            "SMTP_HOST": "mail.example.com\r",
            "SMTP_PORT": "465\r\n",
            "SMTP_USER": "noreply@avtovozom.com\r",
            "SMTP_PASSWORD": "secret\r\n",
            "SMTP_FROM": "noreply@avtovozom.com\r",
        }
        with patch.dict("os.environ", env, clear=False), patch(
            "app.email_utils.smtplib.SMTP_SSL", FakeSMTP
        ):
            send_email("user@example.com", "Тема", "Тело")
        self.assertEqual(captured["host"], "mail.example.com")
        self.assertEqual(captured["port"], 465)
        self.assertEqual(captured["user"], "noreply@avtovozom.com")
        self.assertEqual(captured["password"], "secret")


if __name__ == "__main__":
    unittest.main()
