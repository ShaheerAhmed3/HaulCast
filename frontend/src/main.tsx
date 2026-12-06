import { ArrowRight, CloudSun, MapPin, Route as RouteIcon, Truck } from "lucide-react"
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from "react"
import { createRoot } from "react-dom/client"
import { api, duration, levels, localTime, miles, riskLabel,
  type Corridor, type Evaluation, type Place, type Plan, type Reading } from "./api"
import { PlaceField } from "./PlaceField"
import { Button, Input } from "./ui"
import "./styles.css"

const TripMap = lazy(() => import("./TripMap").then(module => ({ default: module.TripMap })))

const chicago = { name: "Chicago, Illinois", lat: 41.85003, lon: -87.65005, zone: "America/Chicago" }
const indianapolis = { name: "Indianapolis, Indiana", lat: 39.76838, lon: -86.15804, zone: "America/Indiana/Indianapolis" }

function inputDate(zone: string) {
  const format = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, year: "numeric", month: "2-digit",
    day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
  return format.format(Date.now() + 60 * 60 * 1000).replace(" ", "T")
}

function WeatherDetails({ reading }: { reading?: Reading }) {
  return <>
    <strong>{riskLabel(reading)}{reading?.causes.length ? ` · ${reading.causes.join(", ")}` : ""}</strong>
    {reading && <dl className="metrics">
      <div><dt>Wind</dt><dd>{reading.wind === null ? "Unavailable" : `${reading.wind.toFixed(1)} mph`}</dd></div>
      <div><dt>Rain</dt><dd>{reading.rain === null ? "Unavailable" : `${reading.missing.includes("Rain") ? "≥ " : ""}${reading.rain.toFixed(2)} in/hr`}</dd></div>
      <div><dt>Snow</dt><dd>{reading.snow === null ? "Unavailable" : `${reading.snow.toFixed(2)} in/hr`}</dd></div>
    </dl>}
  </>
}

