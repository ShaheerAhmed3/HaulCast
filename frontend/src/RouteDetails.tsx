import { Activity, ArrowUpRight, NavArrowLeft, NavArrowRight, WarningCircle, ShieldAlert } from "iconoir-react"
import * as m from "motion/react-m"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { colors, duration, levels, localTime, miles, riskLabel, type Assessment, type Evaluation, type Reading, type Route } from "./api"

function measurement(value: number | null, digits: number, units: string, cutoffs: number[], partial = false) {
  if (value === null) return "Unavailable"
  const rounded = value.toFixed(digits)
  const boundary = Number(rounded)
  if (!partial && value > 0 && boundary === 0) return `< ${(10 ** -digits).toFixed(digits)} ${units}`
  const relation = cutoffs.includes(boundary) && boundary !== value
    ? (value < boundary ? "< " : "> ") : ""
  return `${partial ? "≥ " + value.toPrecision(4) : relation + rounded} ${units}`
}

export function WeatherDetails({ reading }: { reading?: Reading }) {
  return <>
    <strong>{riskLabel(reading)}{reading?.causes.length ? ` · ${reading.causes.join(", ")}` : ""}</strong>
    {reading && <>
      <dl className="metrics">
        <div><dt>Wind</dt><dd>{measurement(reading.wind, 1, "mph", [25, 35, 45, 55])}</dd></div>
        <div><dt>Rain</dt><dd>{measurement(reading.rain, 2, "in/hr", [.1, .25, .5, 1], reading.missing.includes("Rain"))}</dd></div>
        <div><dt>Snow</dt><dd>{measurement(reading.snow, 2, "in/hr", [.5, 1, 2, 3])}</dd></div>
      </dl>
      {reading.windRule && <p className="trip-summary">Wind Rule · {reading.windRule}</p>}
      {reading.level !== null && !!reading.missing.length && <p className="trip-summary">Incomplete Forecast · {reading.missing.join(", ")}</p>}
    </>}
  </>
}

export function Recommendation({ evaluation, onEvidence }: {
  evaluation: Evaluation; onEvidence: (routeId: string, checkpoint: number) => void
}) {
  const { winners, comparison, routes } = evaluation
  const blocked = routes.filter(route => route.status === "blocked")
  const incomplete = routes.filter(route => route.status === "incomplete")
  const names = (list: Assessment[]) => list.map(route => `Route ${route.id}`).join(", ")
  const exclusions = [
    blocked.length ? `No Travel on ${names(blocked)}.` : "",
    incomplete.length ? `Forecast incomplete on ${names(incomplete)}.` : "",
  ].filter(Boolean).join(" ")
  const checkpoint = comparison?.checkpoint
  let summary = "No Route Recommendation"
  if (winners.length > 1) summary = `Routes ${winners.join(", ")} tie on weather exposure and drive time.`
  if (winners.length === 1) summary = `Route ${winners[0]} is the only eligible route.`
  if (comparison) {
    const { winner, comparator, criterion, values: [best, next], driveDelta } = comparison
    const seconds = Math.abs(driveDelta)
    const timeDelta = seconds >= 60 ? duration(seconds) : `${Math.max(1, Math.round(seconds))} sec`
    const time = driveDelta === 0 ? "has the same drive time as"
      : driveDelta > 0 ? `adds ${timeDelta} versus` : `saves ${timeDelta} versus`
    const delta = (next - best).toLocaleString(undefined, { maximumFractionDigits: 2 })
    if (criterion === "driveSeconds") summary = `Route ${winner} ${time} Route ${comparator} with equal ranked weather exposure.`
    else if (criterion === "averageRisk") summary = `Route ${winner} ${time} Route ${comparator} and has lower average risk (${best.toPrecision(3)} vs. ${next.toPrecision(3)}).`
    else summary = `Route ${winner} ${time} Route ${comparator} with ${delta === "0" ? "under 0.01" : delta} fewer estimated ${criterion === "severeMiles" ? "Severe" : "High"} miles.`
  }
  return <div className="recommendation">
    <div role="status"><strong>{summary}</strong>{exclusions && <p>{exclusions}</p>}</div>
    {comparison && checkpoint != null && <Button type="button" variant="link" className="evidence-link"
      onClick={() => onEvidence(comparison.comparator, checkpoint)}>Show Checkpoint on Route {comparison.comparator}<ArrowUpRight /></Button>}
  </div>
}

