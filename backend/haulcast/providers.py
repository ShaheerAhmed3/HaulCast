import json
import math
import time
from threading import Lock
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

from django.conf import settings


class ProviderError(Exception):
    def __init__(self, message, *, fallback=False, status=502, upstream_status=None,
                 retry_after=None, category="invalid_response"):
        super().__init__(message)
        self.fallback = fallback
        self.status = status
        self.upstream_status = upstream_status
        self.retry_after = retry_after
        self.category = category


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


router_lock = Lock()
last_valhalla_request = -math.inf


def fetch(base, params, *, timeout=8, headers=None, no_route_codes=()):
    req = Request(base + "?" + urlencode(params), headers=headers or {})
    try:
        with build_opener(NoRedirect()).open(req, timeout=timeout) as response:
            return json.load(response)
    except HTTPError as error:
        retryable = error.code in (408, 429) or error.code >= 500
        if no_route_codes and error.code in (400, 404):
            try:
                body = json.loads(error.read(64 * 1024))
                code = body.get("detailedError", {}).get("code") or body.get("error_code")
                if code in no_route_codes:
                    raise ProviderError("No truck route was found for this trip.", status=422) from None
            except (ValueError, AttributeError):
                pass
        raise ProviderError("The provider could not complete this request.", fallback=retryable,
                            upstream_status=error.code, retry_after=error.headers.get("Retry-After"),
                            category="http_error") from None
    except (URLError, OSError, ValueError) as error:
        cause = error.reason if isinstance(error, URLError) else error
        category = "timeout" if isinstance(cause, TimeoutError) else (
            "invalid_response" if isinstance(error, ValueError) else "connection_error"
        )
        raise ProviderError("The provider is temporarily unavailable.", fallback=True, category=category) from None


def search_places(query):
    data = fetch("https://geocoding-api.open-meteo.com/v1/search", {
        "name": query, "countryCode": "US", "count": 10, "language": "en",
    })
    excluded = {"Alaska", "Hawaii", "Puerto Rico", "Guam", "American Samoa",
                "U.S. Virgin Islands", "Northern Mariana Islands"}
    return [
        {"name": f"{p['name']}, {p['admin1']}", "lat": p["latitude"],
         "lon": p["longitude"], "zone": p["timezone"], "id": p["id"]}
        for p in data.get("results", []) if p.get("admin1") and
        p["admin1"] not in excluded and p.get("timezone")
    ]


def tomtom_routes(origin, destination, departure):
    if not settings.TOMTOM_API_KEY:
        raise ProviderError("The server needs a TomTom API key.", status=503)
    endpoints = ":".join(f"{p['lat']},{p['lon']}" for p in (origin, destination))
    data = fetch(f"https://api.tomtom.com/routing/1/calculateRoute/{endpoints}/json", {
        "key": settings.TOMTOM_API_KEY, "travelMode": "truck", "vehicleCommercial": "true",
        "departAt": departure.isoformat(), "maxAlternatives": 2, "traffic": "true",
        "routeRepresentation": "polyline", "extendedRouteRepresentation": "travelTime",
    }, no_route_codes=("NO_ROUTE_FOUND",))
    candidates = data["routes"]
    if not isinstance(candidates, list):
        raise ValueError("Unexpected TomTom route list.")
    routes = []
    for route in candidates:
        try:
            coordinates = [(point["longitude"], point["latitude"])
                           for leg in route["legs"] for point in leg["points"]]
            summary = route["summary"]
            meters, seconds = summary["lengthInMeters"], summary["travelTimeInSeconds"]
        except (KeyError, TypeError):
            continue
        progress = route.get("progress")
        anchors = [(point.get("pointIndex"), point.get("travelTimeInSeconds"))
                   for point in progress if isinstance(point, dict)] if isinstance(progress, list) else []
        routes.append({"coordinates": coordinates, "meters": meters, "seconds": seconds, "anchors": anchors})
    if candidates and not routes:
        raise ValueError("TomTom returned no readable routes.")
    return routes


def decode_polyline(value):
    point = [0, 0]
    coordinates = []
    chars = iter(value)
    for first in chars:
        for axis, initial in enumerate((first, None)):
            char = initial if initial is not None else next(chars)
            number = shift = 0
            while True:
                byte = ord(char) - 63
                number |= (byte & 31) << shift
                if byte < 32:
                    break
                shift += 5
                char = next(chars)
            point[axis] += ~(number >> 1) if number & 1 else number >> 1
        coordinates.append((point[1] / 1e6, point[0] / 1e6))
    return coordinates


def valhalla_routes(origin, destination):
    global last_valhalla_request
    payload = {"locations": [{"lat": p["lat"], "lon": p["lon"]} for p in (origin, destination)],
               "costing": "truck", "alternates": 2, "units": "kilometers"}
    with router_lock:
        time.sleep(max(0, last_valhalla_request + 1.05 - time.monotonic()))
        last_valhalla_request = time.monotonic()
        client_id = settings.ALLOWED_HOSTS[-1] if len(settings.ALLOWED_HOSTS) > 2 else "HaulCast-local"
        data = fetch("https://valhalla1.openstreetmap.de/route", {"json": json.dumps(payload, separators=(",", ":"))},
                     headers={"X-Client-Id": client_id, "User-Agent": client_id}, no_route_codes=(442,))
    routes = []
    for item in [data, *data.get("alternates", [])]:
        trip = item["trip"]
        leg = trip["legs"][0]
        elapsed = 0
        anchors = [(0, 0)]
        for maneuver in leg.get("maneuvers", []):
            elapsed += maneuver["time"]
            anchors.append((maneuver["end_shape_index"], elapsed))
        routes.append({"coordinates": decode_polyline(leg["shape"]),
                       "meters": trip["summary"]["length"] * 1000,
                       "seconds": trip["summary"]["time"], "anchors": anchors})
    return routes


def truck_routes(origin, destination, departure):
    try:
        return "TomTom", tomtom_routes(origin, destination, departure)
    except ProviderError as exc:
        if not exc.fallback:
            raise
    except (AttributeError, KeyError, TypeError, ValueError):
        # Use the fallback when the primary response cannot be decoded.
        pass
    try:
        return "Valhalla", valhalla_routes(origin, destination)
    except (AttributeError, KeyError, StopIteration, TypeError, ValueError) as exc:
        raise ProviderError("Routing returned unusable data. Try planning the trip again.") from exc


def hourly_forecast(points, start, end):
    endpoint = "https://api.open-meteo.com/v1/forecast"
    headers = None
    if settings.WEATHER_WORKER_URL:
        if not settings.WEATHER_WORKER_TOKEN:
            raise ProviderError("The weather service is missing its access token.", category="configuration")
        endpoint = settings.WEATHER_WORKER_URL
        headers = {
            "Authorization": f"Bearer {settings.WEATHER_WORKER_TOKEN}",
            "User-Agent": "HaulCast/1.0 (https://haulcast-zd6z.onrender.com/)",
        }
    data = fetch(endpoint, {
        "latitude": ",".join(f"{lat:.5f}" for lon, lat in points),
        "longitude": ",".join(f"{lon:.5f}" for lon, lat in points),
        "hourly": "wind_speed_10m,rain,showers,snowfall", "wind_speed_unit": "mph",
        "timezone": "GMT", "start_date": start.isoformat(), "end_date": end.isoformat(),
    }, timeout=12, headers=headers)
    return data if isinstance(data, list) else [data]
