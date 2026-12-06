# Provider feasibility

Checked on 6 December 2026. Chicago, IL to Indianapolis, IN is the assessment demo corridor. Routing, geocoding, forecast and basemap endpoints were checked live. Hosting was evaluated from Render’s documentation.

## Routing and location search

Open-Meteo city search returned Chicago, IL (41.85003, −87.65005) and Indianapolis, IN (39.76838, −86.15804). The Indianapolis query also returned locations in Oklahoma and Iowa. Show city and state, let the driver select a match, and retain coordinates and the returned time zone. Label search as city or ZIP. Apply the contiguous-U.S. scope in addition to the country filter. [Geocoding documentation](https://open-meteo.com/en/docs/geocoding-api)

One Valhalla route request with these coordinates, truck costing, two requested alternatives and mile units yielded the following driving estimates. The response contains road geometry and timed maneuvers with start and end geometry indices.

| Option | Distance | Estimated driving time |
| --- | ---: | ---: |
| First | 183.7 mi | 3 h 03 min |
| Second | 203.5 mi | 3 h 43 min |
| Third | 209.3 mi | 3 h 45 min |

A separate controlled comparison used city-center coordinates (41.8781, −87.6298 to 39.7684, −86.1581). The undated truck request returned three distinct geometries. Adding a departure of 7 December at 08:00 Chicago time returned one. Proposed timing approach for module 3: request truck alternatives together, then add their cumulative driving durations to the selected departure instant to match weather. This approach uses baseline travel times and omits departure-specific traffic and timed restrictions. Display the actual distinct routes supplied and explain reduced availability when fewer than three come back.

Use user-initiated routing, reuse results and limit the application to at most one routing request per second. Identify the app and retain OpenStreetMap attribution. Valhalla asks published end-user apps to identify themselves with an X-Client-Id and notify maintainers via GitHub Discussions. Include this in the release checklist. On a routing outage, show a retry state. [Valhalla demo service](https://github.com/valhalla/valhalla#demo-server) · [FOSSGIS routing policy](https://routing.openstreetmap.de/about.html)

## TomTom live acceptance check

On 6 December 2026, TomTom returned three distinct truck routes between the geocoded Chicago and Indianapolis endpoints above for departure on 7 December 2026 at 08:00 CST. The v1 Calculate Route request used truck mode, commercial vehicle, traffic enabled, two requested alternatives and extended travel-time progress. Each progress entry pairs a geometry point index with cumulative driving seconds. Indices and elapsed times were nondecreasing on each route, and each final timing value equaled its route summary. This makes local interpolation along each returned road possible under decision A06.

| Response order | Distance | Drive time | Indianapolis arrival (EST) | Timing points |
| --- | ---: | ---: | --- | ---: |
| 1 | 291,527 m | 2 h 52 min 19 s | 11:52:19 | 47 |
| 2 | 418,320 m | 3 h 57 min 53 s | 12:57:53 | 56 |
| 3 | 304,594 m | 3 h 58 min 57 s | 12:58:57 | 151 |

The check establishes feasibility for this trip and departure. Weather-based ranking and fallback failure cases are separate integration checks.

## Free routing alternatives reviewed on 6 December 2026

Decision A02 selected FOSSGIS-hosted Valhalla for the verified low-volume demo. For a published monthly allowance and departure-aware truck routing, TomTom Freemium is the preferred candidate to test. The comparison covers the routing service only. HaulCast obtains forecasts separately.

| Hosted service | Published free limits | Implication for HaulCast |
| --- | --- | --- |
| FOSSGIS Valhalla | 1 request/s per user and 100 requests/s across the public service. The cited policy specifies light use and gives no numeric daily or monthly allowance. | One request supplied three truck alternatives on the demo corridor. Apply the throttle across requests from the shared Django backend. [API specification](https://github.com/valhalla/valhalla/blob/master/docs/docs/api/openapi.yaml) · [Fair-use policy](https://routing.openstreetmap.de/about.html) |
| TomTom Freemium | 20,000 Routing API requests/month, default 5 routing requests/s. Freemium blocks further requests to an exhausted API until renewal and requires no card. | Request a truck route with a departure time and two alternatives. Validate the count, geometry and timing on the demo corridor before adopting it. [Pricing](https://docs.tomtom.com/pricing) · [Rate limits](https://docs.tomtom.com/platform/documentation/api-best-practices/qps-limits) · [Account limits](https://docs.tomtom.com/platform/documentation/my-tomtom/plans-balance-and-top-ups) · [Route parameters](https://docs.tomtom.com/routing-api/documentation/tomtom-maps/v1/calculate-route) |
| Stadia Maps Free | 200,000 credits/month. Standard routing costs 20 credits/request, yielding 10,000 requests/month when all credits go to routing. Registered keys have no fixed requests/s limit. | Managed Valhalla for development, evaluation and non-commercial use. Truck standard routing allows 50 locations and 5,000 km total straight-line distance. [Pricing](https://stadiamaps.com/products/routing-navigation/) · [Service limits](https://docs.stadiamaps.com/limits/) · [Rate policy](https://stadiamaps.com/faqs/) |
| openrouteservice Standard | 2,000 directions requests/day and 40/min. Alternative-route queries have a 100 km distance limit. | The distance limit rules out alternative-route requests for Chicago to Indianapolis. [Standard plan](https://staging.openrouteservice.org/plans/) · [Hosted limits](https://giscience.github.io/openrouteservice/hosted-api-restrictions) |

## Accepted routing fallback

Decision A05 selects TomTom as the primary provider. Request two truck alternatives with the selected departure time. The live acceptance check below verified route geometry and cumulative timing with a server-side key. On a timeout, upstream service error or rate/quota failure, use the verified Valhalla baseline flow for the whole trip. Label the result with its provider and timing basis so the driver understands what the ETAs include. Preserve a valid routing restriction or no-route result because it may reflect an actual road constraint. For a successful response with fewer than three distinct paths, show the available routes and their count. If the fallback service also fails, show a retry state.

Verify independently with a full primary response, a partial success, a restricted or unavailable route, a simulated primary timeout or quota response, and both providers unavailable. Check the number of upstream requests, the displayed route count, the timing label and which path supplies every checkpoint.

For either provider, checkpoints, cumulative times, forecasts and risk summaries must refer to the same returned path. Valhalla documents that alternate routes are unsupported on time-dependent requests. TomTom also documents an optional reconstruction mode for third-party paths. This could support trying an additional corridor later, but the reconstructed path can shift and requires new checkpoint calculations. [Valhalla route options](https://valhalla.github.io/valhalla/api/route/api-reference/) · [TomTom reconstruction](https://docs.tomtom.com/routing-api/documentation/tomtom-maps/v1/calculate-route)

Test each provider against the app’s acceptance criteria. TomTom’s API terms §11.6.10 require written approval for competitive comparison or benchmarking. Keep provider attribution and review the applicable display and storage terms for the chosen integration. [TomTom API terms](https://docs.tomtom.com/legal/terms-and-conditions)

## Weather and corridor


An Open-Meteo batch returned 72 hourly UTC readings per location. The sample requested 10 m wind in mph, rain and convective showers in millimeters, and snowfall in centimeters. Precipitation values represent the preceding hour. Module 4 should cover time alignment and conversion to the brief’s inches per hour. For a trip outside forecast coverage, report the unavailable period. A missing value must stay distinguishable from zero. [Forecast variable definitions](https://open-meteo.com/en/docs)

The [two forecast frames](corridor-probe.svg) plot eleven illustrative corridor locations against the three city-center truck route geometries. Each frame uses the same wind legend. This is evidence for time-varying coverage. The interactive heatmap, corridor width and slider performance are module 6 work.

For the geocoded demo at 25-mile spacing, including both endpoints yields 9 + 10 + 10 checkpoint positions before deduplication. Budget one routing request, location searches as needed, and batched forecasts for unique checkpoint and corridor locations. Reuse the hourly series as the slider moves. Count queried locations when estimating quota and bound the batch size for longer trips. The free forecast service is for non-commercial use and lists daily, hourly and minute limits. Keep attribution visible and review eligibility again if the app becomes a commercial service. [Terms and limits](https://open-meteo.com/en/terms) · [Usage accounting](https://open-meteo.com/en/pricing)

## Map and hosting

OpenFreeMap returned its Liberty style, tile metadata and a nonempty vector tile. Use MapLibre GL JS with the published style URL and retain OpenFreeMap, OpenMapTiles and OpenStreetMap attribution. If tiles fail, keep the route summaries accessible. [OpenFreeMap](https://openfreemap.org/)

Build the Vite assets at deploy time and serve them with the Django app on one Render web service. Use a same-origin JSON API. The current trip workflow can run without persistent storage. Test a cold start at the first deployment. Render documents a spin-down after 15 idle minutes and roughly a minute to resume. [Free service limits](https://render.com/docs/free) · [Django deployment](https://render.com/docs/deploy-django)
