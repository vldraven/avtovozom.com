"""Электро и гибриды: совокупный платёж, акциз ст. 193, мощность по ПП № 1291."""

from __future__ import annotations

import unittest

from app.cbr_rates import CbrDailyRates
from app.customs_physical import (
    compute_etc_individual,
    excise_passenger_car_rub,
)

_DAILY = CbrDailyRates(rub_per_unit={"EUR": 100.0, "CNY": 12.0, "USD": 90.0}, rate_date="2026-12-07")
_TARIFFS = {"tariffs": {}, "physical_person": {}}


def _calc(**kwargs):
    base = dict(
        age="1-3",
        engine_type="electric",
        engine_capacity=0,
        power=74,
        price=100_000,
        currency="CNY",
        daily=_DAILY,
        tariffs=_TARIFFS,
    )
    base.update(kwargs)
    return compute_etc_individual(**base)


class Excise2026Tests(unittest.TestCase):
    def test_brackets_apply_to_full_power(self) -> None:
        self.assertEqual(excise_passenger_car_rub(90), (0.0, 0))
        self.assertEqual(excise_passenger_car_rub(91), (91 * 64.0, 64))
        self.assertEqual(excise_passenger_car_rub(150), (150 * 64.0, 64))
        self.assertEqual(excise_passenger_car_rub(151), (151 * 613.0, 613))
        self.assertEqual(excise_passenger_car_rub(200), (200 * 613.0, 613))
        self.assertEqual(excise_passenger_car_rub(201), (201 * 1004.0, 1004))
        self.assertEqual(excise_passenger_car_rub(501), (501 * 1829.0, 1829))


class AggregatePaymentTests(unittest.TestCase):
    def test_electric_splits_duty_excise_vat(self) -> None:
        out, meta = _calc()
        value = 1_200_000.0
        duty = round(value * 0.15, 2)
        self.assertEqual(out["Customs value (RUB)"], value)
        self.assertEqual(out["Duty (RUB)"], duty)
        self.assertEqual(out["Excise (RUB)"], 0.0)
        self.assertEqual(out["VAT (RUB)"], round((value + duty) * 0.22, 2))
        self.assertEqual(out["Clearance Fee (RUB)"], 4924.0)
        self.assertEqual(out["Utilization Fee (RUB)"], 3400.0)
        self.assertEqual(meta["payment_scheme"], "aggregate")
        self.assertEqual(meta["power_hp_for_fees"], 74)
        payments = out["Clearance Fee (RUB)"] + duty + out["VAT (RUB)"] + 3400.0
        self.assertEqual(out["Total Pay (RUB)"], round(payments, 2))

    def test_electric_over_3_years_keeps_15_percent_duty(self) -> None:
        out, _meta = _calc(age="over_7", power=74)
        self.assertEqual(out["Duty (RUB)"], round(1_200_000 * 0.15, 2))
        self.assertEqual(out["Utilization Fee (RUB)"], 5200.0)

    def test_electric_above_80_hp_uses_pp1713_coefficient(self) -> None:
        out, _meta = _calc(power=100)
        self.assertEqual(out["Excise (RUB)"], 100 * 64.0)
        self.assertEqual(out["Utilization Fee (RUB)"], 991_200.0)
        value = 1_200_000.0
        duty = round(value * 0.15, 2)
        self.assertEqual(out["VAT (RUB)"], round((value + duty + 6400) * 0.22, 2))

    def test_company_electric_has_no_personal_util_benefit(self) -> None:
        out, meta = _calc(power=80, owner_type="company")
        self.assertEqual(out["Utilization Fee (RUB)"], 800_800.0)
        self.assertEqual(meta["payment_scheme"], "aggregate")
        self.assertEqual(out["Excise (RUB)"], 0.0)

    def test_sequential_ignores_ice_volume_and_uses_electric_power_only(self) -> None:
        seq, _ = _calc(engine_type="hybrid", hybrid_layout="sequential", engine_capacity=1500, power=100)
        ev, _ = _calc(engine_type="electric", power=100)
        self.assertEqual(seq["Duty (RUB)"], ev["Duty (RUB)"])
        self.assertEqual(seq["Excise (RUB)"], ev["Excise (RUB)"])
        self.assertEqual(seq["VAT (RUB)"], ev["VAT (RUB)"])
        self.assertEqual(seq["Utilization Fee (RUB)"], ev["Utilization Fee (RUB)"])

    def test_legacy_ev_stairs_are_replaced(self) -> None:
        legacy = {
            "2026-01": [
                [80, 58.7],
                [100, 68.4],
                [130, 79.7],
                [160, 92.8],
                [190, 108.1],
                [220, 126.0],
                [250, 146.8],
                [280, 171.0],
                [310, 199.2],
                [340, 199.2],
                [370, 199.2],
                [400, 199.2],
                [430, 199.2],
                [460, 199.2],
                [500, 199.2],
                [999999, 199.2],
            ]
        }
        out, _meta = _calc(
            power=100,
            tariffs={"physical_person": {"util_ev_power_stairs": legacy}},
        )
        self.assertEqual(out["Utilization Fee (RUB)"], 991_200.0)


class ParallelHybridTests(unittest.TestCase):
    def test_parallel_uses_unified_rate_and_sums_power_for_util(self) -> None:
        parallel, meta = _calc(
            engine_type="hybrid",
            hybrid_layout="parallel",
            engine_capacity=1500,
            power=100,
            electric_power_hp=70,
        )
        gasoline, _ = _calc(engine_type="gasoline", engine_capacity=1500, power=100)
        self.assertEqual(parallel["Duty (RUB)"], gasoline["Duty (RUB)"])
        self.assertEqual(parallel["Excise (RUB)"], 0.0)
        self.assertEqual(parallel["VAT (RUB)"], 0.0)
        self.assertEqual(meta["payment_scheme"], "unified_hybrid")
        self.assertEqual(meta["power_hp_for_fees"], 170)
        self.assertGreater(parallel["Utilization Fee (RUB)"], 5200.0)
        self.assertIn("pp1291_ice", meta["utilization_mode"])

    def test_parallel_under_160_hp_keeps_personal_util(self) -> None:
        out, meta = _calc(
            engine_type="hybrid",
            hybrid_layout="parallel",
            engine_capacity=1500,
            power=74,
            electric_power_hp=30,
        )
        self.assertEqual(meta["power_hp_for_fees"], 104)
        self.assertEqual(out["Utilization Fee (RUB)"], 3400.0)


if __name__ == "__main__":
    unittest.main()