export function RouteCard({ route, assessment, active, winner, tied, onSelect, onEvidence }: {
  route: Route; assessment?: Assessment; active: boolean; winner: boolean; tied: boolean;
  onSelect: () => void; onEvidence: (checkpoint: number) => void
}) {
  const hazard = assessment?.readings.findIndex(reading => reading.level === 4) ?? -1
  const anyWeather = assessment?.readings.some(reading => reading.level !== null)
  return <Card className={`route-card${active ? " selected" : ""}`}>
    {active && <m.span className="route-selection" layoutId="selected-route-rail" aria-hidden="true"
      transition={{ type: "spring", stiffness: 420, damping: 35 }} />}
    <Button type="button" variant="ghost" className="route-option" aria-pressed={active} onClick={onSelect}>
      <span className="route-option-title"><strong>Route {route.id}</strong>
        {winner && <Badge>{tied ? "Tied for First" : "Recommended"}</Badge>}
        {assessment?.status === "blocked" && <Badge variant="outline" className="blocked-badge"><ShieldAlert />No Travel</Badge>}
        {assessment?.status === "incomplete" && <Badge variant="secondary"><WarningCircle />Incomplete</Badge>}
      </span>
      <span className="route-stats">{duration(route.seconds)} <small>{miles(route.meters)} mi</small></span>
      <small>{assessment ? anyWeather ? `${assessment.complete}/${route.checkpoints.length} Checkpoints Fully Forecast`
        : "Forecast Unavailable" : "Weather Pending"}</small>
      {anyWeather && assessment && <small>
        {assessment.riskMiles[5] > 0
          ? `${assessment.riskMiles[5].toFixed(1)} mi with Incomplete Coverage`
          : assessment.status === "blocked" ? `${assessment.riskMiles[4].toFixed(1)} No Travel mi`
            : `${assessment.riskMiles[3].toFixed(1)} Severe mi · ${assessment.riskMiles[2].toFixed(1)} High mi`}
      </small>}
      {!!assessment?.beyondHorizon && <small>Some arrivals exceed the forecast window. Try an earlier departure.</small>}
    </Button>
    {hazard >= 0 && <Button type="button" variant="link" className="evidence-link hazard-link"
      onClick={() => onEvidence(hazard)}>Show No Travel Checkpoint<ArrowUpRight /></Button>}
  </Card>
}

export function CheckpointDetails({ id, route, assessment, index, onSelect }: {
  id: string; route: Route; assessment?: Assessment; index: number; onSelect: (index: number) => void
}) {
  const checkpoint = route.checkpoints[index]
  return <div className="checkpoint">
    <Label htmlFor={id}>Checkpoint · Route {route.id}</Label>
    <Select value={String(index)} onValueChange={value => onSelect(Number(value))}>
      <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
      <SelectContent>{route.checkpoints.map((point, i) => <SelectItem value={String(i)} key={i}>
        {i === 0 ? "Departure" : i === route.checkpoints.length - 1 ? "Destination" : `Mile ${miles(point.meters)}`}
      </SelectItem>)}</SelectContent>
    </Select>
    <p className="trip-summary">{route.timing === "approximate" ? "Approximate Arrival" : "Expected Arrival"} · {localTime(checkpoint.localArrival, checkpoint.zone)}</p>
    <WeatherDetails reading={assessment?.readings[index]} />
  </div>
}

