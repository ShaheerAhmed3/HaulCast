import type { Page } from "@playwright/test"

export async function mockTrip(page: Page) {
  const origin = { name: "Chicago, Illinois", lat: 41.85, lon: -87.65, zone: "America/Chicago" }
  const destination = { name: "Indianapolis, Indiana", lat: 39.77, lon: -86.16, zone: "America/Indiana/Indianapolis" }
  const departure = "2026-12-07T15:00:00Z"
  const routes = ["1", "2", "3"].map((id, index) => {
    const coordinates = [[origin.lon, origin.lat], [-87.24 + index * .26, 40.8], [destination.lon, destination.lat]]
    return { id, coordinates, meters: 160934.4, seconds: 7200 + 600 * index, timing: "detailed",
      checkpoints: [0, 1, 2, 3, 4].map(n => ({
        meters: n * 40233.6,
        point: n % 2 === 0 ? coordinates[n / 2] : coordinates[n === 1 ? 0 : 2].map((v, i) => (v + coordinates[1][i]) / 2),
        localArrival: new Date(Date.parse(departure) + n * 1_800_000).toISOString(),
        zone: n < 2 ? origin.zone : destination.zone,
      })),
    }
  })
  const calls: string[] = []
  const mild = { level: 0, causes: [], missing: [], wind: 10, rain: 0.1 / 25.4, snow: 0, windRule: null }
  const severe = { ...mild, level: 3, causes: ["Snow"], snow: 2.2 }
  const blocked = { ...mild, level: 4, causes: ["Wind"], wind: 48, windRule: "45 to under 55 mph with cargo over 30,000 lb" }
  const cells = Array.from({ length: 84 }, (_, i) => {
    const west = -88 + i % 7 * .32
    const south = 39.6 + Math.floor(i / 7) * .23
    return { bounds: [west, south, west + .32, south + .23],
      frames: Array.from({ length: 49 }, (_, hour) => (hour + i) % 7 === 0 ? severe : mild) }
  })
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname
    calls.push(path)
    if (path === "/api/health/") return route.fulfill({ json: { status: "ok" } })
    if (path === "/api/places/") return route.fulfill({ json: { places: [origin, destination] } })
    if (path === "/api/trips/") return route.fulfill({
      json: { id: "demo", provider: "TomTom", origin, destination, departure, routes, spacing: 25, load: 30001 },
    })
    if (path.endsWith("/corridor/")) return route.fulfill({
      json: { id: "demo", cells, retry: false, firstUnavailableHour: null },
    })
    if (!path.endsWith("/checkpoints/")) return route.fulfill({ status: 404 })
    const evaluations = routes.map(({ id }) => {
      const readings = [mild, id === "3" ? severe : mild, id === "1" ? blocked : severe, mild, mild]
      const edges = [0, 12.5, 37.5, 62.5, 87.5, 100]
      return { id, readings, status: id === "1" ? "blocked" : "eligible", complete: 5, beyondHorizon: 0,
        riskMiles: id === "1" ? [75, 0, 0, 0, 25, 0] : id === "2" ? [75, 0, 0, 25, 0, 0] : [50, 0, 0, 50, 0, 0],
        intervals: readings.map((reading, index) => ({
          start: edges[index] * 1609.344, end: edges[index + 1] * 1609.344,
          bucket: reading.level, checkpoint: index,
        })),
      }
    })
    return route.fulfill({ json: { id: "demo", routes: evaluations, winners: ["2"], retry: false,
      reason: "Fewest Severe miles",
      comparison: { winner: "2", comparator: "3", criterion: "severeMiles", values: [25, 50], driveDelta: -600, checkpoint: 2 },
    } })
  })
  return calls
}
