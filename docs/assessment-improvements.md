# HaulCast assessment improvement plan

Proposed after reviewing revision `da509a4` on December 7, 2026. Spotter assigns 40% to route and weather logic, 40% to UI and map performance, 15% to code quality, and 5% to documentation and walkthrough. The goal for the next iteration is for a driver to choose a route, explain the trade-off, and locate the forecast that decided it. Reserve time for the required 5–10 minute recording within the original assessment budget. [Brief](initial-requirements.md) · [Decision log](decisions.md)

## Findings behind the priorities

| Evidence | Consequence |
| --- | --- |
| On the hosted Chicago–Indianapolis example at 09:18 CST, 35,000 lb, 25-mile spacing, TomTom returned three routes. All three showed Incomplete and “0.0 Severe mi · 0.0 High mi.” Checkpoint retry returned to the same state. Corridor weather also reported a failure. | A reviewer can encounter a functioning map and three routes yet have no weather decision to evaluate. Zero measured hazardous miles reads very differently when the forecast is missing. The upstream failure cause is unconfirmed. |
| A local test of the production forecast function with 0.1 mm rain and 25.3 mm showers, calm wind and zero snow returned No Travel. Their sum is exactly 25.4 mm, or 1.00 inch. Binary arithmetic produced 1.0000000000000002. All four existing Django tests passed independently. | A valid route can be excluded at a boundary Spotter explicitly defines. A test that calls the classifier with an already-converted number misses it. |
| In a local 33-location weather probe with controlled provider failures, the first attempt retained 32 locations. When the final location recovered and the first batch failed, retry retained only one. Both attempts requested batches of 32 and one. | Retrying can remove previously available evidence and consume extra provider quota. |
| The initial map selection is the provider’s first route. The recommendation exposes a criterion label. Selecting a checkpoint in the list supplies no selected-checkpoint ID to the map. Mobile CSS stacks comparison and details above the map. | A reviewer has to piece together which route won, what it costs, and where the hazard occurs. On a phone that can require scrolling between views. |

## Proposed build order

### Baseline and fix map dragging

The driver reports lag when dragging the map. Capture the baseline before changing the UI. Smooth panning is a release requirement alongside weather correctness. The existing slider check exercises a different interaction.

1. In a production build, drag the same path across the Chicago–Indianapolis corridor at the same zoom for five seconds. Repeat three times on desktop with mouse or trackpad, and on a touch device where available. Record browser, device, viewport, pixel ratio and input method. Test the bare basemap, then the three routes and checkpoints, then the full corridor heatmap. Repeat a drag while forecasts arrive and another after tiles and weather have loaded.
2. Use the browser performance trace to compare presented frame intervals and long pauses during movement. Check whether layer hover handling, source updates as forecasts arrive, or basemap drawing accounts for the delay. Check whether the map follows the pointer or finger promptly even when frame timing looks good. New basemap tiles can load as the camera moves. Ordinary panning should trigger zero routing or weather requests and preserve the route, checkpoint and forecast hour.
3. Apply the smallest fix supported by the trace. For example, skip hover hit testing during an active drag if it is costly, or avoid resending unchanged route geometry when checkpoint weather arrives if that causes a stall. Verify that the heatmap stays visible and checkpoint selection works immediately after release.
4. Repeat the same gesture and record before/after results on the affected setup where available. For the warmed example on a reference 60 Hz display, target a median frame interval near 17 ms, a 95th percentile at or below 33 ms and no pause over 100 ms during the five-second drag. These are project targets. Report tile-loading runs and any emulated touch runs separately. Confirm the fix on the hosted production build.

### 1. Restore the live weather path and prove the rules

**Product.** Report how many checkpoints have all required weather fields out of the total. If every reading is missing, show “Forecast unavailable” and suppress numerical exposure totals. With partial data, identify missing fields and show known risks as lower bounds. Offer retry for a failed request or an earlier departure for an arrival beyond forecast coverage. A confirmed No Travel checkpoint still blocks a route even if other fields are missing. A corridor outage leaves the checkpoint-based recommendation usable.

**Architecture.** Capture sanitized upstream status or failure category, elapsed time, batch size and requested forecast window on the hosted service. Diagnose the example trip before selecting a provider fix. Distinguish a transient error from a missing variable or an arrival beyond the forecast horizon. Honor backoff where supplied. Retain successful batches for the lifetime of that trip snapshot and retry outstanding batches within the same forecast window. Keep the existing conservative eligibility rules.

Compare risk thresholds using exact decimal measurements at the provider conversion boundary, including addition of rain and showers. Preserve genuine readings just above a cutoff. When display rounding would make two different bands look contradictory, show enough precision or label the threshold relation.

**Done when** a fresh hosted example loads checkpoint forecasts and corridor hours 0, 24 and 48. Controlled tests show 25.4 mm is Severe, a value genuinely above it is No Travel, and the 32-plus-one retry recovers all 33 points without another routing call. A deliberately unavailable forecast still produces an honest, usable state.

### 2. Explain the winning route and take the driver to the evidence

