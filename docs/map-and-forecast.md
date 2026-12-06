# Map and forecast timeline

## What the driver sees

All returned routes appear above a translucent weather layer. Selecting a route on the map or in the comparison panel highlights the same path, checkpoints and summary. Keep line selection visually distinct from weather severity using width, outline and route names. On a narrow screen, place route comparison and checkpoint details in a sheet the driver can collapse to see the map. Preserve route, forecast hour and map position when they open or close details.

The timeline has 49 hourly positions, from departure through +48 h. Advance in elapsed UTC hours and display the forecast date, time and named origin time zone. This keeps the label consistent across the map. A cell shows weather for the **forecast time**. A checkpoint shows weather for the truck’s **expected arrival**, with its local time zone. Scrubbing updates only the corridor forecast. If the driver changes departure or load and replans, recompute the information that depends on that change.

Use the same five risk classes as the checkpoints. Provide a text legend and a separate pattern for incomplete coverage. Inspecting a cell reveals risk, cause, wind, rain, snow and forecast time. If wind alone establishes No Travel, keep that label visible even when another measurement is missing. With incomplete coverage, use the [checkpoint lower-bound rules](checkpoint-weather-risk.md). If a requested hour lies beyond the provider’s horizon, explain its availability on the timeline and keep the available hours usable.

## Implementation approach

Build one geographic sampling grid covering the union of corridors around the returned roads. As an initial tuning choice, try 15 miles on each side and grid cells roughly 10 miles across. Clip cells to the union, deduplicate shared cells and sample inside each covered cell. For longer trips, coarsen the display grid to bound forecast locations and payload size. Keep the driver-selected 10/25/50-mile checkpoint spacing independent. Tune grid size and the location budget against measured provider usage and visual detail on the demo trip.

Fetch each cell’s hourly series in batches, including neighboring hours for departures between whole hours. Use Django’s checkpoint classifier for every cell and frame so load overrides and missing values behave identically. Return stable cell geometry once with compact hourly values indexed by cell and frame. Use a MapLibre fill layer with a fixed risk legend. One cell receives one rating even where two routes overlap. Changing the slider updates the displayed values locally without remounting the map. Load route results as soon as available so a weather-layer delay can be handled independently.

## Acceptance checks during implementation

- Inspect hours 0, 24 and 48. For a departure at 08:30, verify each frame keeps the half-hour offset, uses the intended weather interval, and displays the date. Confirm keyboard arrow keys advance one hour and the control exposes the selected time to assistive technology.
- With identical weather, overlapping and isolated cells must have the same rating. Inspect a partial cell forecast and an entirely missing one. Confirm a missing frame does not display the last available frame under a new timestamp.
- Select each route and inspect a checkpoint at the same time as the layer. Then move the slider. Verify that the checkpoint’s arrival-time reading and the recommendation still describe the planned drive.
- On a desktop browser and a narrow viewport, scrub all 49 positions after load. Record request count and frame-update latency on the demo corridor. Expect zero additional routing or forecast requests while scrubbing and verify that releasing the slider always displays the final selected hour. Check that the legend and details are readable and reachable with keyboard or touch.
