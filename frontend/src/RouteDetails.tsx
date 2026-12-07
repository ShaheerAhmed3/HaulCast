import { ArrowUpRight, CircleAlert, ShieldAlert } from "lucide-react"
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
      {reading.windRule && <p className="trip-summary">Wind rule · {reading.windRule}</p>}
      {reading.level !== null && !!reading.missing.length && <p className="trip-summary">Incomplete forecast · {reading.missing.join(", ")}</p>}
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
  let summary = "No route recommendation."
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
      onClick={() => onEvidence(comparison.comparator, checkpoint)}>Show checkpoint on Route {comparison.comparator}<ArrowUpRight /></Button>}
  </div>
}

export function RouteCard({ route, assessment, active, winner, tied, onSelect, onEvidence }: {
  route: Route; assessment?: Assessment; active: boolean; winner: boolean; tied: boolean;
  onSelect: () => void; onEvidence: (checkpoint: number) => void
}) {
  const hazard = assessment?.readings.findIndex(reading => reading.level === 4) ?? -1
  const anyWeather = assessment?.readings.some(reading => reading.level !== null)
  return <Card className={`route-card${active ? " selected" : ""}`}>
    <Button type="button" variant="ghost" className="route-option" aria-pressed={active} onClick={onSelect}>
      <span className="route-option-title"><strong>Route {route.id}</strong>
        {winner && <Badge>{tied ? "Tied for first" : "Recommended"}</Badge>}
        {assessment?.status === "blocked" && <Badge variant="destructive"><ShieldAlert />No Travel</Badge>}
        {assessment?.status === "incomplete" && <Badge variant="secondary"><CircleAlert />Incomplete</Badge>}
      </span>
      <span className="route-stats">{duration(route.seconds)} <small>· {miles(route.meters)} mi</small></span>
      <small>{assessment ? anyWeather ? `${assessment.complete}/${route.checkpoints.length} checkpoints fully forecast`
        : "Forecast unavailable" : "Weather pending"}</small>
      {anyWeather && assessment && <small>
        {assessment.riskMiles[5] > 0
          ? `${assessment.riskMiles[5].toFixed(1)} mi with incomplete coverage`
          : `${assessment.riskMiles[3].toFixed(1)} Severe mi · ${assessment.riskMiles[2].toFixed(1)} High mi`}
      </small>}
      {!!assessment?.beyondHorizon && <small>Some arrivals exceed the forecast window. Try an earlier departure.</small>}
    </Button>
    {hazard >= 0 && <Button type="button" variant="link" className="evidence-link hazard-link"
      onClick={() => onEvidence(hazard)}>Show No Travel checkpoint<ArrowUpRight /></Button>}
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
    <p className="trip-summary">{route.timing === "approximate" ? "Approximate arrival" : "Expected arrival"} · {localTime(checkpoint.localArrival, checkpoint.zone)}</p>
    <WeatherDetails reading={assessment?.readings[index]} />
  </div>
}

export function RiskStrip({ route, assessment, selected, onSelect }: {
  route: Route; assessment: Assessment; selected: number; onSelect: (index: number) => void
}) {
  return <div className="risk-profile">
    <p>Estimated exposure · Route {route.id}</p>
    <div className="risk-strip" role="group" aria-label="Estimated exposure by road mile">
      {assessment.intervals.map(({ start, end, bucket, checkpoint }) =>
        <Button type="button" key={checkpoint} variant="ghost"
          className={`risk-segment${bucket === 5 ? " unavailable" : ""}`}
          style={{ flexGrow: end - start, backgroundColor: colors[bucket] }}
          aria-pressed={selected === checkpoint}
          aria-label={`Miles ${miles(start)}–${miles(end)} · ${levels[bucket]}`}
          onClick={() => onSelect(checkpoint)} />)}
    </div>
    <div className="ticks"><span>0 mi</span><span>{miles(route.meters)} mi</span></div>
  </div>
}
