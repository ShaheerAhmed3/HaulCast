# Driver workflow

## Desktop sketch

The driver opens an editable example, confirms or changes the trip details, and selects **Plan trip**. The example departure should fall within forecast coverage when the reviewer opens the app. After planning, the desktop view places the comparison beside the map. The arrangement below illustrates the three accepted choices.

```text
From [origin]    To [destination]    Depart [date and time]
Load [35,000 lb]    Checkpoints [25 mi ▾]    [Plan trip]

Route comparison                      Map
B  Recommended   4 h                  All three routes and their checkpoints
   Avoids 12 Severe miles vs. A       Selected route highlighted
A                3 h 40 min           Select a checkpoint for risk and ETA
C                4 h 10 min
                                      Forecast hour  [0 ─────●───── 48]
```

## Worked example for discussion

The assessment focuses on domestic trips in the contiguous United States. Use miles for distance, pounds for load and the weather units in the assessment. For the cross-zone check, use an illustrative Chicago to Indianapolis trip in winter. If a driver leaves at 8 AM CST and the route takes four hours, the destination ETA is 1 PM EST. Show the four-hour duration separately. Provider testing will establish which corridor supplies three distinct routes for the live demo.

A driver is hauling 35,000 lb. They enter the origin, destination and departure time, then compare the weather they would encounter along each route. The figures below are illustrative inputs for a product discussion. A live demonstration trip will be selected after checking the routing and weather providers.

| Route | Drive time | Severe miles | High miles |
| --- | --- | --- | --- |
| A | 3 h 40 min | 12 | 4 |
| B | 4 h | 0 | 8 |
| C | 4 h 10 min | 0 | 15 |

Assume complete forecasts and zero No Travel miles on all three routes. B wins because it avoids the 12 Severe miles on A and has fewer High miles than C. A useful summary for the driver is “Route B adds 20 minutes compared with the fastest route and avoids 12 miles of Severe weather.”

## What the driver needs to verify

- Select Route A and inspect the checkpoint associated with the severe stretch. The detail should identify the forecast condition, its units, the truck’s expected arrival time and the risk label.
- Select Route B and see the matching route summary and path highlighted together.
- Move the timeline to a labeled forecast hour and inspect weather across the corridor. The labels should make clear which time belongs to the forecast view and which belongs to the truck’s arrival.
