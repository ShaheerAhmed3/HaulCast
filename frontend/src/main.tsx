import { ArrowRight, CloudSunny, HalfMoon, MapPin, PathArrow, RefreshDouble, SunLight, Truck } from "iconoir-react"
import { LazyMotion, LayoutGroup, MotionConfig } from "motion/react"
import * as m from "motion/react-m"
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from "react"
import { createRoot } from "react-dom/client"
import { api, localTime, type Corridor, type Evaluation, type Place, type Plan, type Point } from "./api"
import { CargoField, parseCargoWeight } from "./CargoField"
import { DepartureField, originDateTime } from "./DepartureField"
import { ForecastTimeline } from "./ForecastTimeline"
import { PlaceField } from "./PlaceField"
import { CheckpointDetails, Recommendation, RiskStrip, RouteCard, WeatherDetails } from "./RouteDetails"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import type { Theme } from "./theme"
import "./styles.css"

const TripMap = lazy(() => import("./TripMap").then(module => ({ default: module.TripMap })))
const loadRouteMotion = () => import("./routeMotion").then(module => module.default)
const layoutTransition = { layout: { type: "spring", stiffness: 250, damping: 29, mass: 1 } } as const

const chicago = { name: "Chicago, Illinois", lat: 41.85003, lon: -87.65005, zone: "America/Chicago" }
const indianapolis = { name: "Indianapolis, Indiana", lat: 39.76838, lon: -86.15804, zone: "America/Indiana/Indianapolis" }

