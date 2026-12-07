export type Point = [number, number]
export type Place = { name: string; lat: number; lon: number; zone: string }
export type Checkpoint = { meters: number; point: Point; localArrival: string; zone: string }
export type Route = {
  id: string; coordinates: Point[]; meters: number; seconds: number
  checkpoints: Checkpoint[]; timing: "detailed" | "approximate"
}
export type Plan = {
  id: string; provider: string; routes: Route[]; origin: Place; destination: Place
  departure: string; spacing: number; load: number
}
export type Reading = {
  level: number | null; causes: string[]; missing: string[]
  wind: number | null; rain: number | null; snow: number | null
  windRule: string | null
}
export type Assessment = {
  id: string; readings: Reading[]; status: "eligible" | "incomplete" | "blocked"
  riskMiles: number[]; complete: number; beyondHorizon: number
  intervals: { start: number; end: number; bucket: number; checkpoint: number }[]
}
export type Evaluation = {
  id: string; winners: string[]; retry: boolean; routes: Assessment[]
  comparison: {
    winner: string; comparator: string; criterion: "severeMiles" | "highMiles" | "averageRisk" | "driveSeconds"
    values: [number, number]; driveDelta: number; checkpoint: number | null
  } | null
}
export type Corridor = {
  id: string; retry: boolean; firstUnavailableHour: number | null
  cells: { bounds: [number, number, number, number]; frames: Reading[] }[]
}

export const levels = ["Low", "Moderate", "High", "Severe", "No Travel", "Incomplete"]
export const colors = ["#43856c", "#b38b20", "#bd5819", "#ae3346", "#67346e", "#657586"]
export const selectionColor = "#174fab"
export function riskLabel(reading?: Reading) {
  if (!reading) return "Weather pending"
  if (reading.level === null) return "Forecast unavailable"
  return (reading.missing.length && reading.level !== 4 ? "At least " : "") + levels[reading.level]
}

export const miles = (meters: number) => Number((meters / 1609.344).toFixed(1)).toLocaleString()
export function duration(seconds: number) {
  const minutes = Math.round(seconds / 60)
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`
}
export const localTime = (date: string | number, timeZone: string) =>
  new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric",
    minute: "2-digit", timeZoneName: "short", timeZone }).format(new Date(date))

export async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options)
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) throw new Error(data?.error ?? "HaulCast could not complete the request. Try again.")
  return data
}
