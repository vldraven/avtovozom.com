import logging
import os
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formatdate, make_msgid, parseaddr

logger = logging.getLogger(__name__)


class EmailSendError(RuntimeError):
    """Не удалось отправить письмо через SMTP."""


def _env(key: str, default: str = "") -> str:
    """Strip + убрать CR/LF из .env (частая порча после правок в Windows)."""
    raw = os.getenv(key, default)
    if raw is None:
        return default
    return raw.strip().replace("\r", "").replace("\n", "")


def _ssl_context() -> ssl.SSLContext:
    """
    По умолчанию проверяем сертификат.
    SMTP_SSL_VERIFY=0 — для хостингов с несовпадением CN (редко нужно на REG.RU).
    """
    ctx = ssl.create_default_context()
    verify = _env("SMTP_SSL_VERIFY", "1").lower()
    if verify in {"0", "false", "no", "off"}:
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
    return ctx


def _build_message(
    to_email: str,
    subject: str,
    body: str,
    html_body: str | None,
    from_email: str,
) -> EmailMessage:
    msg = EmailMessage()
    msg["From"] = from_email
    msg["To"] = to_email
    msg["Subject"] = subject
    msg["Date"] = formatdate(localtime=False)
    _, from_addr = parseaddr(from_email)
    domain = (from_addr or "avtovozom.local").split("@")[-1] or "avtovozom.local"
    msg["Message-ID"] = make_msgid(domain=domain)
    # Ссылка на своей строке — меньше шансов, что клиент разрежет URL.
    msg.set_content(body, charset="utf-8")
    if html_body:
        msg.add_alternative(html_body, subtype="html", charset="utf-8")
    return msg


def _send_via(host: str, port: int, user: str, password: str, msg: EmailMessage, timeout: int) -> None:
    ctx = _ssl_context()
    if port == 465:
        with smtplib.SMTP_SSL(host, port, timeout=timeout, context=ctx) as smtp:
            if user:
                smtp.login(user, password)
            # Не подменяем envelope вручную — smtplib сам берёт From/To из письма.
            smtp.send_message(msg)
        return
    with smtplib.SMTP(host, port, timeout=timeout) as smtp:
        smtp.ehlo()
        smtp.starttls(context=ctx)
        smtp.ehlo()
        if user:
            smtp.login(user, password)
        smtp.send_message(msg)


def _candidate_ports(primary: int) -> list[int]:
    """Сначала порт из .env, затем типичный запасной для REG.RU (465 ↔ 587)."""
    ports = [primary]
    alt = 587 if primary == 465 else 465
    if alt not in ports:
        ports.append(alt)
    return ports


def smtp_probe() -> dict:
    """
    Проверка SMTP без отправки письма: connect + login.
    Для админки / диагностики .env на сервере.
    """
    host = _env("SMTP_HOST")
    port = int(_env("SMTP_PORT", "587") or "587")
    user = _env("SMTP_USER")
    password = _env("SMTP_PASSWORD")
    if not host:
        return {"ok": False, "configured": False, "detail": "SMTP_HOST не задан"}
    if not user or not password:
        return {"ok": False, "configured": True, "detail": "SMTP_USER или SMTP_PASSWORD пусты"}

    last_error = ""
    for try_port in _candidate_ports(port):
        try:
            ctx = _ssl_context()
            if try_port == 465:
                with smtplib.SMTP_SSL(host, try_port, timeout=15, context=ctx) as smtp:
                    smtp.login(user, password)
            else:
                with smtplib.SMTP(host, try_port, timeout=15) as smtp:
                    smtp.ehlo()
                    smtp.starttls(context=ctx)
                    smtp.ehlo()
                    smtp.login(user, password)
            return {
                "ok": True,
                "configured": True,
                "host": host,
                "port": try_port,
                "user": user,
                "detail": "SMTP login OK",
            }
        except smtplib.SMTPAuthenticationError as exc:
            return {
                "ok": False,
                "configured": True,
                "host": host,
                "port": try_port,
                "user": user,
                "detail": f"Ошибка авторизации SMTP ({exc.smtp_code}): проверьте пароль ящика",
            }
        except Exception as exc:
            last_error = f"{type(exc).__name__}: {exc}"
            logger.warning("SMTP probe failed host=%s port=%s: %s", host, try_port, last_error)

    return {
        "ok": False,
        "configured": True,
        "host": host,
        "port": port,
        "user": user,
        "detail": last_error or "Не удалось подключиться к SMTP",
    }


def send_email(to_email: str, subject: str, body: str, html_body: str | None = None) -> None:
    host = _env("SMTP_HOST")
    port = int(_env("SMTP_PORT", "587") or "587")
    user = _env("SMTP_USER")
    password = _env("SMTP_PASSWORD")
    from_email = _env("SMTP_FROM") or user or "no-reply@avtovozom.local"
    timeout = int(_env("SMTP_TIMEOUT_SEC", "30") or "30")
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

    # Варианты From: как в .env, затем голый адрес ящика (REG.RU иногда режет display-name).
    from_candidates: list[str] = []
    for candidate in (from_email, user, parseaddr(from_email)[1]):
        c = (candidate or "").strip()
        if c and c not in from_candidates:
            from_candidates.append(c)

    messages: list[tuple[str, EmailMessage]] = []
    for from_hdr in from_candidates:
        if html_body:
            messages.append(
                (f"html from={from_hdr}", _build_message(to_email, subject, body, html_body, from_hdr))
            )
        messages.append(
            (f"plain from={from_hdr}", _build_message(to_email, subject, body, None, from_hdr))
        )

    errors: list[str] = []
    for try_port in _candidate_ports(port):
        for label, msg in messages:
            try:
                _send_via(host, try_port, user, password, msg, timeout)
                if try_port != port or label != messages[0][0]:
                    logger.warning(
                        "SMTP send succeeded via fallback host=%s port=%s mode=%s to=%s",
                        host,
                        try_port,
                        label,
                        to_email,
                    )
                return
            except smtplib.SMTPAuthenticationError as exc:
                # Неверный логин/пароль — другие порты/From не помогут.
                logger.error(
                    "SMTP auth failed host=%s port=%s user=%s to=%s: %s",
                    host,
                    try_port,
                    user,
                    to_email,
                    exc,
                )
                raise EmailSendError("Не удалось отправить письмо") from exc
            except Exception as exc:
                err = f"port={try_port} mode={label}: {type(exc).__name__}: {exc}"
                errors.append(err)
                logger.warning("SMTP attempt failed to=%s %s", to_email, err)
                continue

    logger.error("SMTP send failed to=%s subject=%s attempts=%s", to_email, subject, " | ".join(errors))
    raise EmailSendError("Не удалось отправить письмо")
