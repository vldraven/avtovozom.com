#!/usr/bin/env bash
# Диагностика SMTP на проде без печати паролей.
# Запуск на сервере: bash scripts/prod-smtp-diagnose.sh /opt/avtovozom
set -euo pipefail

ROOT="${1:-.}"
cd "$ROOT"

echo "=== SMTP diagnose $(date -u +%Y-%m-%dT%H:%M:%SZ) ==="
echo "cwd=$PWD"

if [[ ! -f .env ]]; then
  echo "FAIL: .env не найден в $PWD"
  exit 1
fi

echo "--- .env keys (значения скрыты) ---"
for key in SMTP_HOST SMTP_PORT SMTP_USER SMTP_PASSWORD SMTP_FROM SMTP_TIMEOUT_SEC SMTP_SSL_VERIFY PUBLIC_WEB_ORIGIN; do
  if grep -qE "^[[:space:]]*${key}=" .env; then
    raw="$(grep -E "^[[:space:]]*${key}=" .env | tail -n1 | cut -d= -f2- | tr -d '\r')"
    # убрать окружающие кавычки для длины
    val="${raw%\"}"
    val="${val#\"}"
    val="${val%\'}"
    val="${val#\'}"
    if [[ -z "${val// /}" ]]; then
      echo "$key=SET_BUT_EMPTY"
    elif [[ "$key" == *PASSWORD* ]]; then
      echo "$key=SET len=${#val}"
    else
      echo "$key=SET value=${val}"
    fi
  else
    echo "$key=MISSING"
  fi
done

echo "--- container env (backend) ---"
if docker compose -f docker-compose.prod.yml ps backend --status running >/dev/null 2>&1 \
  || docker compose -f docker-compose.prod.yml ps | grep -q avtovozom_backend; then
  docker compose -f docker-compose.prod.yml exec -T backend python - <<'PY'
import os
keys = [
    "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "SMTP_FROM",
    "SMTP_TIMEOUT_SEC", "SMTP_SSL_VERIFY", "PUBLIC_WEB_ORIGIN",
]
for k in keys:
    v = os.getenv(k)
    if v is None:
        print(f"{k}=UNSET")
    elif k.endswith("PASSWORD"):
        print(f"{k}=SET len={len(v)} has_cr={chr(13) in v}")
    else:
        print(f"{k}={v!r}")
PY

  echo "--- smtp_probe inside backend ---"
  docker compose -f docker-compose.prod.yml exec -T backend python - <<'PY'
from app.email_utils import smtp_probe
import json
print(json.dumps(smtp_probe(), ensure_ascii=False, indent=2))
PY

  echo "--- recent backend email/SMTP logs ---"
  docker compose -f docker-compose.prod.yml logs backend --tail 80 2>/dev/null | grep -iE 'smtp|email|password.reset|письм' || echo "(no matching log lines)"
else
  echo "FAIL: backend container не запущен"
  docker compose -f docker-compose.prod.yml ps || true
  exit 1
fi

echo "=== done ==="
