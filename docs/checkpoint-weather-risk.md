# Checkpoint weather risk

Rate the forecast at the truck’s estimated arrival time using Spotter’s thresholds. Show the highest resulting class and identify the condition responsible. Preserve all measurements, units, forecast timestamps, load adjustment and equally severe causes in the checkpoint details. [Assessment thresholds](initial-requirements.md) · [Decisions P07–P09](decisions.md)

## Match weather to arrival

Use the checkpoint’s UTC arrival instant. For 10 m wind speed, use the reading at the exact hour or interpolate between the two adjacent hourly readings. This estimates wind at arrival while preserving exact hourly values. Use the precipitation interval containing the arrival instant. Open-Meteo labels each accumulation by its ending hour, so a 10:35 arrival uses the 11:00 rain, showers and snowfall fields. An arrival exactly at 10:00 uses the interval ending at 10:00. Fetch the neighboring hours needed at the edges of the requested window. Mark unavailable or invalid readings as missing. [Open-Meteo hourly definitions](https://open-meteo.com/en/docs)

Request wind in mph. With the verified metric precipitation response, add hourly rain and showers in mm, then divide by 25.4 for inches of liquid rain over that hour. Divide hourly snowfall in cm by 2.54 for inches of snowfall over that hour. Use the provider’s unit metadata to guard against a unit change. Classify the normalized values before display rounding. If only one liquid-rain component is available, it supplies a lower bound on liquid rain because both components are nonnegative.

## Classify each condition

| Condition | Low | Moderate | High | Severe | No Travel |
| --- | --- | --- | --- | --- | --- |
| Wind, mph | <25 | 25 to <35 | 35 to <45 | 45 to <55 | ≥55 |
| Liquid rain, in/hr | <0.10 | 0.10 to <0.25 | 0.25 to <0.50 | 0.50 through 1.00 | >1.00 |
| Snowfall, in/hr | <0.5 | 0.5 to <1.0 | 1.0 to <2.0 | 2.0 through 3.0 | >3.0 |

For wind from 35 to below 45 mph and a load above 40,000 lb, raise wind risk to Severe. For wind from 45 to below 55 mph and a load above 30,000 lb, raise it to No Travel. Wind of 55 mph or more is No Travel at any load. Use continuous wind bands so a fractional reading such as 44.9 mph has a defined result.

## Acceptance examples

| Input | Expected checkpoint result | Reason |
| --- | --- | --- |
| 20 mph wind, 0.15 in/hr rain, 2.2 in/hr snow | Severe · snow | Snow is the highest class. |
| 40 mph wind, mild precipitation, loads of 40,000 and 40,001 lb | High, then Severe | The higher wind classification starts strictly above the load cutoff. |
| 48 mph wind, mild precipitation, loads of 30,000 and 30,001 lb | Severe, then No Travel | One pound crosses the load override threshold. |
| Rain readings of 0.2499, 0.25, 1.00 and 1.0001 in/hr, other conditions Low | Moderate, High, Severe and No Travel | Compare at full precision, including the explicit strict upper boundary. |
| Snowfall of 1.0, 2.0, 3.0 and 3.01 in/hr, other conditions Low | High, Severe, Severe and No Travel | Shared thresholds enter the higher band. The final threshold is strict. |
| 36 mph wind, 20,000 lb load, zero rain, missing snowfall | At least High · snowfall unavailable | Missing snow could raise the classification. |
| 55 mph wind with missing precipitation | No Travel · wind, with incomplete precipitation detail | Known wind alone settles the top class. |
| All three conditions missing | Forecast unavailable | There is no measured lower bound to display. |

Pass both severity and forecast completeness to route ranking. Module 5 decides eligibility for incomplete routes.
