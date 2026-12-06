import { Search } from "lucide-react"
import { useEffect, useId, useState } from "react"
import { api, type Place } from "./api"
import { Input } from "./ui"

export function PlaceField({ label, place, onChange }: {
  label: string; place: Place | null; onChange: (place: Place | null) => void
}) {
  const id = useId()
  const [text, setText] = useState(place?.name ?? "")
  const [matches, setMatches] = useState<Place[]>([])
  const [status, setStatus] = useState("")
  const [focus, setFocus] = useState(false)
  useEffect(() => {
    if (place || !focus || text.trim().length < 2) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      setStatus("Searching…")
      api<{ places: Place[] }>(`/api/places/?q=${encodeURIComponent(text.trim())}`, { signal: controller.signal })
        .then(({ places }) => { setMatches(places); setStatus(places.length ? "" : "No matching places") })
        .catch((error) => { if (!controller.signal.aborted) setStatus(error.message) })
    }, 320)
    return () => { clearTimeout(timer); controller.abort() }
  }, [text, place, focus])
  return <div className="place-field" onFocus={() => setFocus(true)} onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setFocus(false)
  }} onKeyDown={(event) => { if (event.key === "Escape") setFocus(false) }}>
    <label htmlFor={id}>{label}</label>
    <div className="with-icon"><Search size={15} aria-hidden="true" /><Input id={id} value={text}
      placeholder="City or ZIP" autoComplete="off" onChange={(event) => {
        setText(event.target.value); onChange(null); setMatches([]); setStatus(""); setFocus(true)
      }} /></div>
    {focus && !place && (matches.length > 0 || status) && <div className="place-results">
      {status && <p role="status">{status}</p>}
      {matches.map((match, index) => <button type="button" key={index} onClick={() => {
        onChange(match); setText(match.name); setFocus(false)
      }}>{match.name}</button>)}
    </div>}
  </div>
}
