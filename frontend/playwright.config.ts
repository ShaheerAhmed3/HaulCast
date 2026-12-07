import { defineConfig } from "@playwright/test"

const origin = process.env.HAULCAST_TEST_URL

export default defineConfig({
  testDir: "./tests",
  use: {
    baseURL: origin ?? "http://127.0.0.1:4173",
    channel: process.env.HAULCAST_BROWSER,
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: process.env.HAULCAST_PROFILE ? 2 : 1,
  },
  webServer: origin ? undefined : {
    command: "npm run preview -- --host 127.0.0.1 --strictPort",
    url: "http://127.0.0.1:4173",
  },
})
