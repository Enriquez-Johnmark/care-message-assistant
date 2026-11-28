import { describe, expect, it } from "vitest"

import { demoMailer, demoSettings } from "../src/demo-mode.ts"
import { MailpitMailer } from "../src/mail.ts"

describe("k1 demo mode is off by default", () => {
  it("k1 demo mode is off unless DEMO_MODE=1", () => {
    expect(demoSettings({})).toBeUndefined()
    expect(demoSettings({ DEMO_MODE: "0" })).toBeUndefined()
    expect(demoSettings({ DEMO_MODE: "true" })).toBeUndefined()
    expect(demoSettings({ DEMO_MODE: "1" })).toMatchObject({
      dailyModelCalls: 200,
      dailyMessages: 300,
      cooldownMinutes: 10,
      nightlyResetUtcHour: 8,
    })
  })

  it("k1 the demo's limits are settings", () => {
    expect(
      demoSettings({
        DEMO_MODE: "1",
        DEMO_DAILY_MODEL_CALLS: "5",
        DEMO_DAILY_MESSAGES: "7",
        DEMO_RESET_COOLDOWN_MINUTES: "0",
        DEMO_NIGHTLY_RESET_UTC_HOUR: "23",
      }),
    ).toMatchObject({ dailyModelCalls: 5, dailyMessages: 7, cooldownMinutes: 0, nightlyResetUtcHour: 23 })
    expect(() => demoSettings({ DEMO_MODE: "1", DEMO_DAILY_MODEL_CALLS: "lots" })).toThrow()
    expect(() => demoSettings({ DEMO_MODE: "1", DEMO_NIGHTLY_RESET_UTC_HOUR: "24" })).toThrow()
  })
})

describe("k3 a demo never emails a real person", () => {
  it("k3 demo mode starts with mail going to Mailpit on this computer or the private network", () => {
    for (const url of [
      "http://127.0.0.1:8025",
      "http://localhost:8025",
      "http://[::1]:8025",
      "http://mailpit:8025",
    ]) {
      const settings = demoSettings({ DEMO_MODE: "1", MAILPIT_URL: url })
      expect(settings?.mailpitUrl, url).toBe(url)
      expect(settings && demoMailer(settings), url).toBeInstanceOf(MailpitMailer)
    }
  })

  it("k3 with no Mailpit set, demo mode sends no mail at all", async () => {
    const settings = demoSettings({ DEMO_MODE: "1" })
    expect(settings?.mailpitUrl).toBeUndefined()
    const mailer = settings && demoMailer(settings)
    expect(mailer).not.toBeInstanceOf(MailpitMailer)
    await expect(mailer?.send("maria.delgado@example.test", "x", "y")).resolves.toBeUndefined()
  })

  it("k3 demo mode refuses to start if mail would go anywhere else", () => {
    for (const url of [
      "https://mail.example.com",
      "http://203.0.113.7:8025",
      "smtp://mailpit:25",
      "nonsense",
    ]) {
      expect(() => demoSettings({ DEMO_MODE: "1", MAILPIT_URL: url }), url).toThrow(/mail/i)
    }
  })
})
