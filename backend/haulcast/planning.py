from bisect import bisect_left
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from functools import lru_cache
from math import asin, cos, radians, sin, sqrt
from zoneinfo import ZoneInfo

from timezonefinder import TimezoneFinder

MILE = 1609.344
LEVELS = ("Low", "Moderate", "High", "Severe", "No Travel")
RANK_CRITERIA = ("severeMiles", "highMiles", "averageRisk", "driveSeconds")
RAIN_BANDS = (Decimal(".10"), Decimal(".25"), Decimal(".50"))
SNOW_BANDS = (Decimal(".5"), 1, 2)
MM_PER_INCH = Decimal("25.4")
CM_PER_INCH = Decimal("2.54")


@lru_cache(maxsize=1)
def zone_finder():
    return TimezoneFinder(in_memory=True)


def distance(first, second):
    lon1, lat1 = map(radians, first)
    lon2, lat2 = map(radians, second)
    h = sin((lat2-lat1)/2)**2 + cos(lat1)*cos(lat2)*sin((lon2-lon1)/2)**2
    return 12_742_000 * asin(sqrt(min(1, h)))


def fraction_at(position, start, end):
    return (position-start)/(end-start) if end > start else 0


def interpolate(position, xs, ys):
    index = bisect_left(xs, position)
    if index == 0 or xs[index] == position:
        return ys[index]
    fraction = fraction_at(position, xs[index-1], xs[index])
    return ys[index-1] + fraction * (ys[index]-ys[index-1])


def route_checkpoints(raw, spacing, departure, origin, destination):
    coords = raw["coordinates"]
    meters, duration = raw["meters"], raw["seconds"]
    cumulative = [0.]
    for first, second in zip(coords, coords[1:]):
        cumulative.append(cumulative[-1] + distance(first, second))
    if not cumulative[-1] or meters <= 0 or duration <= 0:
        raise ValueError("Invalid route geometry or duration.")
    lengths = [d / cumulative[-1] * meters for d in cumulative]
    lengths[-1] = meters
    anchors = {position: elapsed for i, elapsed in raw["anchors"]
               if type(i) is int and 0 <= i < len(lengths) and 0 < (position := lengths[i]) < meters
               and type(elapsed) in (int, float) and 0 <= elapsed <= duration}
    timed = sorted({0: 0, **anchors, meters: duration}.items())
    if any(a[1] > b[1] for a, b in zip(timed, timed[1:])):
        timed = [(0, 0), (meters, duration)]
    timing_distances, times = zip(*timed)
    interval = spacing * MILE
    positions = [i * interval for i in range(int(meters/interval) + 1)
                 if i * interval < meters - 0.001] + [meters]
    checkpoints = []
    for position in positions:
        if position in (0, meters):
            point, zone = (coords[0], origin["zone"]) if position == 0 else (coords[-1], destination["zone"])
        else:
            index = bisect_left(lengths, position)
            fraction = fraction_at(position, lengths[index-1], lengths[index])
            point = tuple(a + fraction*(b-a) for a, b in zip(coords[index-1], coords[index]))
            zone = zone_finder().timezone_at(lng=point[0], lat=point[1]) or origin["zone"]
        elapsed = interpolate(position, timing_distances, times)
        arrival = departure.astimezone(timezone.utc) + timedelta(seconds=elapsed)
        checkpoints.append({"meters": position, "point": point, "arrival": arrival.isoformat(),
                            "localArrival": arrival.astimezone(ZoneInfo(zone)).isoformat(), "zone": zone})
    return checkpoints, "detailed" if len(timed) > 2 else "approximate"


def level(value, thresholds, upper=None):
    if upper is not None:
        return 4 if value > upper else sum(value >= cutoff for cutoff in thresholds)
    return sum(value >= cutoff for cutoff in thresholds)


def classify(wind, rain, snow, load, rain_complete=True):
    severities = {}
    wind_rule = None
    if wind is not None:
        wind_level = level(wind, (25, 35, 45, 55))
        if wind_level == 3 and load > 30000:
            wind_level = 4
            wind_rule = "45 to under 55 mph with cargo over 30,000 lb"
        elif wind_level == 2 and load > 40000:
            wind_level = 3
            wind_rule = "35 to under 45 mph with cargo over 40,000 lb"
        severities["Wind"] = wind_level
    if rain is not None:
        severities["Rain"] = level(Decimal(str(rain)), RAIN_BANDS, 1)
    if snow is not None:
        severities["Snow"] = level(Decimal(str(snow)), SNOW_BANDS, 3)
    risk = max(severities.values(), default=None)
    missing = [name for name in ("Wind", "Rain", "Snow")
               if name not in severities or (name == "Rain" and not rain_complete)]
    return {"level": risk, "causes": [name for name, value in severities.items() if value == risk],
            "missing": missing, "wind": wind, "windRule": wind_rule,
            "rain": float(rain) if rain is not None else None,
            "snow": float(snow) if snow is not None else None}


