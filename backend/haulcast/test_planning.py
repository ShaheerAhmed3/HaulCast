from datetime import datetime, timezone
from unittest import TestCase

from .planning import MILE, classify, exposure, forecast_at, route_checkpoints


class CheckpointRiskTests(TestCase):
    def test_one_pound_changes_severe_to_no_travel(self):
        self.assertEqual(classify(48, 0, 0, 30000)["level"], 3)
        self.assertEqual(classify(48, 0, 0, 30001)["level"], 4)

    def test_rain_boundary_and_missing_value(self):
        self.assertEqual(classify(20, .25, None, 30000)["level"], 2)
        self.assertEqual(classify(20, 1, None, 30000)["missing"], ["Snow"])
        self.assertEqual(classify(20, 1.0001, None, 30000)["level"], 4)

    def test_forecast_interpolates_wind_and_uses_ending_precipitation_hour(self):
        target = datetime(2026, 12, 7, 10, 30, tzinfo=timezone.utc)
        start, end = "2026-12-07T10:00", "2026-12-07T11:00"
        readings = {"wind_speed_10m": {start: 30, end: 40},
                    "rain": {start: 0, end: 6.35}, "showers": {end: 0}, "snowfall": {end: 0}}
        evaluation = forecast_at(readings, target, 30000)
        self.assertAlmostEqual(evaluation["wind"], 35)
        self.assertAlmostEqual(evaluation["rain"], .25)
        self.assertEqual(evaluation["level"], 2)

    def test_final_partial_gap_is_included(self):
        route, timing = route_checkpoints({
            "coordinates": [(-87.65, 41.85), (-87.45, 41.6), (-87.30, 41.2)],
            "meters": 62 * MILE, "seconds": 78 * 60, "anchors": [],
        }, 25, datetime(2026, 12, 7, 14, tzinfo=timezone.utc),
            {"zone": "America/Chicago"}, {"zone": "America/Indiana/Indianapolis"})
        self.assertEqual([round(c["meters"]/MILE) for c in route], [0, 25, 50, 62])
        self.assertEqual(timing, "approximate")
        risk, _ = exposure({"id": "1", "meters": 62*MILE, "seconds": 78*60, "checkpoints": route},
                           [{"level": value, "missing": []} for value in (0, 2, 3, 0)])
        for actual, expected in zip(risk["riskMiles"], (18.5, 0, 25, 18.5, 0, 0)):
            self.assertAlmostEqual(actual, expected)
