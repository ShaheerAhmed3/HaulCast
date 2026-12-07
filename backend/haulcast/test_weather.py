from datetime import date, datetime, timezone
from unittest.mock import patch

from django.core.cache import cache
from django.test import SimpleTestCase, override_settings

from .providers import ProviderError, hourly_forecast
from .urls import load_weather


class ForecastRecoveryTests(SimpleTestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)
        self.points = [(-90 + i * .01, 40) for i in range(33)]
        self.moments = [datetime.now(timezone.utc)]

    @patch("haulcast.urls.providers.hourly_forecast")
    def test_retry_keeps_successful_batch_and_only_refetches_missing_locations(self, fetch):
        fetch.side_effect = [[{}] * 32, ProviderError("Timeout"), [{}]]
        with self.assertLogs("haulcast.urls", level="WARNING") as logs:
            partial, retry = load_weather(self.points, self.moments, "checkpoints:trip")
        self.assertIn("locations=1", logs.output[0])
        self.assertEqual(len(partial), 32)
        self.assertTrue(retry)
        recovered, retry = load_weather(self.points, self.moments, "checkpoints:trip")
        self.assertEqual(len(recovered), 33)
        self.assertFalse(retry)
        self.assertEqual([len(call.args[0]) for call in fetch.call_args_list], [32, 1, 1])

    @patch("haulcast.urls.providers.hourly_forecast")
    def test_rate_limit_pauses_other_batches(self, fetch):
        fetch.side_effect = ProviderError("Rate limited", upstream_status=429, retry_after="60")
        with self.assertLogs("haulcast.urls", level="WARNING"):
            _, retry = load_weather(self.points, self.moments, "checkpoints:trip")
        self.assertTrue(retry)
        _, retry = load_weather(self.points, self.moments, "corridor:trip")
        self.assertTrue(retry)
        self.assertEqual(fetch.call_count, 1)

    @override_settings(WEATHER_WORKER_URL="https://weather.example/v1/forecast", WEATHER_WORKER_TOKEN="test-secret")
    @patch("haulcast.providers.fetch")
    def test_configured_worker_receives_forecast_with_server_token(self, fetch):
        fetch.return_value = {"hourly": {}}
        day = date(2026, 12, 7)
        self.assertEqual(hourly_forecast([(-87.65, 41.85)], day, day), [{"hourly": {}}])
        endpoint, query = fetch.call_args.args
        self.assertEqual(endpoint, "https://weather.example/v1/forecast")
        self.assertEqual(query["latitude"], "41.85000")
        self.assertEqual(query["start_date"], "2026-12-07")
        headers = fetch.call_args.kwargs["headers"]
        self.assertEqual(headers["Authorization"], "Bearer test-secret")
        self.assertTrue(headers["User-Agent"].startswith("HaulCast/"))
