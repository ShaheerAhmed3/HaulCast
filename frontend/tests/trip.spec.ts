import { expect, test } from "@playwright/test"
import { mockTrip } from "./fixture"

test.beforeEach(async ({ page }) => {
  await page.route("https://api.fontshare.com/v2/css?**", route => route.fulfill({ contentType: "text/css", body: "" }))
  await page.route("https://tiles.openfreemap.org/styles/*", route => route.fulfill({
    json: { version: 8, sources: {}, layers: [{ id: "background", type: "background", paint: { "background-color": "#ecede7" } }] },
  }))
})

test("recommendation opens its evidence and scrubbing preserves the arrival forecast", async ({ page }) => {
  const requests = await mockTrip(page)
  await page.goto("/")
  await expect(page.getByRole("heading", { name: "Plan a Trip" })).toBeVisible()
  const form = await page.locator("form.trip-form").boundingBox()
  const map = await page.getByRole("region", { name: "Corridor Forecast" }).boundingBox()
  expect(form!.x + form!.width).toBeLessThan(map!.x)
  await page.getByRole("button", { name: "Plan Trip" }).click()
  await expect(page.getByText(/25 fewer estimated Severe miles/)).toBeVisible()
  await expect(page.getByRole("button", { name: /Route 2 Recommended/ })).toHaveAttribute("aria-pressed", "true")
  expect(await page.locator(".route-card.selected").evaluate(card => getComputedStyle(card).animationName))
    .toBe("route-border-sweep")
  await page.getByRole("button", { name: "Show Checkpoint on Route 3" }).click()
  await expect(page.getByRole("combobox", { name: "Checkpoint · Route 3" })).toHaveText("Mile 50")
  await expect(page.getByText("Severe · Snow")).toBeVisible()
  const exposure = page.getByRole("region", { name: "Estimated Route Exposure" })
  const segment = exposure.getByRole("button", { name: "Miles 12.5–37.5 · Severe" })
  await segment.click()
  await expect(segment).toHaveAttribute("aria-pressed", "true")
  await expect(page.getByRole("combobox", { name: "Checkpoint · Route 3" })).toHaveText("Mile 25")
  const eta = await page.getByText(/Expected Arrival/).innerText()
  const slider = page.getByRole("slider", { name: "Forecast Hour" })
  await expect(slider).toHaveAttribute("aria-valuenow", "0")
  await expect.poll(() => requests.filter(path => path.endsWith("/corridor/")).length).toBe(1)
  const play = page.getByRole("button", { name: "Play Forecast" })
  await expect(play).toBeEnabled()
  const callCount = requests.length
  await slider.scrollIntoViewIfNeeded()
  const thumb = (await slider.boundingBox())!
  const track = (await page.locator(".forecast-slider [data-slot=slider-track]").boundingBox())!
  expect(thumb.width).toBe(3)
  expect(track.height).toBe(40)
  await page.mouse.move(thumb.x + thumb.width / 2, thumb.y + thumb.height / 2)
  await page.mouse.down()
  await page.mouse.move(track.x + track.width / 2, track.y + track.height / 2, { steps: 6 })
  await page.mouse.up()
  await expect(slider).toHaveAttribute("aria-valuenow", "24")
  await page.getByRole("button", { name: "Next Forecast Hour" }).click()
  await expect(slider).toHaveAttribute("aria-valuenow", "25")
  await play.click()
  await expect(slider).not.toHaveAttribute("aria-valuenow", "25")
  await page.getByRole("button", { name: "Pause Forecast" }).click()
  await expect(play).toBeVisible()
  await slider.press("End")
  await expect(slider).toHaveAttribute("aria-valuetext", /^\+48 hours/)
  await expect(page.getByText(eta)).toBeVisible()
  await expect(segment).toHaveAttribute("aria-pressed", "true")
  await expect(page.getByText(/25 fewer estimated Severe miles/)).toBeVisible()
  expect(requests).toHaveLength(callCount)
})

test("the desktop workspace rearranges when routes arrive and stays arranged on replan", async ({ page }) => {
  await mockTrip(page)
  let releaseRoutes!: () => void
  const pending = new Promise<void>(resolve => { releaseRoutes = resolve })
  await page.route("**/api/trips/", async route => {
    await pending
    await route.fallback()
  })
  await page.goto("/")
  const planner = page.getByRole("region", { name: "Plan a Trip" })
  const comparison = page.getByRole("region", { name: "Trip Results" })
  const map = page.getByRole("region", { name: "Corridor Forecast" })
  const canvas = page.locator(".maplibregl-canvas")
  await expect(canvas).toBeVisible()
  const originalCanvas = await canvas.elementHandle()
  const originalForm = (await planner.boundingBox())!
  const originalMap = (await map.boundingBox())!
  expect(originalForm.x + originalForm.width).toBeLessThan(originalMap.x)
  await page.getByRole("button", { name: "Plan Trip" }).click()
  await expect(page.getByRole("button", { name: "Finding Routes…" })).toBeVisible()
  await expect(page.locator(".workspace")).not.toHaveClass(/results-layout/)
  releaseRoutes()
  await expect(page.locator(".workspace")).toHaveClass(/results-layout/)
  await expect.poll(async () => {
    const form = (await planner.boundingBox())!
    const left = (await comparison.boundingBox())!
    const right = (await map.boundingBox())!
    return Math.abs(left.y - right.y) < 1 && form.y + form.height < left.y
      && form.x + form.width - (right.x + right.width) > -1
  }).toBe(true)
  const from = (await page.getByRole("combobox", { name: "From" }).boundingBox())!
  const to = (await page.getByRole("combobox", { name: "To" }).boundingBox())!
  expect(Math.abs(from.y - to.y)).toBeLessThan(1)
  expect(await originalCanvas!.evaluate(node => node.isConnected)).toBe(true)

  await page.getByRole("textbox", { name: "Cargo Weight" }).fill("40000")
  await page.getByRole("button", { name: "Plan Trip" }).click()
  await expect(page.locator(".workspace")).toHaveClass(/results-layout/)
  await expect(page.getByRole("heading", { name: "Estimated Exposure" })).toBeVisible()
})

