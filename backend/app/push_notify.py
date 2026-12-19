"""Mobile push notifications via Expo Push API."""

from __future__ import annotations

import logging
import os
from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from .models import UserPushDevice

logger = logging.getLogger(__name__)

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"


def _expo_headers() -> dict[str, str]:
    headers = {"Accept": "application/json", "Content-Type": "application/json"}
    token = (os.getenv("EXPO_ACCESS_TOKEN") or "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def get_user_push_tokens(db: Session, user_id: int) -> list[str]:
    rows = db.execute(
        select(UserPushDevice.push_token).where(UserPushDevice.user_id == user_id)
    ).scalars().all()
    return [t for t in rows if t]


def _check_tickets(response: httpx.Response, expected: int) -> None:
    # Expo can return HTTP 200 with individual ticket errors. Do not log the
    # raw response, which can contain device tokens and notification contents.
    response.raise_for_status()
    tickets = response.json().get("data")
    if not isinstance(tickets, list) or len(tickets) != expected:
        logger.warning("Unexpected Expo push ticket count")
        return
    for ticket in tickets:
        if ticket.get("status") == "ok" and ticket.get("id"):
            continue
        reason = (ticket.get("details") or {}).get("error")
        if reason not in ("DeviceNotRegistered", "MessageTooBig", "MessageRateExceeded",
                          "MismatchSenderId", "InvalidCredentials"):
            reason = "Unknown"
        logger.warning("Expo rejected a push ticket: %s", reason)


def send_push_to_user(
    engine: Engine,
    *,
    user_id: int,
    title: str,
    body: str,
    data: dict[str, Any] | None = None,
) -> None:
    # The request session is owned by FastAPI. Release the worker's DB
    # connection before waiting for the remote notification provider.
    try:
        with Session(engine) as db:
            tokens = get_user_push_tokens(db, user_id)
    except Exception:
        logger.error("Push device lookup failed")
        return
    if not tokens:
        return
    messages = [
        {
            "to": token,
            "sound": "default",
            "title": title,
            "body": body,
            "data": {**(data or {}), "recipient_id": user_id},
            "channelId": "default",
        }
        for token in tokens
    ]
    with httpx.Client(timeout=10.0) as client:
        for offset in range(0, len(messages), 100):
            batch = messages[offset:offset + 100]
            try:
                response = client.post(EXPO_PUSH_URL, json=batch, headers=_expo_headers())
                _check_tickets(response, len(batch))
            except httpx.HTTPStatusError as exc:
                logger.warning("Expo push HTTP status %s", exc.response.status_code)
            except Exception as exc:
                logger.warning("Expo push failed (%s)", type(exc).__name__)


def notify_chat_message(
    engine: Engine,
    *,
    recipient_user_id: int,
    chat_id: int,
) -> None:
    send_push_to_user(
        engine,
        user_id=recipient_user_id,
        title="Новое сообщение",
        body="Откройте чат, чтобы прочитать сообщение",
        data={"chat_id": chat_id},
    )


def notify_new_offer(
    engine: Engine,
    *,
    recipient_user_id: int,
    request_id: int,
    dealer_label: str,
) -> None:
    send_push_to_user(
        engine,
        user_id=recipient_user_id,
        title="Новый расчёт от дилера",
        body=f"{dealer_label} отправил предложение по вашей заявке",
        data={"request_id": request_id},
    )


def chat_message_recipient_user_id(chat, sender_user_id: int) -> int | None:
    """Определяет получателя push для чата."""
    if chat.chat_type == "guest":
        return None
    if chat.chat_type == "platform":
        if sender_user_id == chat.user_id:
            return None
        return chat.user_id
    if chat.dealer_user_id is None:
        return None
    if sender_user_id == chat.user_id:
        return chat.dealer_user_id
    if sender_user_id == chat.dealer_user_id:
        return chat.user_id
    return None