**Product.** Add one comparison sentence above the route list. For the existing worked example, “Route B adds 20 minutes versus Route A and avoids 12 estimated Severe miles.” B beats C on High miles, so identify C explicitly when explaining that tie-break. If all routes are Low, give the time saved. If none qualify, distinguish confirmed blocking weather from missing coverage. If a single route qualifies, say why the others were excluded. [Worked example](driver-workflow.md)

Offer a **Show checkpoint** action on the relevant route, including a competing route when its hazard explains the choice. Select the checkpoint in both map and list, highlight its marker, and show route mile, local arrival time, measurements and the load rule that applies. For a complete tie, label joint winners. A driver who selects another route while weather is loading keeps their selection.

**Architecture.** Among eligible routes, minimize Severe miles, then High miles, then distance-weighted average risk, then driving duration. For the average, weight Low, Moderate, High and Severe as 0, 1, 2 and 3 by their assigned road miles. Compare the underlying scores before display rounding. Return winner and comparator IDs, the decisive criterion and values, and a relevant checkpoint reference when one exists. Compute exposure once in Django. Let React format the result and keep stable route IDs across the map and comparison. An individual checkpoint can illustrate a route-wide difference. Attribute total exposure to all contributing intervals. [Ranking and midpoint rules](route-recommendation.md)

**Done when** someone can answer “Which route?”, “What is the time or exposure difference?”, and “Where can I inspect the evidence?” from the results screen. Verify a slower winner, a completely mild trip, joint winners, only one eligible route and zero eligible routes.

### 3. Make the map and timeline work together on a phone

**Product.** Keep the recommendation and selected route visible while opening checkpoint details. Provide a compact map/details control on narrow screens. Label the corridor with the selected forecast hour and the checkpoint with its local arrival time. Give incomplete checkpoints a shape or outline as well as text. Make a checkpoint reachable from the keyboard and preserve focus when moving between map and list.

**Architecture.** Give the map and detail panel the same selected route and checkpoint ID. When evaluation first arrives, highlight the unique winner if the driver has made no selection. Preserve explicit selections, including on retry. On a tie, retain the current route and label all winners. If building the optional risk strip, extend the existing Django exposure calculation to return each checkpoint’s midpoint interval. The current API returns aggregate miles. Use the same intervals for the strip and totals, and label the strip as estimated exposure.

**Done when** a driver can select the hazardous checkpoint at phone width, scrub to +48 h, and return to its unchanged ETA and recommendation. Exercise overlapping routes, a long checkpoint list, missing map tiles and keyboard-only navigation. Measure time to routes, recommendation and usable corridor separately. Scrub all 49 loaded frames on the example and a long synthetic corridor, record interaction-to-paint latency and verify the last hour painted matches the slider and scrubbing makes zero provider requests. Use the measurements to decide whether to optimize polygon updates or payload size.

### 4. Give the reviewer reproducible evidence

Use one labeled synthetic fixture through the production calculations for backend regressions, a browser check and the Loom. Give three 100-mile routes checkpoints every 25 miles, fully covered forecasts, and drive times of 120, 130 and 140 minutes for A, B and C. A encounters 48 mph wind at mile 50. B encounters 2.2 in/hr snow at mile 50. C encounters the same snow at miles 25 and 50. Keep all other conditions Low. At 30,000 lb, A and B each have 25 Severe miles, zero High miles and an average of 0.75. A wins on time. At 30,001 lb, the wind blocks A, and B beats C on Severe miles, 25 versus 50. Use the separate live example to demonstrate actual routing and forecast availability.

Put the hosted link, 5–10 minute Loom link once recorded, and one reproducible example at the top of the README. Verify the private repository is accessible to the intended reviewer. Record the hosted revision, actual route count and performance observations. [Release checklist](release-and-walkthrough.md)

## Visual design and automated checks

