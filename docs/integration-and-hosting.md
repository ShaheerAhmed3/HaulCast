# Trip integration and hosting

## Driver experience

Show routes, distances and driving times as soon as routing succeeds. Mark checkpoint weather as pending. Fetch checkpoint weather and the corridor layer independently, giving checkpoint evaluation priority when the upstream weather budget is constrained. Publish the recommendation once each returned route has an evaluation outcome. A route can be eligible, blocked or incomplete. This prevents a fast response from winning while a potentially safer route is still loading. A failed corridor layer leaves a completed recommendation usable.

Keep the submitted trip details beside its results. Editing the form displays **Changes not applied** and preserves the previous trip’s map, load, departure and recommendation. Selecting **Plan trip** starts a new submission, clears the old recommendation from the active results and retains the new form values. A failed new submission shows its own recovery action. Reverting edits before submission clears the change label.

If checkpoint weather or the corridor request fails, offer **Retry checkpoint weather** or **Retry weather map** for the affected stage. Show any available data, honor the upstream retry time, and disable duplicate in-flight retries. A successful checkpoint retry recomputes eligibility and ranking for the same trip. If both routing providers fail, preserve the form and offer to retry the trip. If the map tiles fail, keep the text comparison and checkpoint details accessible.

## Trip identity and API

Treat each submitted plan as a snapshot of the chosen places, departure instant, cargo weight and checkpoint spacing. Carry a trip ID and stable route IDs through the comparison panel, checkpoints and map. A request for trip A finishing after the driver has submitted trip B must never replace any part of trip B. Cancel obsolete browser requests when possible and check the trip ID or submission sequence before applying responses.

| Request | Result and purpose |
| --- | --- |
| Search for a place | Return matching city or ZIP, state, coordinates and time zone. Let the driver select the intended location. Clear the selected match when its text changes to prevent submitting stale coordinates. |
| Submit a trip | Validate inputs on the server. Return the canonical trip inputs, trip ID, routing provider, timing basis and distinct route IDs with geometry, distance, duration and checkpoints. Use the existing [fallback rules](provider-feasibility.md#accepted-routing-fallback). |
| Get checkpoint forecasts and recommendation for a trip ID | Return per-checkpoint values, forecast coverage and causes, per-route risk miles and eligibility, and the recommendation with its reason. Preserve good observations and identify gaps. |
| Get corridor forecasts for a trip ID | Return grid geometry and hourly frames for the planned load and departure. This response can succeed or fail independently of the checkpoint forecast. |

Django owns provider calls, input validation, checkpoint timing and risk calculations. React owns form edits, selection and display. Give errors a stable reason and an actionable message. A restricted trip, missing place selection, ambiguous local departure and temporary provider failure need different recovery actions.

## Hosting decisions for implementation

Build the Vite client during deployment and serve the compiled assets and Django API at one HTTPS origin on the free Render web service. Serve assets with WhiteNoise and Django with Gunicorn bound to Render’s port. Configure the public hostname, production Django secret and TomTom key in Render’s server environment. Keep secret-bearing request URLs out of application logs. Configure a lightweight health endpoint that checks application readiness without calling external providers. This keeps a weather outage from triggering a service restart. [Django on Render](https://render.com/docs/deploy-django) · [Render health checks](https://render.com/docs/health-checks)

Start with a bounded, expiring in-memory store of active trip snapshots on a single application process with threaded request handling. That lets both weather endpoints use the exact route response already shown to the driver. Keep active snapshots only for the trip interaction and within provider terms. Cache eviction, process restarts and idle spin-down can expire a trip. Respond explicitly and allow the driver to replan with their form values. If deployment later needs multiple processes or instances, move snapshots and the shared Valhalla rate limiter to a common store first. [Free service lifecycle](https://render.com/docs/free)

Set finite connection and response deadlines for each upstream call. Leave enough of the routing request budget for Valhalla to answer after a TomTom timeout. Honor provider rate-limit backoff and serialize public Valhalla calls within its published limit. Reuse in-flight work for identical requests for the same trip and stage. Limit batch sizes and parallelism for weather calls. Tune actual deadlines using the hosted demo trip and record the measured values.

## Weather requests on shared hosting

Render shares outbound IP addresses across services in a region. Open-Meteo can apply its forecast quota to that shared traffic. For the hosted demo, deploy the [weather Worker](../weather-worker/wrangler.toml) through Cloudflare Workers. Open-Meteo assigns eligible Worker traffic to the Cloudflare user's quota. The Worker accepts only authenticated forecast requests and forwards them to the fixed Open-Meteo endpoint. Django still handles batching, risk and recommendations. [Open-Meteo terms](https://open-meteo.com/en/terms)

Store the same random `WEATHER_WORKER_TOKEN` as a secret in Cloudflare and an environment variable in Render. Set `WEATHER_WORKER_URL` on Render to the Worker HTTPS URL ending in `/v1/forecast`. Local installs use the direct Open-Meteo endpoint when `WEATHER_WORKER_URL` is unset. Verify a hosted trip returns complete checkpoint weather and corridor frames before recording.

## Verification on the hosted build

| Exercise | Expected observation |
| --- | --- |
| Open the public URL from a fresh browser after idle spin-down. Plan the example trip. | The app becomes usable after startup. Routes appear before a delayed weather result. Checkpoints, recommendation and all available forecast frames carry the same trip ID. Record cold-start and warm-trip timings separately. |
| Delay checkpoint weather, then fail only the corridor request. | No early winner. Once checkpoint evaluation finishes, the recommendation is usable. Retrying the corridor requests only its missing data and preserves the selected route and hour. |
| Fail a checkpoint weather batch, then retry it. | Affected coverage is identified. Fully evaluated routes retain their results. The retry uses the same paths and can update the recommendation as missing readings arrive. Verify zero extra routing calls. |
| Edit the cargo load from 30,000 to 30,001 lb while viewing a trip with 48 mph wind. | The old plan remains labeled with 30,000 lb until submission. In a controlled weather case, the newly submitted load changes that checkpoint from Severe to No Travel. A late response for the old plan cannot overwrite it. |
| Simulate primary routing failure, fewer than three valid routes, and both providers failing. | Fallback uses one provider for the whole result on eligible failures. A valid partial response preserves its actual route count. If both fail, retry uses the entered values. |
| Expire an active trip between routing and a weather retry. | Explain that the route session expired and offer to replan. Preserve the form. Never attach data from a fresh route calculation to an expired route ID. |
