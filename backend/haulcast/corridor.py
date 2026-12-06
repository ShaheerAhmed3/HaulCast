import math

from .planning import MILE, distance

CORRIDOR_MILES = 15
MAX_CELLS = 144


def corridor_cells(routes):
    samples = set()
    for route in routes:
        points = route["coordinates"]
        samples.update((tuple(points[0]), tuple(points[-1])))
        previous = points[0]
        for point in points[1:]:
            meters = distance(previous, point)
            if meters >= 4 * MILE:
                steps = math.ceil(meters / (4 * MILE))
                for step in range(1, steps + 1):
                    samples.add(tuple(a + (b-a)*step/steps for a, b in zip(previous, point)))
                previous = point

    width = 10
    while True:
        latitude_step = width / 69
        center_latitude = sum(point[1] for point in samples) / len(samples)
        longitude_step = latitude_step / math.cos(math.radians(center_latitude))
        cells = {}
        for lon, lat in sorted(samples):
            x, y = math.floor(lon / longitude_step), math.floor(lat / latitude_step)
            radius = math.ceil(CORRIDOR_MILES / width) + 1
            for col in range(x-radius, x+radius+1):
                for row in range(y-radius, y+radius+1):
                    key = (col, row)
                    if key in cells:
                        continue
                    west, south = col * longitude_step, row * latitude_step
                    east, north = west + longitude_step, south + latitude_step
                    center = (west + longitude_step/2, south + latitude_step/2)
                    nearest = (min(east, max(west, lon)), min(north, max(south, lat)))
                    if distance((lon, lat), nearest) <= CORRIDOR_MILES*MILE:
                        cells[key] = {"point": center, "bounds": [west, south, east, north]}
        if len(cells) <= MAX_CELLS:
            return list(cells.values())
        width *= 1.5