**Required component source.** Use pre-built components from the official shadcn/ui registry for standard controls. The current `frontend/src/ui.tsx` contains local Button and Input wrappers. During implementation, initialize shadcn/ui in the existing `frontend/` Vite project, align its import alias in TypeScript and Vite, and use the CLI to add the controls used below. Commit `components.json`, the generated component sources, and the updated npm lockfile. Theme the components with Tailwind and shared color tokens. MapLibre owns the geographic layers. [Existing Vite project setup](https://ui.shadcn.com/docs/installation/vite) · [Component catalog](https://ui.shadcn.com/docs/components)

| Surface | Registry components and acceptance check |
| --- | --- |
| Trip inputs and actions | Button, Input, Label, Combobox and Select. City search supports keyboard selection and preserves the chosen coordinates and zone. Use a datetime-local Input for origin-local departure and a numeric Input for pounds. Validate required fields, spacing and changes awaiting submission. |
| Comparison, coverage and retry | Compose Card, Badge, Alert and Button. Keep selection, recommendation, missing coverage and retry readable as text. Give route selection and “Show checkpoint” separate focusable controls. |
| Corridor timeline | Slider with one thumb, minimum 0, maximum 48 and step 1. Label the thumb with its accessible name and selected forecast time. Arrow keys and touch update the same frame. |
| Mobile checkpoint details | Open a Sheet from the selected checkpoint. Give it a title and a close action, restore focus to its trigger when dismissed and preserve route, checkpoint, hour and camera position. |

**Proposed visual direction.** Use an off-white surface, dark ink for text and blue for route selection. Reserve the existing sage, amber, orange, red and plum sequence for Low through No Travel. Give unavailable coverage a slate hatch and text label. Partial data should retain its known lower bound and an incomplete cue. Give Recommended and No Travel distinct labels and shapes on route cards. Define risk colors once for the legend, checkpoint markers, map cells and risk strip. Compare them on the actual translucent basemap and at phone width before settling the shades.

**Proposed interaction.** Start with the linked checkpoint and map highlight. If time permits, make the distance-scaled exposure strip interactive and keyboard accessible. Selecting a segment should reveal its representative checkpoint, local ETA and risk cause. Give the selected point a visible ring and preserve the forecast hour. This makes the trade-off inspectable in one action.

**Proposed continuous integration.** Add a GitHub Actions workflow for pull requests and pushes to main, starting with Django tests and the TypeScript production build. First write the failing regression for 25.4 mm through the provider conversion path. Add tests for the load boundary changing eligibility, missing weather and a retry that retains completed batches. Use fixed inputs and mock external providers. Add one browser test for the recommendation-to-checkpoint interaction and slider independence once that interaction ships. Keep a fresh hosted trip as a separate release check for real provider availability.

**Walkthrough.** Spend about 30 seconds on one regression. Show the two input values, the expected driver-visible outcome and the assertion that protects it. Let the map interaction itself demonstrate the palette and navigation. Keep the full suite and its results available in GitHub.

## Edge cases worth demonstrating or testing

| Case | Expected result |
| --- | --- |
| 40 mph at 40,000 and 40,001 lb. 48 mph at 30,000 and 30,001 lb. 55 mph on a light load. | High then Severe, Severe then No Travel, and No Travel respectively. Test through forecast normalization as well as the classifier. |
| Exactly 1.00 in/hr rain or 3.00 in/hr snow, a value just above, and a value just below that rounds to the same display. | Only the readings strictly above those upper thresholds enter No Travel. The driver can reconcile the displayed measurement and class. |
| 62 miles at 25-mile spacing, an exact multiple, and a trip shorter than one interval. | Both endpoints occur once. Exposure sums to the route length. A hazardous destination alone can disqualify the trip. |
| Same road segment reached at different times on two routes. ETA at 10:00 versus 10:01, midnight UTC, a time-zone crossing or a daylight-saving transition. | Compare each route at its own arrival instant. A local calendar change preserves elapsed time. Resolve or reject ambiguous departure explicitly. Rain uses the preceding-hour sum for the applicable interval. [Forecast definitions](https://open-meteo.com/en/docs) |
| All blocked, all incomplete, a mix, a single eligible route, and a tie only broken by average risk. | Distinct explanations, correct eligibility and a traceable winner where one exists. Unknown exposure never improves the rank. |
| TomTom returns fewer than three distinct routes, exact duplicate geometry, a valid no-route response, or a transient primary failure. | Request a primary route plus two alternatives. On success display the actual distinct count. Preserve valid no-route results. On eligible transient failure, use Valhalla for the whole trip and label the baseline timing. Demonstrate three actual routes on a verified corridor. |
| Two drivers plan concurrently, the first driver replans before a response arrives, or a trip expires during retry. | A corridor fetch for one trip should not monopolize all checkpoint work. Old results cannot replace the new trip. An expired plan offers a replan with its inputs. Measure contention from the current process-wide weather lock before expanding concurrency. |

## Scope and stopping point

At release, submit the editable example at 10, 25 and 50 miles. Verify origin and destination appear once, checkpoint times increase along each route, and the destination ETA agrees with the route duration. Where only total time is available, label intermediate ETAs approximate. Verify the heatmap covers all returned corridors and uses the submitted load, from departure through 48 elapsed hours inclusive. Editing inputs keeps the original results labeled until the driver replans. Confirm the hosted app, repository and 5–10 minute Loom open with reviewer access. [Checkpoint timing](checkpoints-and-etas.md) · [Weather rules and boundary table](checkpoint-weather-risk.md) · [Release checks](release-and-walkthrough.md)

Start with a 30-minute investigation of the hosted weather failure. Its implementation cost depends on the cause. The precipitation correction and focused tests are small. The recommendation and checkpoint interaction is a medium change across Django, React and MapLibre. Verify the fixture alongside those changes. Reserve the final 60–90 minutes of remaining assessment time for fresh-browser checks, recording and link access. These are planning allowances.

If time is tight, prioritize the map drag fix, the weather correction, a trustworthy availability state, a numerical recommendation with a checkpoint link, and the verified handoff. Add mobile navigation and further measured map refinements next. The distance-scaled risk strip is the first optional visual enhancement because it answers *where along the route* and can reuse the tested exposure calculation. A departure-time optimizer would need new departure-aware routing and weather evaluation for each candidate and evidence about upstream cost. Reserve it for a later iteration.

Use this list as proposed work. Record accepted changes, their reasoning and verification in the decision log as each is agreed. Keep the production app on its current release during planning.
