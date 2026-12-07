import { useId, useRef, useState } from "react"
import { Calendar as CalendarIcon } from "iconoir-react"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

const hourMs = 3_600_000
const hours = Array.from({ length: 12 }, (_, index) => String(index + 1))
const minutes = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, "0"))
const departureLabel = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC",
})

export function originDateTime(zone: string, timestamp: number) {
  const format = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, year: "numeric", month: "2-digit",
    day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
  return format.format(timestamp).replace(" ", "T")
}

function calendarDate(value: string) {
  return new Date(`${value.slice(0, 10)}T12:00:00`)
}

function dateKey(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${date.getFullYear()}-${month}-${day}`
}

function TimeSelect({ label, value, options, onChange }: {
  label: string; value: string; options: string[]; onChange: (value: string) => void
}) {
  const id = useId()
  return <div>
    <Label htmlFor={id}>{label}</Label>
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} className="trip-input"><SelectValue /></SelectTrigger>
      <SelectContent>{options.map(option => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent>
    </Select>
  </div>
}

export function DepartureField({ value, zone, onChange }: {
  value: string; zone: string; onChange: (value: string) => void
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const [presentation, setPresentation] = useState<"popover" | "dialog" | null>(null)
  const [draft, setDraft] = useState(value)
  const [day, clock] = draft.split("T")
  const [hourText, minute] = clock.split(":")
  const hour = Number(hourText)
  const period = hour >= 12 ? "PM" : "AM"
  const now = Date.now()
  const today = calendarDate(originDateTime(zone, now))
  const lastDay = calendarDate(originDateTime(zone, now + 12 * 24 * hourMs))
  const selected = calendarDate(draft)
  const inRange = selected >= today && selected <= lastDay
  const zoneLabel = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longGeneric" })
    .formatToParts(now).find(part => part.type === "timeZoneName")?.value ?? zone

  function setTime(nextHour: number, nextMinute: string) {
    setDraft(`${day}T${String(nextHour).padStart(2, "0")}:${nextMinute}`)
  }

  function openPicker() {
    if (!trigger.current) return
    const bounds = trigger.current.getBoundingClientRect()
    const visibleTop = window.visualViewport?.offsetTop ?? 0
    const visibleBottom = visibleTop + (window.visualViewport?.height ?? window.innerHeight)
    const availableSpace = Math.max(bounds.top - visibleTop, visibleBottom - bounds.bottom)
    setDraft(value)
    setPresentation(availableSpace < 340 ? "dialog" : "popover")
  }

  function closePicker() { setPresentation(null) }

  function restoreFocus(event: Event) {
    event.preventDefault()
    trigger.current?.focus({ preventScroll: true })
  }

  const picker = <>
    <div className="departure-calendar">
      <Calendar mode="single" required autoFocus selected={selected} today={today}
        defaultMonth={inRange ? selected : today} startMonth={today} endMonth={lastDay}
        disabled={{ before: today, after: lastDay }}
        onSelect={date => { if (date) setDraft(`${dateKey(date)}T${clock}`) }} />
    </div>
    <div className="departure-time">
      <p className="departure-zone">{zoneLabel}</p>
      <div className="departure-clock">
        <TimeSelect label="Hour" value={String(hour % 12 || 12)} options={hours}
          onChange={next => setTime(Number(next) % 12 + (period === "PM" ? 12 : 0), minute)} />
        <TimeSelect label="Minute" value={minute} options={minutes} onChange={next => setTime(hour, next)} />
        <TimeSelect label="AM / PM" value={period} options={["AM", "PM"]}
          onChange={next => setTime(hour % 12 + (next === "PM" ? 12 : 0), minute)} />
      </div>
      <div className="departure-actions">
        <Button type="button" variant="ghost" size="sm" onClick={closePicker}>Cancel</Button>
        <Button type="button" size="sm" disabled={!inRange}
          onClick={() => { onChange(draft); closePicker() }}>Set Departure</Button>
      </div>
    </div>
  </>

  return <>
    <Label htmlFor="departure">Departure <span>· Origin Time</span></Label>
    <Popover open={presentation === "popover"} onOpenChange={next => next ? openPicker() : closePicker()}>
      <PopoverTrigger asChild>
        <Button ref={trigger} type="button" id="departure" variant="outline" className="trip-input departure-trigger"
          aria-describedby="departure-value">
          <span id="departure-value">{departureLabel.format(new Date(`${value}Z`))}</span>
          <CalendarIcon aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={8} collisionPadding={12} className="departure-picker departure-popover motion-reduce:animate-none"
        aria-label="Choose Departure" onOpenAutoFocus={event => event.preventDefault()}>
        {picker}
      </PopoverContent>
    </Popover>
    <Dialog open={presentation === "dialog"} onOpenChange={closePicker}>
      <DialogContent showCloseButton={false} aria-describedby={undefined}
        className="departure-picker departure-dialog motion-reduce:animate-none"
        onOpenAutoFocus={event => event.preventDefault()} onCloseAutoFocus={restoreFocus}>
        <DialogTitle className="sr-only">Choose Departure</DialogTitle>
        {picker}
      </DialogContent>
    </Dialog>
  </>
}
