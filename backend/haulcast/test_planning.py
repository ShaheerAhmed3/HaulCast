from datetime import datetime, timezone
from unittest import TestCase

from .planning import MILE, classify, exposure, forecast_at, recommendation, route_checkpoints


class CheckpointRiskTests(TestCase):
    def test_risk_bands_include_shared_boundaries_and_strict_load_cutoffs(self):
        for wind, rain, snow, load, expected in (
            (24.9, 0, 0, 30_000, 0), (25, 0, 0, 30_000, 1),
            (35, 0, 0, 40_000, 2), (35, 0, 0, 40_001, 3),
            (45, 0, 0, 30_000, 3), (45, 0, 0, 30_001, 4),
            (55, 0, 0, 1, 4),
            (0, .10, 0, 30_000, 1), (0, .25, 0, 30_000, 2), (0, .50, 0, 30_000, 3),
            (0, 0, .50, 30_000, 1), (0, 0, 1, 30_000, 2), (0, 0, 2, 30_000, 3),
        ):
            with self.subTest(wind=wind, rain=rain, snow=snow, load=load):
                self.assertEqual(classify(wind, rain, snow, load)["level"], expected)

    def test_recommendation_uses_all_tie_breakers_in_order(self):
        results = [{"id": route, "intervals": []} for route in ("1", "2")]
        for first, second, criterion in (
            ((0, 20, 2, 100), (1, 0, 0, 50), "severeMiles"),
            ((0, 1, 2, 100), (0, 2, 0, 50), "highMiles"),
            ((0, 0, .5, 100), (0, 0, .75, 50), "averageRisk"),
            ((0, 0, 0, 50), (0, 0, 0, 100), "driveSeconds"),
        ):
            with self.subTest(criterion=criterion):
                winners, comparison = recommendation(results, {"1": first, "2": second})
                self.assertEqual(winners, ["1"])
                self.assertEqual(comparison["criterion"], criterion)
        self.assertEqual(recommendation(results, {"1": (0, 0, 0, 50), "2": (0, 0, 0, 50)}),
                         (["1", "2"], None))

    def test_provider_precipitation_at_strict_upper_boundaries(self):
        target = datetime(2026, 12, 7, 10, tzinfo=timezone.utc)
        stamp = "2026-12-07T10:00"
        for rain, showers, snow, expected in (
            (0.1, 25.3, 0, 3),
            (0.1, 25.2999, 0, 3),
            (0.1, 25.3001, 0, 4),
            (0, 0, 7.62, 3),
            (0, 0, 7.6201, 4),
        ):
            with self.subTest(rain=rain, showers=showers, snow=snow):
                reading = forecast_at({"rain": {stamp: rain}, "showers": {stamp: showers},
                                       "snowfall": {stamp: snow}, "wind_speed_10m": {stamp: 10}}, target, 30000)
                self.assertEqual(reading["level"], expected)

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

    def test_unusable_progress_uses_approximate_timing(self):
        departure = datetime(2026, 12, 7, 14, tzinfo=timezone.utc)
        checkpoints, timing = route_checkpoints({
            "coordinates": [(-87.65, 41.85), (-87.45, 41.6), (-87.30, 41.2)],
            "meters": 50 * MILE, "seconds": 3_600,
            "anchors": [(1.5, 600), (1, None), (None, None)],
        }, 25, departure, {"zone": "America/Chicago"}, {"zone": "America/Chicago"})
        self.assertEqual(timing, "approximate")
        self.assertEqual(checkpoints[1]["arrival"], "2026-12-07T14:30:00+00:00")

    def test_three_route_recommendation_changes_after_one_pound(self):
        for load, winner, decisive in ((30000, "1", "driveSeconds"), (30001, "2", "severeMiles")):
            with self.subTest(load=load):
                results, eligible = [], {}
                positions = [0, 25, 50, 75, 100]
                for index in (1, 2, 3):
                    route_id = str(index)
                    route = {"id": route_id, "meters": 100 * MILE, "seconds": 6600 + index * 600,
                             "checkpoints": [{"meters": position * MILE} for position in positions]}
                    readings = [
                        classify(48 if index == 1 and position == 50 else 10, 0,
                                 2.2 if (index == 2 and position == 50) or
                                 (index == 3 and position in (25, 50)) else 0, load)
                        for position in positions
                    ]
                    result, rank = exposure(route, readings)
                    results.append(result)
                    if result["status"] == "eligible":
                        eligible[route_id] = rank
                    self.assertAlmostEqual(sum(result["riskMiles"]), 100)
                winners, comparison = recommendation(results, eligible)
                self.assertEqual(winners, [winner])
                self.assertEqual(comparison["criterion"], decisive)
                self.assertEqual(results[0]["status"], "blocked" if load == 30001 else "eligible")
                if load == 30001:
                    self.assertEqual(comparison["comparator"], "3")
                    self.assertIn(comparison["checkpoint"], [1, 2])

    def test_no_travel_remains_decisive_with_missing_forecasts(self):
        checks = [{"meters": 0}, {"meters": 25 * MILE}]
        blocked, _ = exposure({"id": "1", "meters": 25 * MILE, "seconds": 1800, "checkpoints": checks},
                              [classify(20, 0, None, 35000), classify(55, None, None, 35000)])
        self.assertEqual(blocked["status"], "blocked")
        self.assertEqual(blocked["complete"], 0)
        self.assertAlmostEqual(blocked["riskMiles"][4], 12.5)
        self.assertAlmostEqual(blocked["riskMiles"][5], 12.5)
        self.assertEqual(recommendation([blocked], {}), ([], None))

    def test_exact_or_short_route_length_includes_destination_once(self):
        for distance, spacing, expected in (
            (8, 25, [0, 8]), (50, 25, [0, 25, 50]),
            (62, 50, [0, 50, 62]), (25, 10, [0, 10, 20, 25]),
        ):
            with self.subTest(distance=distance, spacing=spacing):
                checks, _ = route_checkpoints({
                    "coordinates": [(-87.65, 41.85), (-87.3, 41.2)],
                    "meters": distance * MILE, "seconds": 3600, "anchors": [],
                }, spacing, datetime(2026, 12, 7, 14, tzinfo=timezone.utc),
                    {"zone": "America/Chicago"}, {"zone": "America/Indiana/Indianapolis"})
                self.assertEqual([round(c["meters"] / MILE) for c in checks], expected)
                self.assertTrue(checks[-1]["localArrival"].endswith("10:00:00-05:00"))
