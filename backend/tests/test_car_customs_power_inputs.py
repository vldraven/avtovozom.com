"""Поля 30-мин. мощности, ice_power_hp и hybrid_layout для авторасчёта карточки."""

from __future__ import annotations

import unittest
from types import SimpleNamespace

from app.car_estimates import car_customs_power_inputs, engine_type_from_fuel_type


def _car(**kwargs):
    base = {
        "fuel_type": "бензин",
        "horsepower": 150,
        "ice_power_hp": None,
        "electric_power_30min_hp": None,
        "hybrid_layout": None,
    }
    base.update(kwargs)
    return SimpleNamespace(**base)


class TestEngineTypeFromFuel(unittest.TestCase):
    def test_hybrid_before_electric(self) -> None:
        self.assertEqual(engine_type_from_fuel_type("plug-in hybrid electric"), "hybrid")
        self.assertEqual(engine_type_from_fuel_type("гибрид"), "hybrid")
        self.assertEqual(engine_type_from_fuel_type("электро"), "electric")


class TestCarCustomsPowerInputs(unittest.TestCase):
    def test_ice_uses_horsepower(self) -> None:
        self.assertEqual(
            car_customs_power_inputs(_car(fuel_type="бензин", horsepower=184)),
            (184, None, None),
        )

    def test_electric_requires_30min(self) -> None:
        self.assertIsNone(
            car_customs_power_inputs(
                _car(fuel_type="электро", horsepower=300, electric_power_30min_hp=None)
            )
        )
        self.assertEqual(
            car_customs_power_inputs(
                _car(fuel_type="электро", horsepower=300, electric_power_30min_hp=120)
            ),
            (120, None, None),
        )

    def test_hybrid_requires_layout_and_30min(self) -> None:
        self.assertIsNone(
            car_customs_power_inputs(
                _car(
                    fuel_type="гибрид",
                    horsepower=150,
                    electric_power_30min_hp=100,
                    hybrid_layout=None,
                )
            )
        )
        self.assertEqual(
            car_customs_power_inputs(
                _car(
                    fuel_type="гибрид",
                    horsepower=258,
                    electric_power_30min_hp=100,
                    hybrid_layout="sequential",
                )
            ),
            (100, "sequential", None),
        )

    def test_parallel_uses_ice_power_not_showcase(self) -> None:
        self.assertIsNone(
            car_customs_power_inputs(
                _car(
                    fuel_type="гибрид",
                    horsepower=258,
                    ice_power_hp=None,
                    electric_power_30min_hp=70,
                    hybrid_layout="parallel",
                )
            )
        )
        self.assertEqual(
            car_customs_power_inputs(
                _car(
                    fuel_type="гибрид",
                    horsepower=258,
                    ice_power_hp=150,
                    electric_power_30min_hp=70,
                    hybrid_layout="parallel",
                )
            ),
            (150, "parallel", 70),
        )


if __name__ == "__main__":
    unittest.main()
