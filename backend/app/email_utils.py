import logging
import os
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formatdate, make_msgid, parseaddr

logger = logging.getLogger(__name__)


class EmailSendError(RuntimeError):
    """Не удалось отправить письмо через SMTP."""


def send_email(to_email: str, subject: str, body: str, html_body: str | None = None) -> None:
    host = os.getenv("SMTP_HOST", "").strip()
    port = int(os.getenv("SMTP_PORT", "587"))
    user = os.getenv("SMTP_USER", "").strip()
    password = os.getenv("SMTP_PASSWORD", "").strip()
    from_email = os.getenv("SMTP_FROM", user or "no-reply@avtovozom.local")
    timeout = int(os.getenv("SMTP_TIMEOUT_SEC", "30"))
    if not host:
        # Без SMTP_HOST письма не уходят наружу — только в лог бэкенда (см. docker logs).
        logger.warning(
            "SMTP_HOST не задан: реальная отправка отключена. Получатель: %s, тема: %s",
            to_email,
            subject,
        )
        logger.info("[email:dry-run]\n%s", body)
        print(f"[email:dry-run] to={to_email} subj={subject}\n{body}\n", flush=True)
        return

    msg = EmailMessage()
    msg["From"] = from_email
    msg["To"] = to_email
    msg["Subject"] = subject
    msg["Date"] = formatdate(localtime=False)
    _, from_addr = parseaddr(from_email)
    domain = (from_addr or "avtovozom.local").split("@")[-1] or "avtovozom.local"
    msg["Message-ID"] = make_msgid(domain=domain)
    # Ссылка должна оставаться на своей строке: так клиенты реже ломают URL при переносе.
    msg.set_content(body, charset="utf-8")
    if html_body:
        msg.add_alternative(html_body, subtype="html", charset="utf-8")

    envelope_from = user or from_addr or from_email

    try:
        # REG.RU / большинство хостингов: 465 — SSL сразу; 587 — STARTTLS.
        if port == 465:
            ctx = ssl.create_default_context()
            with smtplib.SMTP_SSL(host, port, timeout=timeout, context=ctx) as smtp:
                if user:
                    smtp.login(user, password)
                smtp.send_message(msg, from_addr=envelope_from, to_addrs=[to_email])
        else:
            with smtplib.SMTP(host, port, timeout=timeout) as smtp:
                smtp.starttls(context=ssl.create_default_context())
                if user:
                    smtp.login(user, password)
                smtp.send_message(msg, from_addr=envelope_from, to_addrs=[to_email])
    except Exception as exc:
        logger.exception("SMTP send failed to=%s subject=%s", to_email, subject)
        raise EmailSendError("Не удалось отправить письмо") from exc
