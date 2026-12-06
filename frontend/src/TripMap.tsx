import { useEffect, useRef, useState } from "react"
import maplibre, { type GeoJSONSource } from "maplibre-gl"
import type { FeatureCollection } from "geojson"
import "maplibre-gl/dist/maplibre-gl.css"
import { colors, type Corridor, type Evaluation, type Plan } from "./api"

const empty: FeatureCollection = { type: "FeatureCollection", features: [] }

export function TripMap({ plan, evaluation, corridor, routeId, hour, onRoute, onCheckpoint, onCell }: {
  plan: Plan | null; evaluation: Evaluation | null; corridor: Corridor | null; routeId: string; hour: number
  onRoute: (id: string) => void; onCheckpoint: (index: number) => void; onCell: (index: number) => void
}) {
  const element = useRef<HTMLDivElement>(null)
  const map = useRef<maplibre.Map | null>(null)
  const [ready, setReady] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const actions = useRef({ onRoute, onCheckpoint, onCell })
  useEffect(() => { actions.current = { onRoute, onCheckpoint, onCell } }, [onRoute, onCheckpoint, onCell])

  useEffect(() => {
    if (!element.current) return
    let instance: maplibre.Map
    try {
      instance = new maplibre.Map({ container: element.current, style: "https://tiles.openfreemap.org/styles/positron",
        center: [-87.1, 40.92], zoom: 6.1, minZoom: 2, maxZoom: 16, scrollZoom: false,
        dragRotate: false, pitchWithRotate: false })
    } catch {
      setUnavailable(true)
      return
    }
    map.current = instance
    instance.addControl(new maplibre.NavigationControl({ showCompass: false }), "top-right")
    instance.on("error", () => { if (!instance.getSource("routes")) setUnavailable(true) })
    instance.on("style.load", () => {
      for (const id of ["weather", "routes", "checkpoints"]) {
        instance.addSource(id, { type: "geojson", data: empty })
      }
      instance.addLayer({ id: "weather", type: "fill", source: "weather",
        paint: { "fill-color": ["get", "color"], "fill-opacity": ["get", "opacity"] } })
      const size = 8
      const stripe = new Uint8Array(size * size * 4)
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          if ((x + y) % size < 2) stripe.set([36, 53, 48, 145], (y * size + x) * 4)
        }
      }
      instance.addImage("forecast-incomplete", { width: size, height: size, data: stripe })
      instance.addLayer({ id: "weather-incomplete", type: "fill", source: "weather",
        filter: ["==", ["get", "incomplete"], true], paint: { "fill-pattern": "forecast-incomplete" } })
      instance.addLayer({ id: "route-background", type: "line", source: "routes",
        paint: { "line-color": "#ffffff", "line-width": ["case", ["get", "selected"], 8, 5] } })
      instance.addLayer({ id: "route-lines", type: "line", source: "routes",
        paint: { "line-color": ["case", ["get", "selected"], "#075449", "#657c92"],
          "line-width": ["case", ["get", "selected"], 5, 3] } })
      instance.addLayer({ id: "checkpoints", type: "circle", source: "checkpoints",
        paint: { "circle-radius": 5, "circle-color": ["get", "color"],
          "circle-stroke-width": 2, "circle-stroke-color": "#ffffff" } })
      instance.on("click", event => {
        const [hit] = instance.queryRenderedFeatures(event.point, { layers: ["checkpoints", "route-lines", "weather"] })
        if (hit?.layer.id === "checkpoints") actions.current.onCheckpoint(hit.properties.index)
        if (hit?.layer.id === "route-lines") actions.current.onRoute(hit.properties.id)
        if (hit?.layer.id === "weather") actions.current.onCell(hit.properties.index)
      })
      for (const layer of ["checkpoints", "route-lines", "weather"]) {
        instance.on("mouseenter", layer, () => { instance.getCanvas().style.cursor = "pointer" })
        instance.on("mouseleave", layer, () => { instance.getCanvas().style.cursor = "" })
      }
      setReady(true)
      setUnavailable(false)
    })
    return () => { instance.remove(); map.current = null }
  }, [])

  useEffect(() => {
    if (!ready || !map.current || !plan) return
    const bounds = new maplibre.LngLatBounds()
    for (const route of plan.routes) for (const coord of route.coordinates) bounds.extend(coord)
    map.current.fitBounds(bounds, { padding: 56, duration: 0, maxZoom: 12 })
  }, [ready, plan])

  useEffect(() => {
    if (!ready || !map.current) return
    const routes = plan?.routes ?? []
    const current = routes.find(route => route.id === routeId)
    const readings = evaluation?.routes.find(route => route.id === routeId)?.readings
    const lines: FeatureCollection = { type: "FeatureCollection", features: [...routes].sort(
      (a, b) => Number(a.id === routeId) - Number(b.id === routeId)).map(route => ({
        type: "Feature", properties: { id: route.id, selected: route.id === routeId },
        geometry: { type: "LineString", coordinates: route.coordinates },
      })) }
    const markers: FeatureCollection = { type: "FeatureCollection", features: (current?.checkpoints ?? []).map((point, index) => ({
      type: "Feature", properties: { index, color: colors[readings?.[index]?.level ?? -1] ?? "#526872" },
      geometry: { type: "Point", coordinates: point.point },
    })) }
    ;(map.current.getSource("routes") as GeoJSONSource).setData(lines)
    ;(map.current.getSource("checkpoints") as GeoJSONSource).setData(markers)
  }, [ready, plan, routeId, evaluation])

  useEffect(() => {
    if (!ready || !map.current) return
    const data: FeatureCollection = { type: "FeatureCollection",
      features: (corridor?.cells ?? []).map(({ bounds: [west, south, east, north], frames }, index) => {
        const reading = frames[hour]
        return { type: "Feature", properties: { index, color: colors[reading?.level ?? -1] ?? "#69757e",
          incomplete: !!reading?.missing.length && reading.level !== 4,
          opacity: reading?.missing.length && reading.level !== 4 ? .23 : .38 },
        geometry: { type: "Polygon", coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] } }
      }),
    }
    ;(map.current.getSource("weather") as GeoJSONSource).setData(data)
  }, [ready, corridor, hour])

  return <div className="map-area">
    <div className="map-canvas" ref={element} aria-label="Interactive trip map" />
    {unavailable && <div className="map-notice" role="status">Map unavailable. Route details remain available.</div>}
  </div>
}
