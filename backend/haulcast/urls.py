import json
from datetime import datetime, timedelta, timezone
from threading import Lock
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

weather_lock = Lock()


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
    try:
        for raw in raw_routes:
            shape = tuple(raw["coordinates"])
            if shape in seen:
                continue
            seen.add(shape)
            checks, timing = planning.route_checkpoints(raw, spacing, departure, origin, destination)
            routes.append({**{k: raw[k] for k in ("coordinates", "meters", "seconds")},
                           "id": str(len(routes)+1), "checkpoints": checks, "timing": timing})
    except (KeyError, ValueError, TypeError):
        return error("Routing returned unusable geometry. Try again.", 502)
    if not routes:
        return error("No truck route was found for this trip.", 422)
    result = {"id": uuid4().hex, "provider": provider, "routes": routes, "origin": origin,
              "destination": destination, "departure": departure.isoformat(), "spacing": spacing, "load": load}
    cache.set("trip:" + result["id"], result, 1800)
    return JsonResponse(result)


def load_weather(points, moments):
    start = min(moments).date()
    end = min((max(moments) + timedelta(hours=1)).date(),
              datetime.now(timezone.utc).date() + timedelta(days=15))
    unique = list(dict.fromkeys(tuple(point) for point in points))
    if start > end:
        return {}, False
    forecasts, failed = {}, False
    for index in range(0, len(unique), 32):
        batch = unique[index:index+32]
        try:
            weather = providers.hourly_forecast(batch, start, end)
            if len(weather) != len(batch):
                raise providers.ProviderError("Unexpected forecast result.")
            forecasts.update((point, planning.forecast_lookup(series)) for point, series in zip(batch, weather))
        except providers.ProviderError:
            failed = True
    return forecasts, failed


@require_GET
def checkpoints(request, trip_id):
    plan = cache.get("trip:" + trip_id)
    if not plan:
        return error("This trip expired. Plan the trip again to refresh its routes.", 404)
    with weather_lock:
        if cached := cache.get("checkpoints:" + trip_id):
            return JsonResponse(cached)
        checks = [point for route in plan["routes"] for point in route["checkpoints"]]
        forecasts, failed = load_weather([c["point"] for c in checks],
                                         [datetime.fromisoformat(c["arrival"]) for c in checks])
        results, ranks = [], {}
        for route in plan["routes"]:
            readings = [planning.forecast_at(forecasts.get(tuple(c["point"]), {}),
                        datetime.fromisoformat(c["arrival"]), plan["load"]) for c in route["checkpoints"]]
            result, rank = planning.exposure(route, readings)
            results.append(result)
            if result["status"] == "eligible":
                ranks[route["id"]] = rank
        eligible = sorted(ranks, key=ranks.get)
        winners = [key for key in eligible if ranks[key] == ranks[eligible[0]]]
        reason = None
        if len(winners) == 1 and len(eligible) > 1:
            index = next(i for i, (a, b) in enumerate(zip(ranks[eligible[0]], ranks[eligible[1]])) if a != b)
            reason = ["Fewest Severe miles", "Fewest High miles", "Lowest average risk", "Shortest drive time"][index]
        response = {"id": trip_id, "routes": results, "winners": winners, "reason": reason, "retry": failed}
        if not failed:
            cache.set("checkpoints:" + trip_id, response, 1800)
        return JsonResponse(response)


@require_GET
def corridor(request, trip_id):
    plan = cache.get("trip:" + trip_id)
    if not plan:
        return error("This trip expired. Plan the trip again to refresh its routes.", 404)
    with weather_lock:
        if cached := cache.get("corridor:" + trip_id):
            return JsonResponse(cached)
        departure = datetime.fromisoformat(plan["departure"])
        moments = [departure + timedelta(hours=hour) for hour in range(49)]
        cells = corridor_cells(plan["routes"])
        forecasts, failed = load_weather([cell["point"] for cell in cells], moments)
        for cell in cells:
            series = forecasts.get(cell.pop("point"), {})
            cell["frames"] = [planning.forecast_at(series, moment, plan["load"]) for moment in moments]
        result = {"id": trip_id, "cells": cells, "retry": failed}
        if not failed:
            cache.set("corridor:" + trip_id, result, 1800)
        return JsonResponse(result)


urlpatterns = [
    path("", index), path("api/health/", health), path("api/places/", places),
    path("api/trips/", trip), path("api/trips/<str:trip_id>/checkpoints/", checkpoints),
    path("api/trips/<str:trip_id>/corridor/", corridor),
]
