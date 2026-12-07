import { useEffect, useId, useState } from "react"
import { api, type Place } from "./api"
import { Label } from "@/components/ui/label"
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox"

export function PlaceField({ label, place, onChange }: {
  label: string; place: Place | null; onChange: (place: Place | null) => void
}) {
  const id = useId()
  const [text, setText] = useState(place?.name ?? "")
  const [matches, setMatches] = useState<Place[]>([])
  const [status, setStatus] = useState("")
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (place || !open || text.trim().length < 2) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setStatus("Searching…")
      try {
        const { places } = await api<{ places: Place[] }>(`/api/places/?q=${encodeURIComponent(text.trim())}`,
          { signal: controller.signal })
        if (controller.signal.aborted) return
        setMatches(places)
        setStatus("No matching places")
      } catch (error) {
        if (!controller.signal.aborted) setStatus((error as Error).message)
      }
    }, 250)
    return () => { clearTimeout(timer); controller.abort() }
  }, [text, place, open])

  return <div className="place-field">
    <Label htmlFor={id}>{label}</Label>
    <Combobox items={matches} value={place} inputValue={text} open={open} onOpenChange={setOpen}
      filter={null} itemToStringLabel={item => item.name}
      isItemEqualToValue={(item, value) => item.lat === value.lat && item.lon === value.lon}
      onInputValueChange={(value, event) => {
        setText(value)
        if (event.reason !== "input-change") return
        if (place) onChange(null)
        setMatches([])
        setStatus("")
        setOpen(value.trim().length >= 2)
      }}
      onValueChange={place => {
        onChange(place)
        if (place) setText(place.name)
      }}>
      <ComboboxInput id={id} className="trip-input" placeholder="City or ZIP" autoComplete="off" showTrigger={false} />
      {text.trim().length >= 2 && !place && <ComboboxContent>
        <ComboboxEmpty role="status">{status || "Searching…"}</ComboboxEmpty>
        <ComboboxList>
          {(match: Place) => <ComboboxItem value={match} key={`${match.lat},${match.lon}`}>{match.name}</ComboboxItem>}
        </ComboboxList>
      </ComboboxContent>}
    </Combobox>
  </div>
}
