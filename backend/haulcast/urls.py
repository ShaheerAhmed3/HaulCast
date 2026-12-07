import json
import logging
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from math import isfinite
from threading import BoundedSemaphore, Lock
from time import monotonic
from uuid import uuid4
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.conf import settings
from django.core.cache import cache
from django.http import FileResponse, HttpResponse, JsonResponse
from django.urls import path
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_POST, require_safe

from . import planning, providers
from .corridor import corridor_cells

logger = logging.getLogger(__name__)
weather_locks = tuple(Lock() for _ in range(32))
weather_slots = BoundedSemaphore(2)
WEATHER_CACHE_SECONDS = 1800
WEATHER_BACKOFF_KEY = "open-meteo:forecast:backoff"


def error(message, status):
    return JsonResponse({"error": message}, status=status)


@ensure_csrf_cookie
def index(request):
    page = settings.ROOT / "frontend/dist/index.html"
    if not page.is_file():
        return HttpResponse("Build the frontend or open the Vite development server.", status=503)
    return FileResponse(page.open("rb"), content_type="text/html")


@require_safe
@ensure_csrf_cookie
def health(request):
    return JsonResponse({"status": "ok"})


@require_GET
def places(request):
    query = request.GET.get("q", "").strip()
    if not 2 <= len(query) <= 90:
        return error("Enter a city or ZIP code.", 400)
    try:
        return JsonResponse({"places": providers.search_places(query)})
    except providers.ProviderError:
        return error("City search is temporarily unavailable. Try again.", 502)


def parse_place(value):
    name, lat, lon, zone = (value[k] for k in ("name", "lat", "lon", "zone"))
    if not isinstance(name, str) or not 1 <= len(name) <= 100 or not (
        24 <= lat <= 50 and -125 <= lon <= -66
    ):
        raise ValueError("Choose a city in the contiguous U.S.")
    ZoneInfo(zone)
    return {"name": name, "lat": lat, "lon": lon, "zone": zone}


def parse_departure(value, zone):
    naive = datetime.fromisoformat(value)
    if naive.tzinfo is not None:
        raise ValueError("Enter departure in the origin’s local time.")
    tz = ZoneInfo(zone)
    instants = {candidate for fold in (0, 1)
                if (candidate := naive.replace(tzinfo=tz, fold=fold).astimezone(timezone.utc))
                .astimezone(tz).replace(tzinfo=None) == naive}
    if len(instants) != 1:
        raise ValueError("Choose a departure outside the daylight-saving clock change.")
    moment = instants.pop()
    now = datetime.now(timezone.utc)
    if not now - timedelta(minutes=2) <= moment <= now + timedelta(days=12):
        raise ValueError("Choose a departure in the next 12 days.")
    return moment


@require_POST
def trip(request):
    try:
        form = json.loads(request.body)
        origin, destination = (parse_place(form[key]) for key in ("origin", "destination"))
        if (origin["lat"], origin["lon"]) == (destination["lat"], destination["lon"]):
            raise ValueError("Choose different starting and ending places.")
        load, spacing = int(form["load"]), int(form["spacing"])
        if isinstance(form["load"], bool) or load != form["load"] or not 0 < load <= 200000:
            raise ValueError("Enter a cargo weight from 1 to 200,000 lb.")
        if spacing not in (10, 25, 50) or spacing != form["spacing"]:
            raise ValueError("Choose a checkpoint spacing of 10, 25 or 50 miles.")
        departure = parse_departure(form["departure"], origin["zone"])
    except (ValueError, TypeError, KeyError, ZoneInfoNotFoundError, OverflowError, AttributeError) as exc:
        return error(str(exc) if type(exc) is ValueError else "Check your trip details.", 400)
    try:
        provider, raw_routes = providers.truck_routes(origin, destination, departure)
    except providers.ProviderError as exc:
        return error(str(exc), exc.status)
    routes, seen = [], set()
    for raw in raw_routes:
        try:
            shape = tuple(raw["coordinates"])
            if shape in seen or not all(-180 <= lon <= 180 and -90 <= lat <= 90 for lon, lat in shape):
                continue
            if not all(isfinite(raw[key]) and raw[key] > 0 for key in ("meters", "seconds")):
                continue
            checks, timing = planning.route_checkpoints(raw, spacing, departure, origin, destination)
        except (IndexError, KeyError, OverflowError, TypeError, ValueError):
            continue
        seen.add(shape)
        routes.append({**{k: raw[k] for k in ("coordinates", "meters", "seconds")},
                       "id": str(len(routes)+1), "checkpoints": checks, "timing": timing})
    if raw_routes and not routes:
        return error("Routing returned unusable geometry. Try again.", 502)
    if not routes:
        return error("No truck route was found for this trip.", 422)
    result = {"id": uuid4().hex, "provider": provider, "routes": routes, "origin": origin,
              "destination": destination, "departure": departure.isoformat(), "spacing": spacing, "load": load}
    cache.set("trip:" + result["id"], result, 1800)
    return JsonResponse(result)


