import pg from "pg"
import { onTestFinished, describe, expect, it } from "vitest"

import { DemoMode, demoSettings } from "../src/demo-mode.ts"
import { RecordedModel } from "../src/model/client.ts"
import { MODEL } from "../src/model/questions.ts"
import { freshDb, urlOf } from "./support/db.ts"
import { loadedFhir } from "./support/fhir.ts"
import { clock } from "./support/fixtures.ts"

const settings = () => {
  const s = demoSettings({ DEMO_MODE: "1" })
  if (!s) throw new Error("demo mode is off")
  return s
}

async function startDemo(retireAfterMs = 0) {
  const home = await freshDb()
  const time = clock()
  const demo = await DemoMode.start({
    homeUrl: urlOf(home),
    clock: time,
    fhir: loadedFhir(),
    settings: settings(),
    live: null,
    recorded: new RecordedModel(MODEL),
    retireAfterMs,
  })
  onTestFinished(() => demo.close({ dropDemo: true }))
  return { home, demo, time }
}

const exists = async (home: pg.Pool, name: string) =>
  (await home.query("select 1 from pg_database where datname = $1", [name])).rowCount === 1

describe("k6 reset demo", () => {
  it("k6 a fresh demo has the made-up inbox taken in and drafted, and its staff", async () => {
    const { demo } = await startDemo()

    const messages = await demo.db.query<{ n: string; flagged: string }>(
      "select count(*) as n, count(*) filter (where urgency = 'urgent') as flagged from messages",
    )
    const drafts = await demo.db.query<{ source: string }>("select distinct source from drafts")
    const staff = await demo.db.query<{ role: string }>("select role from staff order by role")

    expect(messages.rows[0]).toEqual({ n: "30", flagged: expect.not.stringMatching(/^0$/) as unknown })
    expect(drafts.rows.map((r) => r.source).sort()).toEqual(["model", "template", "urgent-template"])
    expect(staff.rows.map((r) => r.role)).toEqual(["administrator", "clinician", "front-desk"])
  })

  it("k6 a visitor's reset gives a fresh demo, and another within the cooldown is refused with when", async () => {
    const { home, demo, time } = await startDemo()
    const before = demo.database
    await demo.db.query("update messages set status = 'answered'")

    const tooSoon = await demo.reset("visitor")
    time.advance(10 * 60_000)
    const done = await demo.reset("visitor")

    expect(tooSoon).toEqual({ ok: false, nextAt: new Date("2026-11-10T17:10:00Z") })
    expect(done).toEqual({ ok: true })
    expect(demo.database).not.toBe(before)
    expect(await exists(home, before)).toBe(false)
    const open = await demo.db.query("select 1 from messages where status = 'open'")
    expect(open.rowCount).toBe(30)
  })

  it("k6 two visitors resetting at once make one fresh demo", async () => {
    const { home, demo, time } = await startDemo()
    time.advance(10 * 60_000)

    const both = await Promise.all([demo.reset("visitor"), demo.reset("visitor")])
    const resets = await home.query("select 1 from demo_resets")

    expect(both).toEqual([{ ok: true }, { ok: true }])
    expect(resets.rowCount).toBe(2)
  })

  it("k6 two visitors resetting at once within the cooldown are both refused", async () => {
    const { demo } = await startDemo()
    const before = demo.database

    const both = await Promise.all([demo.reset("visitor"), demo.reset("visitor")])

    expect(both.map((r) => r.ok)).toEqual([false, false])
    expect(demo.database).toBe(before)
  })

  it("k6 a reset runs by itself once each night, by the Clock", async () => {
    const { demo, time } = await startDemo()
    const first = demo.database

    const sameDay = await demo.nightly()
    time.advance(15 * 3_600_000 + 30 * 60_000) // 08:30 UTC the next day
    const nextMorning = await demo.nightly()
    const second = demo.database
    const again = await demo.nightly()

    expect(sameDay).toBe(false)
    expect(nextMorning).toBe(true)
    expect(second).not.toBe(first)
    expect(again).toBe(false)
  })

  it("k6 a restarted server keeps the demo it had", async () => {
    const { home, demo, time } = await startDemo()
    const again = await DemoMode.start({
      homeUrl: urlOf(home),
      clock: time,
      fhir: loadedFhir(),
      settings: settings(),
      live: null,
      recorded: new RecordedModel(MODEL),
      retireAfterMs: 0,
    })
    const database = again.database
    await again.close({ dropDemo: false })

    expect(database).toBe(demo.database)
  })
})

describe("k7 a reset never changes the activity log", () => {
  it("k7 the old demo stays open a moment for requests under way, then is dropped whole", async () => {
    const { home, demo, time } = await startDemo(300)
    const old = demo.database
    const oldDb = demo.db
    time.advance(10 * 60_000)

    await demo.reset("visitor")
    const underWay = await oldDb.query("select count(*) as n from messages")
    await demo.retired()

    expect(underWay.rows[0]).toEqual({ n: "30" })
    expect(await exists(home, old)).toBe(false)
  })

  it("k7 a demo drops only the databases its resets made", async () => {
    const home = await freshDb()
    const name = `${new URL(urlOf(home)).pathname.slice(1)}_demo_kept`
    await home.query(`create database ${name}`)
    onTestFinished(async () => {
      await home.query(`drop database if exists ${name} with (force)`)
    })

    const demo = await DemoMode.start({
      homeUrl: urlOf(home),
      clock: clock(),
      fhir: loadedFhir(),
      settings: settings(),
      live: null,
      recorded: new RecordedModel(MODEL),
    })
    await demo.close({ dropDemo: true })

    expect(await exists(home, name)).toBe(true)
  })

  it("k7 a reset starts a new database whose log refuses changes, and drops the old one whole", async () => {
    const { home, demo, time } = await startDemo()
    const old = demo.database
    time.advance(11 * 60_000)

    await demo.reset("visitor")

    expect(await exists(home, old)).toBe(false)
    const logged = await demo.db.query("select 1 from audit_events")
    expect(logged.rowCount).toBeGreaterThan(30)
    await expect(demo.db.query("update audit_events set actor = 'someone else'")).rejects.toThrow(
      /append-only/,
    )
    await expect(demo.db.query("delete from audit_events")).rejects.toThrow(/append-only/)
  })
})
