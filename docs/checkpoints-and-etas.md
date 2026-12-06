# Checkpoints and arrival times

## From a road to a forecast location

Work on each route separately. Keep its geometry, distance, driving time and timing detail together. Carry the routing provider and timing method through to the response. A Valhalla baseline route can contain detailed maneuver timings, and a departure-aware route can have only a total duration. These are independent facts the UI may need to explain.

1. Measure cumulative distance along the road geometry. Use provider distance markers when available. Otherwise accumulate geodesic lengths between consecutive vertices and scale the cumulative distances to the provider's reported road length so the endpoint agrees with the route summary.
2. Place a checkpoint at zero, at each selected interval strictly inside the route, and once at the destination. Locate each point between its bracketing geometry vertices. Skip repeated vertices when interpolating. Calculate in meters and seconds, converting the selected mileage to meters exactly (1 mile = 1,609.344 meters). Round only for display.
3. Use cumulative travel times from TomTom when supplied, or accumulate Valhalla maneuver durations at their geometry indices. Between usable timing anchors, apportion that stretch’s time by distance. This preserves known differences between fast and slow stretches. If only the route endpoints have usable timing, distribute the total time across the whole route by distance and label the intermediate ETAs approximate. A missing total duration makes weather comparison unavailable for that route.
4. Resolve the departure using the origin’s local time zone and add elapsed seconds to its UTC instant. Use that instant for weather lookup. Display the result in the local time zone at the checkpoint, with a zone label. Return the distance along the route, coordinates, elapsed time, UTC arrival, local zone and timing method so the map and risk logic use the same values.

## Worked example

A 62-mile trip leaves at 08:00 local time. Assume one time zone throughout this example. The provider reports cumulative drive times of 20 minutes at mile 10, 60 minutes at mile 50, and 78 minutes at the destination. Mile 25 lies 15 of the 40 miles between the first two timing anchors, so it takes 15 of those 40 minutes after mile 10. If only the 78-minute total is available, the estimate at mile 25 is 78 × 25 / 62, or about 31 minutes.

| Mile | ETA using timing detail | ETA using total time only, rounded to the minute |
| ---: | --- | --- |
| 0 | 08:00 | 08:00 |
| 25 | 08:35 | 08:31 |
| 50 | 09:00 | 09:03 |
| 62 | 09:18 | 09:18 |

The final stretch is 12 miles. The full-distance estimate preserves the destination ETA but can shift the forecast hour at an intermediate checkpoint.

## Acceptance cases for implementation

- Verify all three spacing settings. At 25-mile spacing, an 8-mile trip has endpoints at 0 and 8. A 50-mile trip has checkpoints at 0, 25 and 50.
- Verify that cumulative checkpoint times never decrease and that the destination ETA agrees with the provider’s total drive time. Confirm that unchanged trip details produce the same checkpoint positions when only the timing method changes.
- Verify a cross-zone trip using the example in decision P05. Compute elapsed time across a daylight-saving transition using instants. If a departure entered by the driver is ambiguous or nonexistent, resolve it explicitly before requesting weather.
- Exercise a trip with baseline maneuver timings and another with total duration only. Verify that the UI accurately labels each estimate and that weather lookups use the corresponding checkpoint instants.