export function RiskStrip({ route, assessment, selected, onSelect }: {
  route: Route; assessment: Assessment; selected: number; onSelect: (index: number) => void
}) {
  const interval = assessment.intervals.find(interval => interval.checkpoint === selected)
  const checkpoint = route.checkpoints[selected]
  const reading = assessment.readings[selected]
  return <section className="risk-profile" aria-label="Estimated Route Exposure">
    <div className="risk-header">
      <div className="risk-heading">
        <Activity width={19} height={19} aria-hidden="true" />
        <div><h3>Estimated Exposure</h3><p>Route {route.id} · Weather at Checkpoint Arrival</p></div>
      </div>
      <dl className="risk-totals">
        {assessment.riskMiles.map((distance, bucket) => distance > 0 && <div key={bucket}>
          <dt><span className={`swatch${bucket === 5 ? " unavailable" : ""}`} style={{ backgroundColor: colors[bucket] }} />{levels[bucket]}</dt>
          <dd>{distance < .1 ? "<0.1" : distance.toLocaleString(undefined, { maximumFractionDigits: 1 })} <span>mi</span></dd>
        </div>)}
      </dl>
    </div>
    <div className="exposure-chart">
      <div className="risk-axis" aria-hidden="true"><span>No Travel</span><span>Low</span></div>
      <div>
        <div className="risk-strip" role="group" aria-label="Estimated Exposure by Road Mile">
          {assessment.intervals.map(({ start, end, bucket, checkpoint }) => {
            const point = route.checkpoints[checkpoint]
            const marker = Math.max(0, Math.min(100, 100 * (point.meters - start) / (end - start)))
            return <Button type="button" key={checkpoint} variant="ghost" className="risk-segment"
              style={{ flexBasis: `${100 * (end - start) / route.meters}%` }}
              aria-pressed={selected === checkpoint}
              aria-label={`Miles ${miles(start)}–${miles(end)} · ${levels[bucket]}`}
              onClick={() => onSelect(checkpoint)}>
              <span aria-hidden="true" className={`risk-bar${bucket === 5 ? " unavailable" : ""}`}
                style={{ backgroundColor: colors[bucket], height: `${bucket === 5 ? 15 : 20 * (bucket + 1)}%` }} />
              {selected === checkpoint && <span aria-hidden="true" className="risk-marker" style={{ left: `${marker}%` }} />}
            </Button>
          })}
        </div>
        <div className="distance-axis"><span>0 mi</span><span>{miles(route.meters / 2)} mi</span><span>{miles(route.meters)} mi</span></div>
      </div>
    </div>
    {interval && checkpoint && <div className="exposure-selection">
      <div>
        <div className="exposure-selection-title">
          <strong>{selected === 0 ? "Departure" : selected === route.checkpoints.length - 1 ? "Destination" : `Mile ${miles(checkpoint.meters)}`}</strong>
          <Badge variant="outline"><span className="swatch" style={{ backgroundColor: colors[interval.bucket] }} />{riskLabel(reading)}</Badge>
        </div>
        <p>{selected === 0 ? "Departs" : route.timing === "approximate" ? "Approx. ETA" : "ETA"} {localTime(checkpoint.localArrival, checkpoint.zone)}
          {" · "}Miles {miles(interval.start)}–{miles(interval.end)}</p>
      </div>
      <div className="exposure-navigation" role="group" aria-label="Exposure Checkpoints">
        <Button type="button" variant="outline" size="icon-sm" aria-label="Previous Exposure Checkpoint" disabled={selected === 0}
          onClick={() => onSelect(selected - 1)}><NavArrowLeft /></Button>
        <Button type="button" variant="outline" size="icon-sm" aria-label="Next Exposure Checkpoint" disabled={selected === route.checkpoints.length - 1}
          onClick={() => onSelect(selected + 1)}><NavArrowRight /></Button>
      </div>
    </div>}
  </section>
}