test("route details survive independent weather failures and retries", async ({ page }) => {
  const requests = await mockTrip(page)
  let checkpointAttempts = 0
  let corridorAttempts = 0
  await page.route("**/api/trips/demo/checkpoints/", route => ++checkpointAttempts === 1
    ? route.fulfill({ status: 502, json: { error: "Checkpoint forecast unavailable." } }) : route.fallback())
  await page.route("**/api/trips/demo/corridor/", route => ++corridorAttempts === 1
    ? route.fulfill({ status: 502, json: { error: "Corridor forecast unavailable." } }) : route.fallback())
  await page.goto("/")
  await page.getByRole("button", { name: "Plan Trip" }).click()
  const comparison = page.getByRole("region", { name: "Trip Results" })
  const selected = comparison.getByRole("button", { name: /^Route 3/ })
  await selected.click()
  await expect(selected).toHaveAttribute("aria-pressed", "true")
  await expect(comparison.getByText(/Weather Evaluation Unavailable/)).toBeVisible()
  await page.getByRole("button", { name: "Retry Checkpoint Weather" }).click()
  await expect(comparison.getByText("< 0.01 in/hr")).toBeVisible()
  await expect(selected).toHaveAttribute("aria-pressed", "true")
  await expect(comparison.getByRole("button", { name: /Route 2 Recommended/ })).toBeVisible()
  const slider = page.getByRole("slider", { name: "Forecast Hour" })
  await expect(slider).toBeDisabled()
  await page.getByRole("button", { name: "Retry Weather Map" }).click()
  await expect(slider).toBeEnabled()
  expect(requests.filter(path => path === "/api/trips/")).toHaveLength(1)
  await page.getByRole("textbox", { name: "Cargo Weight" }).fill("40000")
  await expect(page.getByText(/Changes Not Applied/)).toBeVisible()
  await expect(comparison.getByText(/30,001 lb/)).toBeVisible()
})

test("the picker submits origin-local time and cargo stays an exact number of pounds", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-07T23:30:00Z"))
  await mockTrip(page)
  await page.goto("/")
  const departure = page.getByRole("button", { name: /Departure.*Origin Time/ })
  await departure.click()
  const picker = page.getByRole("dialog", { name: "Choose Departure" })
  await expect(picker.getByText("Central Time")).toBeVisible()
  await picker.getByRole("button", { name: /December 8/ }).click()
  await picker.getByRole("combobox", { name: "Hour" }).click()
  await page.getByRole("option", { name: "8", exact: true }).click()
  await picker.getByRole("combobox", { name: "Minute" }).click()
  await page.getByRole("option", { name: "37", exact: true }).click()
  await picker.getByRole("combobox", { name: "AM / PM" }).click()
  await page.getByRole("option", { name: "AM", exact: true }).click()
  await picker.getByRole("button", { name: "Set Departure" }).click()
  await expect(departure).toHaveText("Dec 8, 8:37 AM")
  await expect(departure).toBeFocused()

  const cargo = page.getByRole("textbox", { name: "Cargo Weight" })
  await expect(cargo).toHaveValue("35,000")
  await cargo.fill("30000.5")
  await page.getByRole("button", { name: "Plan Trip" }).click()
  await expect(page.getByText("Enter a whole cargo weight from 1 to 200,000 lb.")).toBeVisible()
  await expect(cargo).toBeFocused()
  await cargo.fill("30001")
  await cargo.press("Tab")
  await expect(cargo).toHaveValue("30,001")
  const request = page.waitForRequest(req => req.url().endsWith("/api/trips/") && req.method() === "POST")
  await page.getByRole("button", { name: "Plan Trip" }).click()
  expect((await request).postDataJSON()).toMatchObject({ departure: "2026-12-08T08:37", load: 30001 })
})

