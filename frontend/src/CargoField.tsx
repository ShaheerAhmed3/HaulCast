import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"

const cargoMessage = "Enter a whole cargo weight from 1 to 200,000 lb."
const formatWeight = new Intl.NumberFormat("en-US")

export function parseCargoWeight(value: string): number | null {
  const trimmed = value.trim()
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(trimmed)) return null
  const pounds = Number(trimmed.replaceAll(",", ""))
  return pounds >= 1 && pounds <= 200_000 ? pounds : null
}

export function CargoField({ value, onChange, invalid }: {
  value: string; onChange: (value: string) => void; invalid: boolean
}) {
  return <>
    <Label htmlFor="load">Cargo Weight</Label>
    <InputGroup className="trip-input cargo-input">
      <InputGroupInput id="load" type="text" inputMode="numeric" autoComplete="off"
        value={value} aria-required="true" aria-invalid={invalid}
        aria-describedby={invalid ? "cargo-unit cargo-error" : "cargo-unit"}
        onChange={event => onChange(event.target.value)}
        onBlur={() => {
          const pounds = parseCargoWeight(value)
          if (pounds !== null) onChange(formatWeight.format(pounds))
        }} />
      <InputGroupAddon align="inline-end"><InputGroupText id="cargo-unit">lb</InputGroupText></InputGroupAddon>
    </InputGroup>
    {invalid && <p className="cargo-error" id="cargo-error" role="alert">{cargoMessage}</p>}
  </>
}
