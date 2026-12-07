# HaulCast delivery roadmap

For improvements to the shipped assessment, see the [prioritized review of the live app, risk rules and reviewer walkthrough](assessment-improvements.md).

The driver needs to choose between routes for a specific departure and load, see the reason for the recommendation, and explore how weather across the trip area changes over 48 hours. Spotter assigns 40% to routing, weather, risk and recommendation logic, 40% to interface and map performance, 15% to code quality and 5% to documentation and the walkthrough. The email caps the entire assessment at four days and 16 work hours, including planning and delivery. [Assessment brief](inital-requirements.pdf)

## How to plan each module

Start with one driver question and a worked example. Agree on the observable behavior, including what the driver sees when data is incomplete. Then choose the simplest implementation that satisfies the example. Record consequential choices in the [decision log](decisions.md), including which choices came from Spotter and which we made. Turn the example into a test or demo check and use the same terms in the API, map and walkthrough.

## Modules in planning order

| Module | Product decisions | Architecture decisions | Evidence of completion |
| --- | --- | --- | --- |
| 1. Trip and results | Walk through entering two places, a departure time and a load. Decide units, time zone, supported trips, checkpoint spacing control and how to compare results. Sketch the map, route summaries and timeline together. | Agree on a small example trip shared by the UI and backend. Identify which fields need a provider feasibility check. | One annotated screen sketch and one example that explains why a slower route can win. |
| 2. Providers and stack | Define acceptable location matches, route diversity, forecast coverage and what to show when fewer than three routes exist. | Probe geocoding, truck routing, hourly weather, map tiles and hosting. Verify actual responses, timestamps, units, attribution, permitted use, key restrictions, quotas and estimated calls per trip. Choose the frontend and backend tools here. | One real trip returns three distinct routes. Inspect geometry, timing and hourly wind, liquid rain and snowfall. Show a corridor sample at two forecast hours on a map. Record provider limits and a fallback for each failed check. |
| 3. Routes, checkpoints and ETAs | Decide who chooses 10/25/50 miles, how endpoints count, and which time zone the driver sees when a trip crosses zones. | Measure distance along each route, place checkpoints and derive elapsed time from the routing data. Use explicit units and time zones in the API contract. | A 62-mile example at 25-mile spacing accounts for its final 12 miles. Check that arrival times increase and the final ETA agrees with the route duration. |
| 4. Forecast and checkpoint risk | Settle how to combine wind, rain and snow, interpret overlapping threshold endpoints, apply load overrides and display missing forecasts. | Match each ETA to the correct forecast interval. Normalize wind speed and hourly precipitation units before classifying. Implement rules as deterministic functions with boundary tests. | A table covers exact and neighboring thresholds. At 48 mph, test 30,000 lb and 30,001 lb. Check a missing value and an ETA between hourly timestamps. |
| 5. Route recommendation | Decide eligibility when a route contains No Travel, all routes are blocked, or coverage is partial. Agree on how to explain a win or tie. | Assign checkpoint risk to stretches of road, account for partial segments and define average risk. Apply Spotter’s ordered criteria of Severe miles, High miles, average risk and travel time. | Rank three routes by hand and compare with the code. Include a faster route losing on Severe miles, a time tie-break and an all-blocked trip. Risk-distance totals reconcile with route length. |
| 6. Map and forecast timeline | Decide what the heatmap measures, its legend, what hour zero means, and what moving the slider changes. A checkpoint answers “what happens when I arrive?” A forecast frame answers “what happens across this area at one time?” | Choose corridor width and sampling or overlay source, handle overlapping routes, and bound data transfer. Define the route selection, checkpoint inspection and slider interactions on desktop and mobile. | Scrub hours 0, 24 and 48 on a representative trip. Check timestamps, units, legend, route visibility, keyboard input and mobile interaction. Capture slider responsiveness and request count. More nearby samples alone should never imply worse weather. |
| 7. Integration and hosting | Define loading, ambiguous location, retry, incomplete results and provider outage states. | Decide the Django/React response shape, provider timeouts, request reuse and how deployment supplies keys. Deploy a minimal trip flow early and test the public URL. | From a fresh browser, submit a trip, compare routes, inspect a checkpoint and scrub the forecast. Exercise one upstream failure and a second trip with changed inputs. |
| 8. Release and handoff | Pick a short demo trip and the rationale a reviewer should be able to follow. | Verify setup from the README, automated checks, public deployment, attribution and reviewer access to all three links. | GitHub repo, hosted application and 5–10 minute Loom are ready for the questionnaire. The walkthrough traces one recommendation through the map, its inputs and one rule test. |

## Build sequence and time budget

Planning is complete for all eight modules. Start implementation with the hosted trip flow below. Use the [decision log](decisions.md) for agreed behavior and the module notes for acceptance examples.

1. [Driver workflow and results sketch](driver-workflow.md)
2. [Provider choices and live probes](provider-feasibility.md)
3. [Checkpoints and arrival times](checkpoints-and-etas.md)
4. [Checkpoint weather risk](checkpoint-weather-risk.md)
5. [Route recommendation](route-recommendation.md)
6. [Map and forecast timeline](map-and-forecast.md)
7. [Integration and hosting](integration-and-hosting.md)
8. [Release checklist and Loom outline](release-and-walkthrough.md)

These are cumulative work-hour targets from the start of the assessment. Deduct time already spent. Combine planning and checks with the module they support.

| Work hours | Milestone |
| --- | --- |
| 0–2 | Settle the driver example, sketch the screen, probe providers and choose the stack. If a provider fails a must-have check, switch while the integration is still small. |
| 2–4 | Deploy a thin end-to-end trip. A React form calls Django, a real route appears on the map, and one checkpoint shows weather at its ETA. |
| 4–8 | Complete all alternatives and checkpoint spacings, weather rules, route summaries and ranking. Verify with worked examples. |
| 8–12 | Complete the corridor heatmap, timeline, route comparison and responsive interactions. Reuse the early map prototype. |
| 12–14 | Test representative and failure cases on the hosted app. Fix the issues that affect correctness or the driver’s ability to compare routes. |
| 14–16 | Reserve time for deployment fixes, final README, recording and checking the three submission links. |

## Tools to evaluate

- **Frontend.** Use React, TypeScript, Vite, Tailwind CSS for layout, and shadcn/ui for selected controls. This keeps design time focused on the map and route comparison. [shadcn/ui Vite guide](https://ui.shadcn.com/docs/installation/vite)
- **Backend.** Django is required. Start with a small JSON API and Python functions for risk and ranking. Choose persistence only if an accepted user story needs it. Use Django’s test runner for the rules and a small browser test for the primary trip.
- **Map and data.** Use TomTom for departure-aware truck routing with Valhalla as a whole-trip fallback. Use Open-Meteo for city or ZIP search and forecasts, and MapLibre with OpenFreeMap for the map. Deploy on a single free Render service. Cargo weight belongs to Spotter’s weather rules. A routing provider’s gross vehicle weight field has a different meaning. [Provider decisions and checks](provider-feasibility.md)
- **Delivery.** Use the available frontend UI engineering skill when building the interface and the web design guidelines skill when reviewing it. Browser tools can check the actual map. GitHub integration is optional for pull requests and CI. Routing and hosting credentials are separate from Codex plugins and depend on the selected services.
