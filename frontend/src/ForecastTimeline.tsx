import { useEffect, useState, type ReactNode } from "react"
import { NavArrowLeft, NavArrowRight, Pause, Play } from "iconoir-react"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { colors, levels, localTime } from "./api"

const endHour = 48
const jumps = [0, 12, 24, 36, endHour]

export function ForecastTimeline({ hour, onHourChange, departure, zone, available, firstUnavailableHour, children }: {
  hour: number
  onHourChange: (hour: number) => void
  departure?: string
  zone?: string
  available: boolean
  firstUnavailableHour?: number | null
  children?: ReactNode
}) {
  const [playing, setPlaying] = useState(false)
  const lastPlayableHour = firstUnavailableHour == null ? endHour : firstUnavailableHour - 1
  const isPlaying = playing && available && hour < lastPlayableHour
  const forecastLabel = departure && zone ? localTime(Date.parse(departure) + hour * 3_600_000, zone) : "Departure to +48 h"

  useEffect(() => {
    if (!isPlaying) return
    const timer = window.setTimeout(() => {
      const next = hour + 1
      if (next >= lastPlayableHour) setPlaying(false)
      onHourChange(next)
    }, 400)
    return () => window.clearTimeout(timer)
  }, [hour, isPlaying, lastPlayableHour, onHourChange])

  function seek(next: number) {
    setPlaying(false)
    onHourChange(next)
  }

  function togglePlayback() {
    if (isPlaying) {
      setPlaying(false)
      return
    }
    if (hour >= lastPlayableHour) onHourChange(0)
    setPlaying(true)
  }

  return <div className="timeline">
    <div className="timeline-console">
      <div className="timeline-header">
        <div>
          <h3>Forecast timeline</h3>
          <div className="forecast-readout">
            <output aria-live="off">{forecastLabel}</output>
            {departure && <span className="elapsed-hour">+{hour} h</span>}
          </div>
        </div>
        <div className="timeline-transport" role="group" aria-label="Forecast playback">
          <Button type="button" size="icon" variant="ghost" className="hour-step" aria-label="Previous forecast hour"
            disabled={!available || hour === 0} onClick={() => seek(hour - 1)}><NavArrowLeft /></Button>
          <Button type="button" size="icon" className="forecast-play" aria-label={isPlaying ? "Pause forecast" : "Play forecast"}
            disabled={!available || lastPlayableHour <= 0} onClick={togglePlayback}>
            {isPlaying ? <Pause /> : <Play />}
          </Button>
          <Button type="button" size="icon" variant="ghost" className="hour-step" aria-label="Next forecast hour"
            disabled={!available || hour === endHour} onClick={() => seek(hour + 1)}><NavArrowRight /></Button>
        </div>
      </div>
      <div className="forecast-ruler">
        <div className="forecast-ticks" aria-hidden="true">
          {Array.from({ length: endHour + 1 }, (_, tick) => <i key={tick} data-major={tick % 6 === 0} />)}
        </div>
        <Slider min={0} max={endHour} step={1} value={[hour]} disabled={!available}
          thumbLabel="Forecast hour" thumbValueText={`+${hour} hours · ${forecastLabel}`}
          className="forecast-slider" onValueChange={([next]) => seek(next)} />
        <div className="forecast-jumps" role="group" aria-label="Jump to forecast hour">
          {jumps.map(tick => <Button type="button" key={tick} size="sm" variant="ghost" disabled={!available}
            aria-pressed={hour === tick} onClick={() => seek(tick)}>
            {tick === 0 ? "Departure" : `+${tick} h`}
          </Button>)}
        </div>
      </div>
      <ul className="legend" aria-label="Weather risk legend">{levels.map((name, i) =>
        <li key={name}><span className={`swatch${i === 5 ? " unavailable" : ""}`} style={{ backgroundColor: colors[i] }} />{name}</li>)}</ul>
    </div>
    {children && <div className="forecast-notes">{children}</div>}
  </div>
}