def forecast_end():
    return datetime.now(timezone.utc).date() + timedelta(days=15)


def outside_forecast(moment):
    last_hour = datetime.combine(forecast_end(), datetime.min.time(), timezone.utc) + timedelta(hours=23)
    return moment > last_hour


def weather_backoff(exc):
    if not exc.retry_after and exc.upstream_status != 429:
        return
    try:
        seconds = int(exc.retry_after or 30)
    except ValueError:
        try:
            seconds = int((parsedate_to_datetime(exc.retry_after) - datetime.now(timezone.utc)).total_seconds())
        except (ValueError, TypeError):
            seconds = 30
    cache.set(WEATHER_BACKOFF_KEY, True, max(1, seconds))


def load_weather(points, moments, cache_key):
    start = min(moments).date()
    end = min((max(moments) + timedelta(hours=1)).date(), forecast_end())
    unique = list(dict.fromkeys(tuple(point) for point in points))
    if start > end:
        return {}, False
    key = f"{cache_key}:series:{start}:{end}"
    forecasts = cache.get(key, {})
    remaining = [point for point in unique if point not in forecasts]
    for index in range(0, len(remaining), 32):
        batch = remaining[index:index+32]
        with weather_slots:
            if cache.get(WEATHER_BACKOFF_KEY):
                break
            started = monotonic()
            try:
                weather = providers.hourly_forecast(batch, start, end)
                if len(weather) != len(batch):
                    raise providers.ProviderError("Unexpected forecast result.")
                forecasts.update((point, planning.forecast_lookup(series)) for point, series in zip(batch, weather))
            except (providers.ProviderError, TypeError, AttributeError) as exc:
                if isinstance(exc, providers.ProviderError):
                    weather_backoff(exc)
                logger.warning("Forecast batch failed: stage=%s status=%s reason=%s locations=%d dates=%s/%s elapsed=%.2fs",
                               cache_key.split(":", 1)[0], getattr(exc, "upstream_status", None),
                               getattr(exc, "category", "invalid_response"), len(batch), start, end, monotonic() - started)
    failed = any(point not in forecasts for point in unique)
    if failed and forecasts:
        cache.set(key, forecasts, WEATHER_CACHE_SECONDS)
    elif not failed:
        cache.delete(key)
    return forecasts, failed


@require_GET
def checkpoints(request, trip_id):
    plan = cache.get("trip:" + trip_id)
    if not plan:
        return error("This trip expired. Plan the trip again to refresh its routes.", 404)
    key = "checkpoints:" + trip_id
    with weather_locks[hash(key) % len(weather_locks)]:
        if cached := cache.get(key):
            return JsonResponse(cached)
        checks = [point for route in plan["routes"] for point in route["checkpoints"]]
        forecasts, failed = load_weather([c["point"] for c in checks],
                                         [datetime.fromisoformat(c["arrival"]) for c in checks], key)
        results, ranks = [], {}
        for route in plan["routes"]:
            readings = [planning.forecast_at(forecasts.get(tuple(c["point"]), {}),
                        datetime.fromisoformat(c["arrival"]), plan["load"]) for c in route["checkpoints"]]
            result, rank = planning.exposure(route, readings)
            result["beyondHorizon"] = sum(outside_forecast(datetime.fromisoformat(c["arrival"]))
                                          for c in route["checkpoints"])
            results.append(result)
            if result["status"] == "eligible":
                ranks[route["id"]] = rank
        winners, comparison = planning.recommendation(results, ranks)
        response = {"id": trip_id, "routes": results, "winners": winners,
                    "comparison": comparison, "retry": failed}
        if not failed:
            cache.set(key, response, WEATHER_CACHE_SECONDS)
        return JsonResponse(response)


@require_GET
def corridor(request, trip_id):
    plan = cache.get("trip:" + trip_id)
    if not plan:
        return error("This trip expired. Plan the trip again to refresh its routes.", 404)
    key = "corridor:" + trip_id
    with weather_locks[hash(key) % len(weather_locks)]:
        if cached := cache.get(key):
            return JsonResponse(cached)
        departure = datetime.fromisoformat(plan["departure"])
        moments = [departure + timedelta(hours=hour) for hour in range(49)]
        cells = corridor_cells(plan["routes"])
        forecasts, failed = load_weather([cell["point"] for cell in cells], moments, key)
        for cell in cells:
            series = forecasts.get(cell.pop("point"), {})
            cell["frames"] = [planning.forecast_at(series, moment, plan["load"]) for moment in moments]
        result = {"id": trip_id, "cells": cells, "retry": failed,
                  "firstUnavailableHour": next((hour for hour, moment in enumerate(moments)
                                                if outside_forecast(moment)), None)}
        if not failed:
            cache.set(key, result, WEATHER_CACHE_SECONDS)
        return JsonResponse(result)


urlpatterns = [
    path("", index), path("api/health/", health), path("api/places/", places),
    path("api/trips/", trip), path("api/trips/<str:trip_id>/checkpoints/", checkpoints),
    path("api/trips/<str:trip_id>/corridor/", corridor),
]
