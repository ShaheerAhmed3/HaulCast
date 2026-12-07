import { expect, test } from "@playwright/test"
import { mockTrip } from "./fixture"

test.beforeEach(async ({ page }) => {
  await page.route("https://tiles.openfreemap.org/styles/positron", route => route.fulfill({
    json: { version: 8, sources: {}, layers: [{ id: "background", type: "background", paint: { "background-color": "#ecede7" } }] },
  }))
})

test("recommendation opens its evidence and scrubbing preserves the arrival forecast", async ({ page }) => {
  const requests = await mockTrip(page)
  await page.goto("/")
  const form = await page.locator("form.trip-form").boundingBox()
  const planButton = await page.getByRole("button", { name: "Plan trip" }).boundingBox()
  expect(form?.height).toBeLessThan(150)
  expect(planButton?.x).toBeGreaterThan(900)
  await page.getByRole("button", { name: "Plan trip" }).click()
  await expect(page.getByText(/25 fewer estimated Severe miles/)).toBeVisible()
  await expect(page.getByRole("button", { name: /Route 2 Recommended/ })).toHaveAttribute("aria-pressed", "true")
  await page.getByRole("button", { name: "Show checkpoint on Route 3" }).click()
  await expect(page.getByRole("combobox", { name: "Checkpoint · Route 3" })).toHaveText("Mile 50")
  await expect(page.getByText("Severe · Snow")).toBeVisible()
  const eta = await page.getByText(/Expected arrival/).innerText()
  const slider = page.getByRole("slider", { name: "Forecast hour" })
  await expect(slider).toHaveAttribute("aria-valuenow", "0")
  await expect.poll(() => requests.filter(path => path.endsWith("/corridor/")).length).toBe(1)
  const callCount = requests.length
  await slider.press("End")
  await expect(slider).toHaveAttribute("aria-valuetext", /^\+48 hours/)
  await expect(page.getByText(eta)).toBeVisible()
  await expect(page.getByText(/25 fewer estimated Severe miles/)).toBeVisible()
  expect(requests).toHaveLength(callCount)
})

test("phone details close to their trigger and keep the selected checkpoint", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockTrip(page)
  await page.goto("/")
  await page.getByRole("button", { name: "Plan trip" }).click()
  const trigger = page.getByRole("button", { name: "Checkpoint details" })
  await expect(page.getByRole("link", { name: "View map" })).toHaveAttribute("href", "#trip-map")
  await trigger.click()
  const sheet = page.getByRole("dialog", { name: "Checkpoint weather" })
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
  await origin.fill("Chic")
  await expect(page.getByRole("option", { name: "Chicago, Illinois" })).toBeVisible()
  await origin.press("ArrowDown")
  await origin.press("Enter")
  await expect(origin).toHaveValue("Chicago, Illinois")
  await page.getByRole("button", { name: "Plan trip" }).click()
  await expect(page.getByText(/25 fewer estimated Severe miles/)).toBeVisible()
})
