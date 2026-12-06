# Route recommendation

## Qualify routes first

Any confirmed No Travel checkpoint blocks a route, including the origin and destination. Show the cause and where the driver would encounter it at their selected departure. A route with unresolved forecast coverage stays visible as incomplete. A known No Travel condition takes precedence over missing data elsewhere. Approximate ETAs from decision A06 remain eligible when every checkpoint has the required forecast. If one route qualifies, describe it as the only fully evaluated option without a No Travel checkpoint.

If no route qualifies, show no recommendation. When every route is blocked, explain the blocking conditions and offer to change the departure. When coverage is missing, identify those gaps. Preserve both explanations for a mix of blocked and incomplete routes.

## Calculate exposure along the road

Assign half of each distance between neighboring checkpoints to each endpoint. Use the actual gap length. If a checkpoint has incomplete weather, its share is counted as incomplete exposure, with its known lower bound available in the details. Count a confirmed No Travel share under No Travel even when some fields are missing. Each share contributes to exactly one distance bucket.

For a 62-mile trip with checkpoints at 0, 25, 50 and 62 miles, the checkpoint shares are 12.5, 25, 18.5 and 6 miles. If the classes in order are Low, High, Severe and Low, the summary is 18.5 Low miles, 25 High miles and 18.5 Severe miles. These estimates sum to 62 miles. Changing checkpoint spacing can change estimated exposure because it changes the weather samples.

## Rank and explain

Among eligible routes, compare the following values in order. Each later criterion breaks a tie on all earlier criteria. [Spotter’s specified order](initial-requirements.md)

1. Fewest Severe miles.
2. Fewest High miles.
3. Lowest distance-weighted average risk.
4. Shortest driving duration.

Implementation convention for the average: assign 0 to Low, 1 to Moderate, 2 to High and 3 to Severe. Multiply each score by its distance, sum, then divide by total route distance. Weighting by distance prevents a six-mile share from having the same influence as a 25-mile share. The score is an ordering convention, not a probability. Compare underlying values before rounding for display. If all four values tie, show equally ranked routes in stable display order. Explain a winner using the first criterion that distinguishes it from the competing route.

## Acceptance examples

- The [three-route worked example](driver-workflow.md) ranks B, C, A. B beats C on High miles and A on Severe miles.
- Two fully evaluated, 100-mile routes each have zero Severe and five High miles. If one has ten Moderate miles and the other has twenty, their average scores are 0.20 and 0.30. The first wins even if the second is faster.
- With identical exposure and average risk, a 180-minute trip beats a 190-minute trip. Equal durations produce a shared rank.
- A 55 mph wind at either endpoint blocks the route even if weather is mild for every interior checkpoint. A missing snow field with only Low known risks makes the route incomplete. Neither qualifies for a recommendation.
