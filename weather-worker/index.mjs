const encoder = new TextEncoder()
const forecastEndpoint = "https://api.open-meteo.com/v1/forecast"

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (request.method !== "GET" || url.pathname !== "/v1/forecast") {
      return new Response(null, { status: 404 })
    }

    const provided = encoder.encode(request.headers.get("Authorization") ?? "")
    const expected = encoder.encode(`Bearer ${env.WEATHER_WORKER_TOKEN}`)
    if (!env.WEATHER_WORKER_TOKEN || provided.length !== expected.length ||
        !crypto.subtle.timingSafeEqual(provided, expected)) {
      return new Response(null, { status: 401 })
    }

    const upstream = new URL(forecastEndpoint)
    for (const key of ["latitude", "longitude", "start_date", "end_date"]) {
      const value = url.searchParams.get(key)
      if (!value) return new Response(null, { status: 400 })
      upstream.searchParams.set(key, value)
    }
    upstream.searchParams.set("hourly", "wind_speed_10m,rain,showers,snowfall")
    upstream.searchParams.set("wind_speed_unit", "mph")
    upstream.searchParams.set("timezone", "GMT")
    const response = await fetch(upstream, { redirect: "manual" })
    if (response.status >= 300 && response.status < 400) {
      return new Response(null, { status: 502 })
    }
    return response
  },
}
