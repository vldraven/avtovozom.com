"""
Аккуратно проставить hybrid_layout и ice_power_hp у гибридов из комплектации.

Не трогает уже заполненные поля. Не подставляет витринный horsepower как ДВС.
30-мин. мощность из trim обычно нет — её не выдумываем.

Запуск из backend/:
  PYTHONPATH=. python -m scripts.backfill_hybrid_customs_fields
  PYTHONPATH=. python -m scripts.backfill_hybrid_customs_fields --apply
  PYTHONPATH=. python -m scripts.backfill_hybrid_customs_fields --apply --limit 50

В Docker:
  docker compose exec -T backend python -m scripts.backfill_hybrid_customs_fields --apply
"""

from __future__ import annotations

import argparse
import json
import os
import sys

if __name__ == "__main__" and not os.environ.get("PYTHONPATH"):
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import or_, select
from sqlalchemy.orm import joinedload

from app.car_estimates import engine_type_from_fuel_type, invalidate_etc_estimate_caches
from app.db import SessionLocal
from app.fuel_types import (
    hybrid_layout_from_car_trim,
    hybrid_layout_from_text,
    ice_power_hp_from_car_trim,
)
from app.models import Car


def _infer_layout(car: Car) -> str | None:
    layout = hybrid_layout_from_car_trim(car.trim)
    if layout:
        return layout
    for blob in (car.fuel_type, car.title, car.description):
        layout = hybrid_layout_from_text(blob)
        if layout:
            return layout
    return None


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Backfill hybrid_layout / ice_power_hp from Autohome trim"
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Записать в БД (без флага — только dry-run)",
    )
    parser.add_argument("--limit", type=int, default=None, help="Максимум машин")
    args = parser.parse_args()

    db = SessionLocal()
    summary = {
        "scanned": 0,
        "layout_set": 0,
        "ice_set": 0,
        "unchanged": 0,
        "skipped_not_hybrid": 0,
        "samples": [],
    }
    try:
        stmt = (
            select(Car)
            .options(joinedload(Car.trim))
            .where(
                Car.is_active.is_(True),
                or_(
                    Car.fuel_type.ilike("%гиб%"),
                    Car.fuel_type.ilike("%hybrid%"),
                    Car.fuel_type.ilike("%增%"),
                    Car.fuel_type.ilike("%混%"),
                    Car.fuel_type.ilike("%phev%"),
                    Car.fuel_type.ilike("%hev%"),
                ),
            )
            .order_by(Car.id.asc())
        )
        if args.limit is not None and args.limit > 0:
            stmt = stmt.limit(int(args.limit))
        cars = db.execute(stmt).unique().scalars().all()

        for car in cars:
            summary["scanned"] += 1
            if engine_type_from_fuel_type(car.fuel_type) != "hybrid":
                summary["skipped_not_hybrid"] += 1
                continue

            changed = False
            sample = {"id": car.id, "title": (car.title or "")[:80]}

            if not car.hybrid_layout:
                layout = _infer_layout(car)
                if layout:
                    sample["hybrid_layout"] = layout
                    if args.apply:
                        car.hybrid_layout = layout
                    summary["layout_set"] += 1
                    changed = True

            if not getattr(car, "ice_power_hp", None):
                ice = ice_power_hp_from_car_trim(car.trim)
                if ice:
                    sample["ice_power_hp"] = ice
                    if args.apply:
                        car.ice_power_hp = ice
                    summary["ice_set"] += 1
                    changed = True

            if changed:
                if args.apply:
                    # Оценка могла считаться по витринной мощности — сбросим.
                    car.estimated_total_rub = None
                    car.estimate_cbr_date = None
                if len(summary["samples"]) < 40:
                    summary["samples"].append(sample)
            else:
                summary["unchanged"] += 1

        if args.apply:
            db.commit()
            invalidate_etc_estimate_caches()
        else:
            db.rollback()
    finally:
        db.close()

    summary["mode"] = "apply" if args.apply else "dry-run"
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