def forecast_lookup(series):
    hours = series.get("hourly", {})
    units = series.get("hourly_units", {})
    valid_units = {"wind_speed_10m": ("mp/h", "mph"), "rain": ("mm",), "showers": ("mm",), "snowfall": ("cm",)}
    return {
        name: dict(zip(hours.get("time", []), hours.get(name, []))) if units.get(name) in accepted else {}
        for name, accepted in valid_units.items()
    }


def forecast_at(series, when, load):
    hour = when.replace(minute=0, second=0, microsecond=0)
    next_hour = hour + timedelta(hours=1)
    key, next_key = (t.strftime("%Y-%m-%dT%H:%M") for t in (hour, next_hour))

    def read(name, stamp):
        value = series.get(name, {}).get(stamp)
        return value if type(value) in (int, float) and 0 <= value < float("inf") else None

    wind = read("wind_speed_10m", key)
    if when != hour:
        later = read("wind_speed_10m", next_key)
        wind = (wind + (later-wind) * (when-hour).total_seconds()/3600
                if wind is not None and later is not None else None)
    stamp = key if when == hour else next_key
    rain_parts = [v for name in ("rain", "showers") if (v := read(name, stamp)) is not None]
    snow = read("snowfall", stamp)
    rain = sum(Decimal(str(part)) for part in rain_parts) / MM_PER_INCH if rain_parts else None
    snowfall = Decimal(str(snow)) / CM_PER_INCH if snow is not None else None
    return classify(wind, rain, snowfall, load, len(rain_parts) == 2)


def exposure(route, readings):
    buckets = [0.] * 6
    positions = [checkpoint["meters"] for checkpoint in route["checkpoints"]]
    edges = [0, *((a + b) / 2 for a, b in zip(positions, positions[1:])), route["meters"]]
    intervals = []
    for index, (start, end, reading) in enumerate(zip(edges, edges[1:], readings)):
        level = reading["level"]
        bucket = level if level == 4 or not reading["missing"] else 5
        buckets[bucket] += end - start
        intervals.append({"start": start, "end": end, "bucket": bucket, "checkpoint": index})
    status = "blocked" if buckets[4] else "incomplete" if buckets[5] else "eligible"
    average = sum(n * meters for n, meters in enumerate(buckets[:4])) / route["meters"]
    rank = (round(buckets[3], 6), round(buckets[2], 6), round(average, 12), route["seconds"])
    return {"id": route["id"], "readings": readings, "status": status,
            "riskMiles": [m/MILE for m in buckets], "score": average if status == "eligible" else None,
            "intervals": intervals, "complete": sum(not reading["missing"] for reading in readings)}, rank


def recommendation(results, ranks):
    eligible = sorted(ranks, key=ranks.get)
    if not eligible:
        return [], None
    winner = eligible[0]
    winners = [key for key in eligible if ranks[key] == ranks[winner]]
    if len(winners) > 1 or len(eligible) == 1:
        return winners, None
    comparator = eligible[1]
    criterion = next(i for i, pair in enumerate(zip(ranks[winner], ranks[comparator])) if pair[0] != pair[1])
    by_id = {route["id"]: route for route in results}
    intervals = by_id[comparator]["intervals"]
    evidence = [interval for interval in intervals if interval["bucket"] in (1, 2, 3)
                and (criterion == 2 or interval["bucket"] == 3 - criterion)]
    checkpoint = max(evidence, key=lambda interval: interval["end"] - interval["start"]) if evidence else None
    return winners, {
        "winner": winner, "comparator": comparator, "criterion": RANK_CRITERIA[criterion],
        "values": [ranks[key][criterion] / MILE if criterion < 2 else ranks[key][criterion]
                   for key in (winner, comparator)],
        "driveDelta": ranks[winner][3] - ranks[comparator][3],
        "checkpoint": checkpoint["checkpoint"] if checkpoint else None,
    }