function App() {
  const [theme, setTheme] = useState<Theme>(() => document.documentElement.dataset.theme === "light" ? "light" : "dark")
  const [origin, setOrigin] = useState<Place | null>(chicago)
  const [destination, setDestination] = useState<Place | null>(indianapolis)
  const [departure, setDeparture] = useState(() => originDateTime(chicago.zone, Date.now() + 3_600_000))
  const [load, setLoad] = useState("35,000")
  const [cargoValidationShown, setCargoValidationShown] = useState(false)
  const [spacing, setSpacing] = useState(25)
  const [plan, setPlan] = useState<Plan | null>(null)
  const [resultsLayout, setResultsLayout] = useState(false)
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
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [focusPoint, setFocusPoint] = useState<{ point: Point } | null>(null)
  const tripSequence = useRef(0)
  const manuallySelected = useRef(false)
  const controller = useRef<AbortController | null>(null)
  const form = { origin, destination, departure, load: parseCargoWeight(load), spacing }
  const draft = JSON.stringify(form)
  const route = plan?.routes.find(r => r.id === routeId)
  const assessment = evaluation?.routes.find(r => r.id === routeId)

  useEffect(() => { void api("/api/health/").catch(() => {}) }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#1c1c1c" : "#ecebe4")
    try {
      localStorage.setItem("haulcast-theme", theme)
    } catch {}
  }, [theme])

  async function fetchWeather(trip: Plan, stage: "checkpoints" | "corridor", sequence: number, signal?: AbortSignal) {
    const showError = stage === "checkpoints" ? setWeatherError : setCorridorError
    setRetrying(stages => [...stages, stage])
    try {
      const url = `/api/trips/${trip.id}/${stage}/`
      if (stage === "checkpoints") {
        const result = await api<Evaluation>(url, { signal })
        if (sequence !== tripSequence.current) return
        setEvaluation(result)
        if (!manuallySelected.current && result.winners.length === 1) {
          setRouteId(result.winners[0])
          setCheckpointIndex(0)
        }
        showError(result.retry ? "Some checkpoint forecasts could not load." : "")
      } else {
        const result = await api<Corridor>(url, { signal })
        if (sequence !== tripSequence.current) return
        setCorridor(result)
        showError(result.retry ? "Some map forecasts could not load." : "")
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
    if (form.load === null) {
      setCargoValidationShown(true)
      document.getElementById("load")?.focus()
      return
    }
    const sequence = ++tripSequence.current
    controller.current?.abort()
    controller.current = new AbortController()
    const { signal } = controller.current
    setBusy(true); setError(""); setPlan(null); setEvaluation(null); setCorridor(null)
    setWeatherError(""); setCorridorError(""); setRetrying([]); setCellIndex(null)
    setCheckpointIndex(0); setHour(0); setDetailsOpen(false); setFocusPoint(null)
    manuallySelected.current = false
    try {
      await api("/api/health/", { signal })
      const token = document.cookie.split("; ").find(entry => entry.startsWith("csrftoken="))?.split("=")[1] ?? ""
      const result = await api<Plan>("/api/trips/", { method: "POST", signal, body: draft,
        headers: { "Content-Type": "application/json", "X-CSRFToken": token } })
      if (sequence !== tripSequence.current) return
      setSubmitted(draft); setPlan(result); setRouteId(result.routes[0].id)
      setResultsLayout(true)
      await fetchWeather(result, "checkpoints", sequence, signal)
      if (sequence === tripSequence.current) void fetchWeather(result, "corridor", sequence, signal)
    } catch (failure) {
      if (sequence === tripSequence.current) setError((failure as Error).message)
    } finally {
      if (sequence === tripSequence.current) setBusy(false)
    }
  }

  function selectRoute(id: string) {
    manuallySelected.current = true
    setRouteId(id)
    setCheckpointIndex(0)
    setCellIndex(null)
  }

  function selectCheckpoint(index: number) {
    manuallySelected.current = true
    setCheckpointIndex(index)
    setCellIndex(null)
  }

  function inspectCheckpoint(id: string, index: number) {
    setRouteId(id)
    selectCheckpoint(index)
    const point = plan?.routes.find(route => route.id === id)?.checkpoints[index]?.point
    if (point) setFocusPoint({ point })
    if (window.matchMedia("(max-width: 720px)").matches) setDetailsOpen(true)
  }

  const nextTheme = theme === "dark" ? "light" : "dark"
  const animateLayout = window.matchMedia("(min-width: 721px)").matches
  const panelMotion = {
    layout: animateLayout ? "position" as const : false as const,
    layoutDependency: resultsLayout,
    transition: layoutTransition,
  }
  return <>
    <a className="sr-only focus:not-sr-only skip-link" href="#main-content">Skip to Trip Planner</a>
    <header className="top">
      <div className="brand"><span className="brand-mark"><Truck width={21} height={21} aria-hidden="true" /></span>HaulCast</div>
      <div className="top-actions">
        <span className="top-label">Truck Route Weather</span>
        <Button type="button" variant="outline" size="sm" className="theme-toggle"
          aria-label={`Switch to ${nextTheme === "light" ? "Light" : "Dark"} Mode`} onClick={() => setTheme(nextTheme)}>
          {theme === "dark" ? <SunLight aria-hidden="true" /> : <HalfMoon aria-hidden="true" />}
          <span>{theme === "dark" ? "Light" : "Dark"}</span>
        </Button>
      </div>
    </header>
    <main id="main-content" tabIndex={-1}>
      <LazyMotion features={loadRouteMotion}>
        <MotionConfig reducedMotion="user">
          <LayoutGroup>
            <div className={`workspace${resultsLayout ? " results-layout" : ""}`}>
              <m.section className="trip-setup" aria-labelledby="plan-title" {...panelMotion}>
                <m.div className="trip-setup-surface" aria-hidden="true" style={{ borderRadius: 14 }}
                  {...panelMotion} layout={animateLayout} />
                <m.div className="intro" {...panelMotion}><h1 id="plan-title">Plan a Trip</h1><p>Compare routes by weather at arrival.</p></m.div>
                <form className="trip-form" onSubmit={submit}>
                  <div className="place-pair">
                    <m.div {...panelMotion}><PlaceField label="From" place={origin} onChange={setOrigin} /></m.div>
                    <m.div {...panelMotion}><PlaceField label="To" place={destination} onChange={setDestination} /></m.div>
                  </div>
                  <m.div className="departure-field" {...panelMotion}>
                    <DepartureField value={departure} zone={origin?.zone ?? chicago.zone} onChange={setDeparture} />
                  </m.div>
                  <m.div {...panelMotion}>
                    <CargoField value={load} onChange={setLoad} invalid={cargoValidationShown && form.load === null} />
                  </m.div>
                  <m.div {...panelMotion}><Label htmlFor="spacing">Checkpoints</Label>
                    <Select value={String(spacing)} onValueChange={value => setSpacing(Number(value))}>
                      <SelectTrigger id="spacing" className="trip-input"><SelectValue /></SelectTrigger>
                      <SelectContent>{[10, 25, 50].map(n => <SelectItem key={n} value={String(n)}>{n} mi</SelectItem>)}</SelectContent>
                    </Select></m.div>
                  <m.div className="plan-submit" {...panelMotion}>
                    <Button className="plan-button" type="submit" size="lg" disabled={busy && !plan}>
                      {busy && !plan ? "Finding Routes…" : "Plan Trip"}<ArrowRight aria-hidden="true" />
                    </Button>
                  </m.div>
                </form>
                {error && <Alert className="notice" variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
                {plan && draft !== submitted && <p className="notice pending-edits" role="status">Changes Not Applied. These results still use the submitted trip.</p>}
              </m.section>
              <m.section className="comparison" aria-label="Trip Results" {...panelMotion}>
                <div className="section-title"><PathArrow width={19} height={19} aria-hidden="true" /><h2>Route Comparison</h2>
                  {plan && <Button asChild variant="outline" size="sm" className="map-jump"><a href="#trip-map">View Map</a></Button>}
                </div>
                {!plan ? <div className="empty"><MapPin width={22} height={22} aria-hidden="true" /><p>{busy ? "Finding Truck Routes…" : "Plan the example trip or enter your own two places to compare routes."}</p></div> : <>
                  <p className="trip-summary">{plan.origin.name} to {plan.destination.name}<br />
                    {localTime(plan.departure, plan.origin.zone)} · {plan.load.toLocaleString()} lb · {plan.spacing} mi intervals<br />
                    {plan.provider}{plan.provider === "Valhalla" ? " · Baseline Driving Estimates" : " · Departure-Aware Routing"}</p>
                  {plan.routes.length < 3 && <p className="notice">{plan.routes.length} distinct {plan.routes.length === 1 ? "route was" : "routes were"} available.</p>}
                  {evaluation ? <Recommendation evaluation={evaluation} onEvidence={inspectCheckpoint} /> :
                    <p className="trip-summary" role="status">{weatherError ? "Weather Evaluation Unavailable" : "Evaluating Checkpoint Weather…"}</p>}
                  <div className="route-list">
                    {plan.routes.map(r => <RouteCard key={r.id} route={r}
                      assessment={evaluation?.routes.find(item => item.id === r.id)} active={r.id === routeId}
                      winner={!!evaluation?.winners.includes(r.id)} tied={(evaluation?.winners.length ?? 0) > 1}
                      onSelect={() => selectRoute(r.id)} onEvidence={index => inspectCheckpoint(r.id, index)} />)}
                  </div>
                  {weatherError && <Alert className="notice"><AlertDescription>{weatherError}
                    <Button type="button" variant="outline" disabled={retrying.includes("checkpoints")}
                      onClick={() => void fetchWeather(plan, "checkpoints", tripSequence.current, controller.current?.signal)}>Retry Checkpoint Weather</Button>
                  </AlertDescription></Alert>}
                  {route && <div className="desktop-checkpoint"><CheckpointDetails id="checkpoint" route={route}
                    assessment={assessment} index={checkpointIndex} onSelect={selectCheckpoint} /></div>}
                </>}
              </m.section>
              <m.section className="map-panel" id="trip-map" aria-labelledby="corridor-title" {...panelMotion}>
                <div className="map-heading">
                  <div className="section-title"><span className="map-symbol"><CloudSunny width={19} height={19} aria-hidden="true" /></span>
                    <div><h2 id="corridor-title">Corridor Forecast</h2>
                      {plan && <p className="map-meta">{plan.origin.name} <span aria-hidden="true">→</span><span className="sr-only"> to </span> {plan.destination.name}</p>}
                    </div>
                  </div>
                  {plan && <span className="map-count"><PathArrow width={14} height={14} aria-hidden="true" />{plan.routes.length} {plan.routes.length === 1 ? "route" : "routes"}</span>}
                </div>
                <Suspense fallback={<div className="map-area map-loading" role="status">
                  <RefreshDouble width={18} height={18} aria-hidden="true" className="motion-safe:animate-spin" /> Loading Map…
                </div>}><TripMap theme={theme} plan={plan} evaluation={evaluation} corridor={corridor} routeId={routeId} hour={hour}
                  checkpointIndex={checkpointIndex} focusPoint={focusPoint} onRoute={selectRoute}
                  onCheckpoint={index => inspectCheckpoint(routeId, index)} onCell={setCellIndex} /></Suspense>
                {route && <Sheet open={detailsOpen} onOpenChange={setDetailsOpen}>
                  <SheetTrigger asChild><Button type="button" variant="outline" className="mobile-checkpoint">Checkpoint Details</Button></SheetTrigger>
                  <SheetContent side="bottom" className="checkpoint-sheet">
                    <SheetHeader>
                      <SheetTitle>Checkpoint Weather</SheetTitle>
                      <SheetDescription>Forecast for the planned arrival time.</SheetDescription>
                    </SheetHeader>
                    <CheckpointDetails id="mobile-checkpoint" route={route} assessment={assessment} index={checkpointIndex} onSelect={selectCheckpoint} />
                  </SheetContent>
                </Sheet>}
                <ForecastTimeline key={plan?.id ?? "empty"} hour={hour} onHourChange={setHour} departure={plan?.departure}
                  zone={plan?.origin.zone} available={!!corridor} firstUnavailableHour={corridor?.firstUnavailableHour}>
                  {corridor?.firstUnavailableHour != null && hour >= corridor.firstUnavailableHour &&
                    <p role="status">The selected hour is beyond the forecast window. Select an earlier hour.</p>}
                  {corridorError && plan && <Alert className="notice"><AlertDescription>{corridorError}
                    <Button type="button" variant="outline" disabled={retrying.includes("corridor")}
                      onClick={() => void fetchWeather(plan, "corridor", tripSequence.current, controller.current?.signal)}>Retry Weather Map</Button>
                  </AlertDescription></Alert>}
                  {plan && !corridor && !corridorError && <p role="status">Loading Corridor Weather…</p>}
                  {cellIndex !== null && corridor?.cells[cellIndex] && <div className="cell-details">
                    <p>Selected Forecast Area · +{hour} h</p><WeatherDetails reading={corridor.cells[cellIndex].frames[hour]} />
                  </div>}
                </ForecastTimeline>
                {route && assessment && <RiskStrip route={route} assessment={assessment} selected={checkpointIndex}
                  onSelect={index => inspectCheckpoint(routeId, index)} />}
              </m.section>
            </div>
          </LayoutGroup>
        </MotionConfig>
      </LazyMotion>
      <footer>Weather by <a href="https://open-meteo.com/">Open-Meteo</a> · Truck Routing by <a href="https://www.tomtom.com/">TomTom</a> and <a href="https://valhalla.github.io/valhalla/">Valhalla</a></footer>
    </main>
  </>
}

createRoot(document.getElementById("root")!).render(<App />)
