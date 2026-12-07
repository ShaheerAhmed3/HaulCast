import json
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from zoneinfo import ZoneInfo

from django.core.cache import cache
from django.test import Client, SimpleTestCase, override_settings

from . import providers
from .urls import parse_departure


class TripApiTests(SimpleTestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)
        departure_day = (datetime.now(timezone.utc) + timedelta(days=2)).astimezone(ZoneInfo("America/Chicago")).date()
        self.form = {
            "origin": {"name": "Chicago", "lat": 41.85, "lon": -87.65, "zone": "America/Chicago"},
            "destination": {"name": "Indianapolis", "lat": 39.77, "lon": -86.16,
                            "zone": "America/Indiana/Indianapolis"},
            "departure": f"{departure_day}T12:00",
            "load": 30_001, "spacing": 25,
        }
        self.route = {"coordinates": [(-87.65, 41.85), (-86.16, 39.77)],
                      "meters": 99_779.328, "seconds": 4_680, "anchors": []}

    def test_health_and_post_csrf(self):
        client = Client(enforce_csrf_checks=True)
        health = client.head("/api/health/")
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.content, b"")
        self.assertEqual(client.get("/api/health/").json(), {"status": "ok"})
        self.assertEqual(client.post("/api/trips/", self.form, content_type="application/json").status_code, 403)

    @patch("haulcast.urls.providers.truck_routes")
    def test_invalid_inputs_never_request_routing(self, truck_routes):
        for changes in ({"destination": self.form["origin"]}, {"spacing": 20}, {"load": True},
                        {"load": 0}, {"load": 200_001}, {"load": 30_000.5}, {"departure": "bad-date"},
                        {"departure": "2035-01-01T08:00"}, {"origin": {**self.form["origin"], "zone": "bad-zone"}}):
            with self.subTest(changes=changes):
                result = self.client.post("/api/trips/", {**self.form, **changes}, content_type="application/json")
                self.assertEqual(result.status_code, 400)
                self.assertTrue(result.json()["error"])
        truck_routes.assert_not_called()

    @patch("haulcast.urls.providers.truck_routes")
    def test_valid_route_survives_duplicate_and_unusable_alternatives(self, truck_routes):
        bad = {**self.route, "meters": float("nan")}
        truck_routes.return_value = ("TomTom", [bad, self.route, self.route, {"coordinates": []}])
        for spacing, checkpoints in ((10, 8), (25, 4), (50, 3)):
            with self.subTest(spacing=spacing):
                response = self.client.post("/api/trips/", {**self.form, "spacing": spacing},
                                            content_type="application/json")
                self.assertEqual(response.status_code, 200)
                (route,) = response.json()["routes"]
                self.assertEqual(route["id"], "1")
                self.assertEqual(route["timing"], "approximate")
                self.assertEqual(len(route["checkpoints"]), checkpoints)
                self.assertEqual(route["checkpoints"][-1]["meters"], route["meters"])
                self.assertEqual(route["checkpoints"][-1]["zone"], self.form["destination"]["zone"])

    @patch("haulcast.urls.providers.truck_routes")
    def test_no_route_and_unusable_route_errors_are_distinct(self, truck_routes):
        for routes, status in (([], 422), ([{"coordinates": []}], 502)):
            with self.subTest(status=status):
                truck_routes.return_value = ("TomTom", routes)
                response = self.client.post("/api/trips/", self.form, content_type="application/json")
                self.assertEqual(response.status_code, status)
        self.assertEqual(self.client.get("/api/trips/expired/checkpoints/").status_code, 404)
        self.assertEqual(self.client.get("/api/trips/expired/corridor/").status_code, 404)

    def test_daylight_saving_gaps_and_repeated_times(self):
        zone = "America/Chicago"
        for month, day, invalid, valid, utc_hour in ((3, 8, "02:30", "03:30", 8), (11, 1, "01:30", "02:30", 8)):
            with self.subTest(month=month), patch("haulcast.urls.datetime", wraps=datetime) as clock:
                clock.now.return_value = datetime(2026, month, day, 6, tzinfo=timezone.utc)
                date = f"2026-{month:02}-{day:02}"
                with self.assertRaisesRegex(ValueError, "daylight-saving"):
                    parse_departure(f"{date}T{invalid}", zone)
                self.assertEqual(parse_departure(f"{date}T{valid}", zone),
                                 datetime(2026, month, day, utc_hour, 30, tzinfo=timezone.utc))


class RoutingProviderTests(SimpleTestCase):
    @patch("haulcast.providers.fetch")
    def test_valhalla_encodes_a_compact_truck_request(self, fetch):
        fetch.return_value = {"trip": {"legs": [{"shape": "??", "maneuvers": []}],
                                       "summary": {"length": 1, "time": 60}}}
        providers.valhalla_routes({"lat": 40, "lon": -88}, {"lat": 41, "lon": -87})
        payload = fetch.call_args.args[1]["json"]
        self.assertNotIn(" ", payload)
        self.assertEqual(json.loads(payload)["costing"], "truck")

    @override_settings(TOMTOM_API_KEY="test-placeholder")
    @patch("haulcast.providers.valhalla_routes")
    @patch("haulcast.providers.fetch")
    def test_readable_primary_route_survives_bad_alternative_and_timing(self, fetch, valhalla):
        valid = {
            "legs": [{"points": [{"longitude": -88, "latitude": 40}, {"longitude": -87, "latitude": 41}]}],
            "summary": {"lengthInMeters": 160_000, "travelTimeInSeconds": 7_000},
            "progress": [{"pointIndex": None}, None],
        }
        fetch.return_value = {"routes": [{"legs": None}, valid]}
        provider, routes = providers.truck_routes({"lat": 40, "lon": -88}, {"lat": 41, "lon": -87},
                                                  datetime.now(timezone.utc))
        self.assertEqual(provider, "TomTom")
        self.assertEqual(len(routes), 1)
        self.assertEqual(routes[0]["coordinates"], [(-88, 40), (-87, 41)])
        valhalla.assert_not_called()

    @override_settings(TOMTOM_API_KEY="test-placeholder")
    @patch("haulcast.providers.valhalla_routes")
    @patch("haulcast.providers.fetch")
    def test_transport_and_malformed_primary_responses_fall_back(self, fetch, valhalla):
        valhalla.return_value = ["fallback route"]
        for result in (providers.ProviderError("Timed out", fallback=True), {"unexpected": []}):
            with self.subTest(result=result):
                fetch.side_effect = [result]
                self.assertEqual(providers.truck_routes({"lat": 40, "lon": -88}, {"lat": 41, "lon": -87},
                                                       datetime.now(timezone.utc)),
                                 ("Valhalla", ["fallback route"]))
        self.assertEqual(valhalla.call_count, 2)

    @patch("haulcast.providers.valhalla_routes")
    @patch("haulcast.providers.tomtom_routes")
    def test_primary_no_route_is_preserved_and_double_failure_is_reported(self, tomtom, valhalla):
        origin, destination, departure = {}, {}, datetime.now(timezone.utc)
        tomtom.return_value = []
        self.assertEqual(providers.truck_routes(origin, destination, departure), ("TomTom", []))
        valhalla.assert_not_called()
        tomtom.side_effect = providers.ProviderError("Temporary failure", fallback=True)
        valhalla.side_effect = KeyError("trip")
        with self.assertRaisesRegex(providers.ProviderError, "unusable data"):
            providers.truck_routes(origin, destination, departure)
