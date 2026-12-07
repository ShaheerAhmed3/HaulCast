import { useEffect, useRef, useState } from "react"
import { Minus, Plus } from "iconoir-react"
import maplibre, { type FilterSpecification, type GeoJSONSource } from "maplibre-gl"
import type { FeatureCollection } from "geojson"
import "maplibre-gl/dist/maplibre-gl.css"
import { Button } from "@/components/ui/button"
import { colors, type Corridor, type Evaluation, type Plan, type Point } from "./api"
import type { Theme } from "./theme"

const empty: FeatureCollection = { type: "FeatureCollection", features: [] }

const interactiveLayers = ["checkpoints", "selected-route", "route-lines", "weather"]
const basemap = {
  light: { style: "positron", route: "#1c1c1c", casing: "#fafaff", alternate: "#62676b" },
  dark: { style: "dark", route: "#fafaff", casing: "#1c1c1c", alternate: "#a7afb5" },
}
const styleUrl = (theme: Theme) => `https://tiles.openfreemap.org/styles/${basemap[theme].style}`

export function TripMap({ theme, plan, evaluation, corridor, routeId, checkpointIndex, focusPoint, hour, onRoute, onCheckpoint, onCell }: {
  theme: Theme
  plan: Plan | null; evaluation: Evaluation | null; corridor: Corridor | null; routeId: string; hour: number
  checkpointIndex: number
  focusPoint: { point: Point } | null
  onRoute: (id: string) => void; onCheckpoint: (index: number) => void; onCell: (index: number) => void
}) {
  const element = useRef<HTMLDivElement>(null)
  const map = useRef<maplibre.Map | null>(null)
  const styleTheme = useRef(theme)
  const fittedTrip = useRef<string | null>(null)
  const appliedFocus = useRef<typeof focusPoint>(null)
  const styleRevision = useRef(0)
  const [loadedStyle, setLoadedStyle] = useState<{ theme: Theme; revision: number } | null>(null)
  const ready = loadedStyle?.theme === theme ? loadedStyle.revision : 0
  const [unavailable, setUnavailable] = useState(false)
  const actions = useRef({ onRoute, onCheckpoint, onCell })
  useEffect(() => { actions.current = { onRoute, onCheckpoint, onCell } }, [onRoute, onCheckpoint, onCell])

  useEffect(() => {
    if (!element.current) return
    let instance: maplibre.Map
    try {
      instance = new maplibre.Map({ container: element.current, style: styleUrl(styleTheme.current),
        center: [-87.1, 40.92], zoom: 6.1, minZoom: 2, maxZoom: 16, scrollZoom: false,
        dragRotate: false, pitchWithRotate: false, pixelRatio: Math.min(window.devicePixelRatio, 1.5) })
    } catch {
      setUnavailable(true)
      return
    }
    map.current = instance
    instance.on("error", () => { if (!instance.getSource("routes")) setUnavailable(true) })
    instance.on("click", event => {
      if (!instance.getLayer("checkpoints")) return
      const [hit] = instance.queryRenderedFeatures(event.point, { layers: interactiveLayers })
      if (hit?.layer.id === "checkpoints") actions.current.onCheckpoint(hit.properties.index)
      if (hit?.layer.id === "route-lines" || hit?.layer.id === "selected-route") actions.current.onRoute(hit.properties.id)
      if (hit?.layer.id === "weather") actions.current.onCell(hit.properties.index)
    })
    instance.on("style.load", () => {
      const { route, casing, alternate } = basemap[styleTheme.current]
      const layers = instance.getStyle().layers
      const firstLabel = layers.find(layer => layer.type === "symbol")?.id
      if (styleTheme.current === "dark") {
        for (const layer of layers) {
          if (layer.type === "symbol" && layer["source-layer"] === "place") {
            instance.setPaintProperty(layer.id, "text-color", "#aeb1ad")
          }
        }
      }
      for (const id of ["weather", "routes", "checkpoints"]) {
        instance.addSource(id, { type: "geojson", data: empty })
      }
      instance.addLayer({ id: "weather", type: "fill", source: "weather",
        paint: {
          "fill-color": ["coalesce", ["feature-state", "color"], colors[5]],
          "fill-opacity": ["coalesce", ["feature-state", "opacity"], 0],
          "fill-opacity-transition": { duration: 0 },
        } }, firstLabel)
      const size = 8
      const stripe = new Uint8Array(size * size * 4)
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          if ((x + y) % size < 2) stripe.set([36, 53, 48, 145], (y * size + x) * 4)
        }
      }
      instance.addImage("forecast-incomplete", { width: size, height: size, data: stripe })
      instance.addLayer({ id: "weather-incomplete", type: "fill", source: "weather",
        layout: { visibility: "none" },
        paint: { "fill-pattern": "forecast-incomplete",
          "fill-opacity": ["coalesce", ["feature-state", "hatch"], 0],
          "fill-opacity-transition": { duration: 0 } } }, firstLabel)
      instance.addLayer({ id: "route-background", type: "line", source: "routes",
        paint: { "line-color": casing, "line-width": 5 } })
      instance.addLayer({ id: "route-lines", type: "line", source: "routes",
        paint: { "line-color": alternate, "line-width": 3 } })
      instance.addLayer({ id: "selected-route-background", type: "line", source: "routes",
        filter: ["==", ["get", "id"], ""], paint: { "line-color": casing, "line-width": 8 } })
      instance.addLayer({ id: "selected-route", type: "line", source: "routes",
        filter: ["==", ["get", "id"], ""], paint: { "line-color": route, "line-width": 5 } })
      instance.addLayer({ id: "selected-checkpoint", type: "circle", source: "checkpoints",
        filter: ["==", ["get", "index"], -1],
        paint: { "circle-radius": 10, "circle-color": casing, "circle-stroke-color": route, "circle-stroke-width": 2 } })
      instance.addLayer({ id: "checkpoints", type: "circle", source: "checkpoints",
        paint: { "circle-radius": 5, "circle-color": ["get", "color"],
          "circle-stroke-width": 2, "circle-stroke-color": ["case", ["get", "incomplete"], colors[5], casing] } })
      setLoadedStyle({ theme: styleTheme.current, revision: ++styleRevision.current })
      setUnavailable(false)
    })
    return () => { instance.remove(); map.current = null }
  }, [])

  useEffect(() => {
    if (!map.current || styleTheme.current === theme) return
    styleTheme.current = theme
    setLoadedStyle(null)
    setUnavailable(false)
    map.current.setStyle(styleUrl(theme), { diff: false })
  }, [theme])

  useEffect(() => {
    if (!ready || !map.current || !plan || fittedTrip.current === plan.id) return
    const bounds = new maplibre.LngLatBounds()
    for (const route of plan.routes) for (const coord of route.coordinates) bounds.extend(coord)
    map.current.fitBounds(bounds, { padding: 56, duration: 0, maxZoom: 12 })
    fittedTrip.current = plan.id
  }, [ready, plan])

  useEffect(() => {
    if (!ready || !map.current) return
    const lines: FeatureCollection = { type: "FeatureCollection", features: (plan?.routes ?? []).map(route => ({
      type: "Feature", id: route.id, properties: { id: route.id },
      geometry: { type: "LineString", coordinates: route.coordinates },
    })) }
    ;(map.current.getSource("routes") as GeoJSONSource).setData(lines)
  }, [ready, plan])

  useEffect(() => {
    if (!ready || !map.current) return
    const filter: FilterSpecification = ["==", ["get", "id"], routeId]
    map.current.setFilter("selected-route", filter)
    map.current.setFilter("selected-route-background", filter)
  }, [ready, routeId])

  useEffect(() => {
    if (!ready || !map.current) return
    map.current.setFilter("selected-checkpoint", ["==", ["get", "index"], checkpointIndex])
  }, [ready, checkpointIndex])

  useEffect(() => {
    const instance = map.current
    if (!ready || !instance || !focusPoint || appliedFocus.current === focusPoint) return
    appliedFocus.current = focusPoint
    const { x, y } = instance.project(focusPoint.point)
    const { clientWidth, clientHeight } = instance.getCanvas()
    if (x < 16 || x > clientWidth - 16 || y < 16 || y > clientHeight - 16) {
      instance.jumpTo({ center: focusPoint.point })
    }
  }, [ready, focusPoint])

  useEffect(() => {
    if (!ready || !map.current) return
    const routes = plan?.routes ?? []
    const current = routes.find(route => route.id === routeId)
    const readings = evaluation?.routes.find(route => route.id === routeId)?.readings
    const markers: FeatureCollection = { type: "FeatureCollection", features: (current?.checkpoints ?? []).map((point, index) => ({
      type: "Feature", properties: { index, color: colors[readings?.[index]?.level ?? 5],
        incomplete: !!readings?.[index]?.missing.length && readings[index].level !== 4 },
      geometry: { type: "Point", coordinates: point.point },
    })) }
    ;(map.current.getSource("checkpoints") as GeoJSONSource).setData(markers)
  }, [ready, plan, routeId, evaluation])

  useEffect(() => {
    if (!ready || !map.current) return
    const data: FeatureCollection = { type: "FeatureCollection",
      features: (corridor?.cells ?? []).map(({ bounds: [west, south, east, north] }, index) =>
        ({ type: "Feature", id: index, properties: { index },
        geometry: { type: "Polygon", coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] } }
        )),
    }
    ;(map.current.getSource("weather") as GeoJSONSource).setData(data)
  }, [ready, corridor])

  useEffect(() => {
    const instance = map.current
    if (!ready || !instance || !corridor) return
    const frame = requestAnimationFrame(() => {
      let showHatching = false
      corridor.cells.forEach(({ frames }, id) => {
        const reading = frames[hour]
        const incomplete = !!reading?.missing.length && reading.level !== 4
        showHatching ||= incomplete
        instance.setFeatureState({ source: "weather", id }, {
          color: colors[reading?.level ?? 5], opacity: incomplete ? .23 : .38, hatch: incomplete ? .7 : 0,
        })
      })
      const visibility = showHatching ? "visible" : "none"
      if (instance.getLayoutProperty("weather-incomplete", "visibility") !== visibility) {
        instance.setLayoutProperty("weather-incomplete", "visibility", visibility)
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [ready, corridor, hour])

  return <div className="map-area">
    <div className="map-canvas" ref={element} aria-label="Interactive Trip Map" />
    <div className="map-controls" role="group" aria-label="Map Zoom">
      <Button type="button" variant="outline" size="icon-sm" aria-label="Zoom In" disabled={!ready}
        onClick={() => map.current?.zoomIn()}><Plus aria-hidden="true" /></Button>
      <Button type="button" variant="outline" size="icon-sm" aria-label="Zoom Out" disabled={!ready}
        onClick={() => map.current?.zoomOut()}><Minus aria-hidden="true" /></Button>
    </div>
    {unavailable && <div className="map-notice" role="status">Map unavailable. Route details remain available.</div>}
  </div>
}
