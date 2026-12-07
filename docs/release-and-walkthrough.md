# Release and walkthrough

Use this checklist against the commit deployed to the reviewer URL. The provider probes established feasibility. The release checks below require a working application. [Assessment brief](initial-requirements.md)

## Evidence to collect before recording

| Score | Check | Evidence to keep |
| --- | --- | --- |
| 40% routing, weather and recommendation | From a fresh browser, plan Chicago, IL to Indianapolis, IN with a departure inside forecast coverage. Inspect the returned paths, a checkpoint’s local ETA and forecast, and the first ranking criterion that decides the result. Check 10, 25 and 50 mi spacing and the final partial stretch. | Deployed commit, trip inputs, time of check, provider, actual number of alternatives and one traceable recommendation. If fewer than three return, verify the reduced-count state and record a live three-route example on a verified corridor before claiming full coverage. |
| 40% UI, map and heatmap | Select a route from both the map and the list. Inspect a checkpoint, then scrub the timeline from departure to +24 and +48 h. Repeat on a narrow screen and operate the slider by keyboard. | Check the legend, selected time and local ETA. Record the viewport and observed slider latency. In the network panel, verify zero new routing or forecast calls while scrubbing loaded frames. |
| 15% code quality | From a clean checkout, follow the README, run the documented tests and produce the production build. Exercise a wind/load boundary, competing recommendations, all-blocked routes, missing forecasts and a simulated primary-provider timeout. | Exact commands, pass/fail results and the commit tested. Confirm that timing, geometry and forecast come from the same trip after a retry or a second submission. |
| 5% documentation and walkthrough | Follow the README as a first-time reviewer. Give the hosted URL, an example trip, local setup, required environment variable names, test commands, assumptions, provider attribution and known limitations. | Fresh-browser access to the repository, hosted app and completed 5–10 minute Loom. Keep provider keys in server configuration and verify the recording and repository expose only their variable names. |

Run the [hosted integration checks](integration-and-hosting.md#verification-on-the-hosted-build), including cold start, partial forecasts and recovery. Use controlled inputs for failure cases and label them accordingly. Record observations from the shipped build. Update the README links and deploy record if the release commit changes.

## Local verification before deployment

The December 7 release check used a clean export with Node 22.16.0, Python 3.12.11 and production-mode Gunicorn. The build and Blueprint schema check passed. The suite passed 22 backend tests and eight browser tests, including invalid or partial routes, forecast recovery, local time and cargo entry, and narrow-screen interactions. Automated accessibility checks passed in both themes at desktop and phone widths for the form, weather loading, results and departure picker.

The live Chicago–Indianapolis check returned three TomTom routes and full weather at 9, 12 and 9 checkpoints. All 76 corridor cells had complete readings at hours 0, 24 and 48. Valhalla independently returned three usable baseline routes. Panning and scrubbing made zero additional trip API requests.

At 1,280 × 900 and device pixel ratio 2, headless Chrome used a 1.5× map backing ratio. Three five-second drags with the live basemap and a controlled weather overlay had a median and 95th-percentile frame interval of about 16.7 ms. Physical touch and the next hosted deployment remain release checks.

```sh
cd frontend
npm run build
HAULCAST_PROFILE=1 npx playwright test --grep @profile
```

## Seven-minute Loom outline

| Elapsed | On screen | What to explain |
| --- | --- | --- |
| 0:00–0:40 | Open the hosted app with the editable Chicago–Indianapolis example. Show departure, load and checkpoint spacing, then submit. | “Which route would I take for this load, leaving at this time?” Give the actual date and load so the viewer can follow the forecast. |
| 0:40–2:10 | Compare the actual returned routes. Point to the recommendation, driving durations and exposure in miles. | Explain the first criterion that decided the result. If conditions are mild and time breaks a tie, show exactly that. If no route qualifies, explain why. |
| 2:10–3:20 | Select one checkpoint and follow its local ETA, wind, rain, snow and resulting risk. | Connect the driver’s departure to the forecast interval at that location. Point out the provider and ETA basis displayed for this trip. |
| 3:20–4:40 | Scrub the heatmap across hours 0, 24 and 48. Select another route and revisit the checkpoint. | Read one forecast-frame timestamp and the checkpoint arrival timestamp aloud. The corridor shows one moment across all routes. Each checkpoint describes conditions when the truck reaches it. |
| 4:40–5:55 | Switch to a clearly labeled, deterministic test. Hold wind at 48 mph with mild rain and snow. Run the same production classifier at 30,000 lb and 30,001 lb. Show both assertions passing. | The first case is Severe. The second is No Travel because Spotter’s override uses a strict weight cutoff. Explain that a confirmed No Travel checkpoint disqualifies that route. |
| 5:55–7:00 | Show the README, the risk rule exercised by the test and the routing fallback decision. Finish on the hosted trip and its result. | Briefly explain how Django keeps each route’s geometry and timing together and how to reproduce the example. |

Choose a departure that keeps the full slider inside forecast coverage. Rehearse with the live trip and the test ready in separate windows. The rule demonstration uses controlled inputs regardless of the weather on recording day.

The December 7 forecast check found these live examples. Recheck them before recording because the forecasts and routes can change. Use departure times in the origin’s local zone and 10-mile checkpoints.

| Example | Trip and departure | Observed result |
| --- | --- | --- |
| Load-sensitive wind | Cheyenne to Laramie, Wyoming, December 9 at 7:00 AM MST | Departure wind of 49.6 mph. At 30,000 lb, Route 2 was recommended. At 30,001 lb, all routes were blocked. |
| Rain and route choice | Forks to Port Angeles, Washington, December 8 at 3:00 AM PST, 30,000 lb | Route 1 had Severe rain at Mile 10 (0.55 in/hr). The recommended Route 3 had 0.06 in/hr at its Mile 10. |
| Snow | Government Camp to Sandy, Oregon, December 10 at 3:00 PM PST, 30,000 lb | The departure checkpoint showed 1.24 in/hr snowfall and High risk. |

## Submission

- [ ] Verify the reviewer can open the GitHub repository and that its release revision matches the active Render deploy.
- [ ] Open the hosted application in a fresh browser and complete a trip. Check narrow-screen text and map availability.
- [ ] Play the shared Loom from the beginning, check audio and legibility, and confirm the duration falls within 5–10 minutes.
- [ ] Enter the three verified URLs in the questionnaire linked from Spotter's assessment email. Keep the submission confirmation once sent.
