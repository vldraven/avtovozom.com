"""Tests for SMTP helpers used by password reset and registration emails."""

from __future__ import annotations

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

            def login(self, *args):
                return None

            def send_message(self, msg, from_addr=None, to_addrs=None):
                captured["raw"] = msg.as_bytes()
                captured["from_addr"] = from_addr
                captured["to_addrs"] = to_addrs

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
        self.assertEqual(captured["from_addr"], "noreply@avtovozom.com")
        self.assertEqual(captured["to_addrs"], ["user@example.com"])

    def test_smtp_failure_raises_email_send_error(self):
        class BoomSMTP:
            def __init__(self, *args, **kwargs):
                pass

            def __enter__(self):
                raise OSError("connection refused")

            def __exit__(self, *args):
                return False

        env = {
            "SMTP_HOST": "mail.example.com",
            "SMTP_PORT": "465",
            "SMTP_USER": "noreply@avtovozom.com",
            "SMTP_PASSWORD": "secret",
            "SMTP_FROM": "noreply@avtovozom.com",
        }
        with patch.dict("os.environ", env, clear=False), patch(
            "app.email_utils.smtplib.SMTP_SSL", BoomSMTP
        ):
            with self.assertRaises(EmailSendError):
                send_email("user@example.com", "Тема", "Тело")


if __name__ == "__main__":
    unittest.main()