test("the departure picker fits a short window and its calendar scrolls", async ({ page }) => {
  await page.setViewportSize({ width: 1150, height: 360 })
  await page.clock.setFixedTime(new Date("2026-12-07T23:30:00Z"))
  await mockTrip(page)
  await page.goto("/")
  const departure = page.getByRole("button", { name: /Departure.*Origin Time/ })
  await departure.click()
  const picker = page.getByRole("dialog", { name: "Choose Departure" })
  const calendar = picker.locator(".departure-calendar")
  const apply = picker.getByRole("button", { name: "Set Departure" })
  await expect(picker).toHaveAttribute("data-slot", "dialog-content")
  await expect(apply).toBeInViewport({ ratio: 1 })
  await expect(picker).toBeInViewport({ ratio: 1 })
  const scrollOffset = await calendar.evaluate(element => element.scrollTop)
  await calendar.hover()
  await page.mouse.wheel(0, 180)
  await expect.poll(() => calendar.evaluate(element => element.scrollTop)).toBeGreaterThan(scrollOffset)
  await picker.getByRole("button", { name: /December 19/ }).click()
  await picker.getByRole("combobox", { name: "Minute" }).click()
  await page.getByRole("option", { name: "52", exact: true }).click()
  await apply.click()
  await expect(departure).toHaveText("Dec 19, 6:52 PM")
  await expect(departure).toBeFocused()
})

test("phone details close to their trigger and keep the selected checkpoint", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await mockTrip(page)
  await page.goto("/")
  await page.getByRole("button", { name: "Plan Trip" }).click()
  const selectedCard = page.locator(".route-card.selected")
  await expect(selectedCard).toBeVisible()
  expect(await selectedCard.evaluate(card => getComputedStyle(card).animationName)).toBe("none")
  const trigger = page.getByRole("button", { name: "Checkpoint Details" })
  await expect(page.getByRole("link", { name: "View Map" })).toHaveAttribute("href", "#trip-map")
  await trigger.click()
  const sheet = page.getByRole("dialog", { name: "Checkpoint Weather" })
  const checkpoint = sheet.getByRole("combobox", { name: /Checkpoint · Route/ })
  await checkpoint.click()
  await page.getByRole("option", { name: "Mile 50" }).click()
  await sheet.getByRole("button", { name: "Close" }).click()
  await expect(trigger).toBeFocused()
  await trigger.click()
  await expect(checkpoint).toHaveText("Mile 50")
})

test("city search accepts a keyboard selection from provider results", async ({ page }) => {
  await mockTrip(page)
  await page.goto("/")
  const origin = page.getByRole("combobox", { name: "From" })
  await page.keyboard.press("Tab")
  await expect(page.getByRole("link", { name: "Skip to Trip Planner" })).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(page.getByRole("button", { name: "Switch to Light Mode" })).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(origin).toBeFocused()
  const focusStyles = () => origin.evaluate(input => {
    const control = getComputedStyle(input)
    const group = getComputedStyle(input.closest('[data-slot="input-group"]')!)
    return { innerOutline: control.outlineStyle, innerShadow: control.boxShadow, outerShadow: group.boxShadow }
  })
  const keyboard = await focusStyles()
  expect(keyboard).toEqual({ innerOutline: "none", innerShadow: "none", outerShadow: "rgb(250, 250, 255) 0px 0px 0px 1px" })
  await page.getByRole("heading", { name: "Plan a Trip" }).click()
  await origin.click()
  expect(await focusStyles()).toEqual(keyboard)
  await origin.fill("Chic")
  await expect(page.getByRole("option", { name: "Chicago, Illinois" })).toBeVisible()
  await origin.press("ArrowDown")
  await origin.press("Enter")
  await expect(origin).toHaveValue("Chicago, Illinois")
  await page.getByRole("button", { name: "Plan Trip" }).click()
  await expect(page.getByText(/25 fewer estimated Severe miles/)).toBeVisible()
})

test("changing theme switches the basemap and preserves the trip and forecast hour", async ({ page }) => {
  const requests = await mockTrip(page)
  await page.goto("/")
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark")
  await page.getByRole("button", { name: "Plan Trip" }).click()
  const slider = page.getByRole("slider", { name: "Forecast Hour" })
  await page.getByRole("button", { name: "+24 h", exact: true }).click()
  const selected = page.getByRole("button", { name: /Route 2 Recommended/ })
  await expect(selected).toHaveAttribute("aria-pressed", "true")
  const callCount = requests.length
  await Promise.all([
    page.waitForResponse(response => response.url().endsWith("/styles/positron")),
    page.getByRole("button", { name: "Switch to Light Mode" }).click(),
  ])
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light")
  await expect(page.locator("html")).toHaveCSS("background-color", "rgb(236, 235, 228)")
  await expect(page.getByRole("button", { name: "Zoom In" })).toBeEnabled()
  await expect(selected).toHaveAttribute("aria-pressed", "true")
  await expect(slider).toHaveAttribute("aria-valuenow", "24")
  expect(requests).toHaveLength(callCount)

  await page.reload()
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light")
  await Promise.all([
    page.waitForResponse(response => response.url().endsWith("/styles/dark")),
    page.getByRole("button", { name: "Switch to Dark Mode" }).click(),
  ])
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark")
})