function App() {
  const [origin, setOrigin] = useState<Place | null>(chicago)
  const [destination, setDestination] = useState<Place | null>(indianapolis)
  const [departure, setDeparture] = useState(() => inputDate(chicago.zone))
  const [load, setLoad] = useState("35000")
  const [spacing, setSpacing] = useState(25)
  const [plan, setPlan] = useState<Plan | null>(null)
  const [submitted, setSubmitted] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null)
  const [corridor, setCorridor] = useState<Corridor | null>(null)
  const [weatherError, setWeatherError] = useState("")
  const [corridorError, setCorridorError] = useState("")
  const [retrying, setRetrying] = useState<string[]>([])
  const [routeId, setRouteId] = useState("")
  const [checkpointIndex, setCheckpointIndex] = useState(0)
  const [cellIndex, setCellIndex] = useState<number | null>(null)
  const [hour, setHour] = useState(0)
  const tripSequence = useRef(0)
  const controller = useRef<AbortController | null>(null)
  const form = { origin, destination, departure, load: Number(load), spacing }
  const draft = JSON.stringify(form)
  const route = plan?.routes.find(r => r.id === routeId)
  const checkpoint = route?.checkpoints[checkpointIndex]
  const forecastTime = plan ? Date.parse(plan.departure) + hour*3_600_000 : null
  const currentReading = evaluation?.routes.find(r => r.id === routeId)?.readings[checkpointIndex]

  useEffect(() => { void api("/api/health/").catch(() => {}) }, [])

  async function fetchWeather(trip: Plan, stage: "checkpoints" | "corridor", sequence: number, signal?: AbortSignal) {
    const showError = stage === "checkpoints" ? setWeatherError : setCorridorError
    showError("")
    setRetrying(stages => [...stages, stage])
    try {
      const url = `/api/trips/${trip.id}/${stage}/`
      if (stage === "checkpoints") {
        const result = await api<Evaluation>(url, { signal })
        if (sequence !== tripSequence.current) return
        setEvaluation(result)
        if (result.retry) showError("Some checkpoint forecasts could not load.")
      } else {
        const result = await api<Corridor>(url, { signal })
        if (sequence !== tripSequence.current) return
        setCorridor(result)
        if (result.retry) showError("Some map forecasts could not load.")
      }
    } catch (failure) {
      if (sequence === tripSequence.current) showError((failure as Error).message)
    } finally {
      if (sequence === tripSequence.current) setRetrying(stages => stages.filter(item => item !== stage))
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!origin || !destination) { setError("Choose both places from the search results."); return }
    const sequence = ++tripSequence.current
    controller.current?.abort()
    controller.current = new AbortController()
    const { signal } = controller.current
    setBusy(true); setError(""); setPlan(null); setEvaluation(null); setCorridor(null)
    setWeatherError(""); setCorridorError(""); setRetrying([]); setCellIndex(null)
    setCheckpointIndex(0); setHour(0)
    try {
      await api("/api/health/", { signal })
      const token = document.cookie.split("; ").find(entry => entry.startsWith("csrftoken="))?.split("=")[1] ?? ""
      const result = await api<Plan>("/api/trips/", { method: "POST", signal, body: draft,
        headers: { "Content-Type": "application/json", "X-CSRFToken": token } })
      if (sequence !== tripSequence.current) return
      setSubmitted(draft); setPlan(result); setRouteId(result.routes[0].id)
      await fetchWeather(result, "checkpoints", sequence, signal)
      if (sequence === tripSequence.current) void fetchWeather(result, "corridor", sequence, signal)
    } catch (failure) {
      if (sequence === tripSequence.current) setError((failure as Error).message)
    } finally {
      if (sequence === tripSequence.current) setBusy(false)
    }
  }

  function selectRoute(id: string) { setRouteId(id); setCheckpointIndex(0); setCellIndex(null) }

  return <>
    <header className="top"><div className="brand"><span className="brand-mark"><Truck size={21} /></span>HaulCast</div>
      <span className="top-label">Truck route weather</span></header>
    <main>
      <section className="intro"><h1>Plan a trip</h1><p>Compare truck routes by the weather you’ll encounter along the way.</p></section>
      <form className="trip-form" onSubmit={submit}>
        <PlaceField label="From" place={origin} onChange={setOrigin} />
        <PlaceField label="To" place={destination} onChange={setDestination} />
        <div><label htmlFor="departure">Departure · origin time</label>
          <Input id="departure" type="datetime-local" required value={departure} onChange={e => setDeparture(e.target.value)} /></div>
        <div><label htmlFor="load">Cargo (lb)</label><Input id="load" type="number" required min="1" max="200000"
          value={load} onChange={e => setLoad(e.target.value)} /></div>
        <div><label htmlFor="spacing">Checkpoints</label><select className="field" id="spacing" value={spacing}
          onChange={e => setSpacing(Number(e.target.value))}>{[10, 25, 50].map(n => <option key={n} value={n}>{n} mi</option>)}</select></div>
        <Button type="submit" disabled={busy && !plan}>{busy && !plan ? "Finding routes…" : "Plan trip"}<ArrowRight size={17} /></Button>
      </form>
      {error && <p className="notice error" role="alert">{error}</p>}
      {plan && draft !== submitted && <p className="notice" role="status">Changes not applied. These results still use the submitted trip.</p>}
      <section className="workspace" aria-label="Trip results">
        <aside className="comparison">
          <div className="section-title"><RouteIcon size={19} /><h2>Route comparison</h2></div>
          {!plan ? <div className="empty"><MapPin size={22} /><p>{busy ? "Finding truck routes…" : "Plan the example trip or enter your own two places to compare routes."}</p></div> : <>
            <p className="trip-summary">{plan.origin.name} to {plan.destination.name}<br />
              {localTime(plan.departure, plan.origin.zone)} · {plan.load.toLocaleString()} lb · {plan.spacing} mi intervals<br />
              {plan.provider}{plan.provider === "Valhalla" ? " · baseline driving estimates" : " · departure-aware routing"}</p>
            {plan.routes.length < 3 && <p className="notice">{plan.routes.length} distinct {plan.routes.length === 1 ? "route was" : "routes were"} available.</p>}
            <div className="route-list">
              {plan.routes.map(r => {
                const assessment = evaluation?.routes.find(item => item.id === r.id)
                const recommended = evaluation?.winners.includes(r.id)
                return <button key={r.id} type="button" className="route-option" aria-pressed={r.id === routeId}
                  onClick={() => selectRoute(r.id)}>
                  <span className="route-option-title"><strong>Route {r.id}</strong>
                    <span>{recommended ? ((evaluation?.winners.length ?? 0) > 1 ? "Tied for first" : "Recommended") :
                      assessment?.status === "blocked" ? "No Travel" : assessment?.status === "incomplete" ? "Incomplete" : ""}</span></span>
                  <span>{duration(r.seconds)} · {miles(r.meters)} mi</span>
                  {assessment && <small>{assessment.riskMiles[3].toFixed(1)} Severe mi · {assessment.riskMiles[2].toFixed(1)} High mi
                    {assessment.status === "blocked" ? ` · ${assessment.riskMiles[4].toFixed(1)} No Travel mi` : ""}</small>}
                </button>
              })}
            </div>
            <p className="trip-summary" role="status">{evaluation ? evaluation.winners.length ?
              evaluation.reason ?? (evaluation.winners.length > 1 ? "The eligible routes tie on all four criteria." : "Only one route qualifies.") :
              "No recommendation. Inspect the blocked or incomplete routes, or try another departure." :
              weatherError ? "Weather evaluation unavailable." : "Evaluating checkpoint weather…"}</p>
            {weatherError && <div className="notice">{weatherError} <Button variant="outline" disabled={retrying.includes("checkpoints")}
              onClick={() => void fetchWeather(plan, "checkpoints", tripSequence.current)}>Retry checkpoint weather</Button></div>}
            {checkpoint && route && <div className="checkpoint">
              <label htmlFor="checkpoint">Checkpoint · Route {routeId}</label>
              <select className="field" id="checkpoint" value={checkpointIndex} onChange={e => setCheckpointIndex(Number(e.target.value))}>
                {route.checkpoints.map((point, i) => <option value={i} key={i}>
                  {i === 0 ? "Departure" : i === route.checkpoints.length-1 ? "Destination" : `Mile ${miles(point.meters)}`}
                </option>)}
              </select>
              <p className="trip-summary">{route.timing === "approximate" ? "Approximate arrival" : "Expected arrival"} · {localTime(checkpoint.localArrival, checkpoint.zone)}</p>
              <WeatherDetails reading={currentReading} />
            </div>}
          </>}
        </aside>
        <section className="map-panel">
          <div className="map-heading"><div className="section-title"><CloudSun size={20} /><h2>Corridor forecast</h2></div>
            {plan && <span className="map-meta">All returned routes</span>}</div>
          <Suspense fallback={<div className="map-area" role="status">Loading map…</div>}><TripMap plan={plan} evaluation={evaluation} corridor={corridor} routeId={routeId} hour={hour}
            onRoute={selectRoute} onCheckpoint={index => { setCheckpointIndex(index); setCellIndex(null) }} onCell={setCellIndex} /></Suspense>
          <div className="timeline">
            <div className="timeline-title"><label htmlFor="hour">Forecast hour</label><output htmlFor="hour">
              {forecastTime !== null && plan ? localTime(forecastTime, plan.origin.zone) : "+0 to +48 h"}</output></div>
            <input id="hour" type="range" min="0" max="48" value={hour} disabled={!corridor}
              aria-valuetext={`+${hour} hours${forecastTime !== null && plan ? `, ${localTime(forecastTime, plan.origin.zone)}` : ""}`}
              onChange={e => setHour(Number(e.target.value))} />
            <div className="ticks"><span>Departure</span><span>+24 h</span><span>+48 h</span></div>
            <ul className="legend" aria-label="Weather risk legend">{levels.map((name, i) =>
              <li key={name}><span className={`swatch risk-${i}`} />{name}</li>)}
              <li><span className="swatch unavailable" />Incomplete</li></ul>
            {corridorError && plan && <div className="notice">{corridorError} <Button variant="outline"
              disabled={retrying.includes("corridor")} onClick={() => void fetchWeather(plan, "corridor", tripSequence.current)}>Retry weather map</Button></div>}
            {plan && !corridor && !corridorError && <p role="status">Loading corridor weather…</p>}
            {cellIndex !== null && corridor?.cells[cellIndex] && <div className="cell-details">
              <p>Selected forecast area · +{hour} h</p><WeatherDetails reading={corridor.cells[cellIndex].frames[hour]} />
            </div>}
          </div>
        </section>
      </section>
      <footer>Weather by <a href="https://open-meteo.com/">Open-Meteo</a> · Truck routing by <a href="https://www.tomtom.com/">TomTom</a> and <a href="https://valhalla.github.io/valhalla/">Valhalla</a></footer>
    </main>
  </>
}

createRoot(document.getElementById("root")!).render(<App />)
