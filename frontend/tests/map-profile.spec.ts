import { expect, test } from "@playwright/test"
import { mockTrip } from "./fixture"

test("measure map panning @profile", async ({ page }) => {
  test.skip(!process.env.HAULCAST_PROFILE, "Run explicitly to profile live basemap rendering.")
  test.setTimeout(120_000)
  const requests = await mockTrip(page)
  await page.goto("/")
  const canvas = page.locator("canvas.maplibregl-canvas")
  await expect(canvas).toBeVisible()
  await expect(page.getByRole("link", { name: "OpenFreeMap" })).toBeAttached({ timeout: 20_000 })
  await canvas.scrollIntoViewIfNeeded()
  const box = (await canvas.boundingBox())!
  console.log("Pixel ratio and canvas backing size", await canvas.evaluate((element: HTMLCanvasElement) => ({
    device: window.devicePixelRatio,
    canvas: [element.width, element.height],
    layout: [element.clientWidth, element.clientHeight],
  })))

  async function pan() {
    const start = requests.length
    const frames = page.evaluate(() => new Promise<number[]>(resolve => {
      const intervals: number[] = []
      let first: number | undefined
      let previous: number
      function frame(now: number) {
        if (first === undefined) first = now
        else intervals.push(now - previous)
        previous = now
        if (now - first >= 5000) resolve(intervals)
        else requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    }))
    for (const direction of [1, -1, 1]) {
      await page.mouse.move(box.x + box.width * (direction > 0 ? .4 : .6), box.y + box.height * .49)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width * (direction > 0 ? .6 : .4), box.y + box.height * .51, { steps: 25 })
      await page.mouse.up()
    }
    const sorted = (await frames).sort((a, b) => a - b)
    expect(requests.slice(start)).toEqual([])
    return [sorted[Math.floor(sorted.length / 2)], sorted[Math.floor(sorted.length * .95)], sorted.at(-1)]
  }

  console.log("Basemap rAF interval ms [median, p95, max]", await pan())
  await page.getByRole("button", { name: "Plan Trip" }).click()
  await expect(page.getByRole("slider")).toBeVisible()
  await expect(page.getByRole("slider")).not.toHaveAttribute("data-disabled", "")
  await expect(page.getByRole("slider")).not.toBeDisabled()
  await canvas.scrollIntoViewIfNeeded()
  Object.assign(box, await canvas.boundingBox())
  for (let attempt = 0; attempt < 3; attempt++) {
    console.log("Full corridor rAF interval ms [median, p95, max]", await pan())
  }
})
