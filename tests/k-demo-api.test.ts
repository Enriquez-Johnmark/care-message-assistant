import { describe, expect, it } from "vitest"

import { api, call, logIn } from "./support/api.ts"
import { freshDb } from "./support/db.ts"
import { demoApi } from "./support/demo.ts"
import { clock } from "./support/fixtures.ts"
import { addStaff } from "./support/staff.ts"

const DEMO_ROUTES = [
  ["GET", "/api/demo"],
  ["POST", "/api/demo/enter"],
  ["POST", "/api/demo/reset"],
  ["POST", "/api/demo/try"],
] as const

describe("k1 outside demo mode", () => {
  it("k1 without demo mode no demo route exists and the emailed-link login is unchanged", async () => {
    const db = await freshDb()
    const { clinician } = await addStaff(db)
    const { app, mail } = api(db, clock())

    for (const [method, url] of DEMO_ROUTES) {
      const answer = await call(app, method, url, method === "POST" ? { body: { as: "clinician" } } : {})
      expect(answer.status, url).toBe(404)
    }
    const cookie = await logIn(app, mail, clinician.email)
    expect((await call(app, "GET", "/api/me", { cookie })).body).toMatchObject({ role: "clinician" })
  })
})

describe("k2 the demo accounts", () => {
  it("k2 the demo lists each account, and each is entered in one click", async () => {
    const { app } = await demoApi()

    const demo = await call(app, "GET", "/api/demo")
    const entered = []
    for (const as of ["clinician", "front-desk", "administrator", "patient"]) {
      const enter = await call(app, "POST", "/api/demo/enter", { body: { as } })
      entered.push((await call(app, "GET", "/api/me", { cookie: enter.cookie ?? "" })).body)
    }

    expect(demo.status).toBe(200)
    expect((demo.body as { accounts: { as: string; name: string }[] }).accounts).toEqual([
      { as: "clinician", name: "Dr. Example Lee" },
      { as: "front-desk", name: "Example Front Desk" },
      { as: "administrator", name: "Example Administrator" },
      { as: "patient", name: "Maria Delgado" },
    ])
    expect(demo.body).toMatchObject({ live: false, dailyModelCalls: 200, cooldownMinutes: 10 })
    expect(entered).toEqual([
      expect.objectContaining({ who: "staff", role: "clinician" }),
      expect.objectContaining({ who: "staff", role: "front-desk" }),
      expect.objectContaining({ who: "staff", role: "administrator" }),
      { who: "patient", name: "Maria Delgado" },
    ])
  })

  it("k2 entering is logged as a demo login, and nothing is emailed", async () => {
    const { app, demo, mail } = await demoApi()

    await call(app, "POST", "/api/demo/enter", { body: { as: "clinician" } })
    const logins = await demo.db.query<{ actor: string; details: unknown }>(
      "select actor, details from audit_events where action = 'login'",
    )

    expect(logins.rows).toEqual([{ actor: "dr.lee@clinic.example.test", details: { demo: true } }])
    expect(mail.sent).toEqual([])
  })

  it("k2 an unknown account isn't entered", async () => {
    const { app } = await demoApi()

    const answer = await call(app, "POST", "/api/demo/enter", { body: { as: "operator" } })

    expect(answer.status).toBe(400)
    expect(answer.cookie).toBeUndefined()
  })
})

describe("k6 resetting through the API", () => {
  it("k6 a visitor's reset logs everyone out of the old demo, and another within the cooldown is refused", async () => {
    const { app, time } = await demoApi()
    const { cookie } = await call(app, "POST", "/api/demo/enter", { body: { as: "clinician" } })
    time.advance(10 * 60_000)

    const reset = await call(app, "POST", "/api/demo/reset", { body: {} })
    const again = await call(app, "POST", "/api/demo/reset", { body: {} })
    const me = await call(app, "GET", "/api/me", { cookie: cookie ?? "" })

    expect(reset.status).toBe(200)
    expect(again.status).toBe(429)
    expect(again.body).toMatchObject({ nextAt: "2026-11-10T17:20:00.000Z" })
    expect(me.status).toBe(401)
  })
})

describe("k8 what a visitor can't receive by email", () => {
  it("k8 a sent reply opens that patient's portal in one click", async () => {
    const { app, demo } = await demoApi()
    const staff = await call(app, "POST", "/api/demo/enter", { body: { as: "clinician" } })
    const ready = (
      await demo.db.query<{ id: string; draft: string; text: string; given: string }>(
        `select m.id, d.id as draft, d.text, p.given from messages m join patients p on p.id = m.patient_id
         join drafts d on d.message_id = m.id
         where d.source = 'model' and d.problems = '[]' and p.given <> 'Maria' limit 1`,
      )
    ).rows[0]
    if (!ready) throw new Error("no draft ready to approve")
    const { createHash } = await import("node:crypto")
    await call(app, "POST", `/api/drafts/${ready.draft}/approve`, {
      cookie: staff.cookie ?? "",
      body: { contentHash: createHash("sha256").update(ready.text).digest("hex") },
    })

    const portal = await call(app, "POST", "/api/demo/enter", {
      body: { as: "patient", messageId: ready.id },
    })
    const me = await call(app, "GET", "/api/me", { cookie: portal.cookie ?? "" })
    const messages = await call(app, "GET", "/api/portal/messages", { cookie: portal.cookie ?? "" })

    expect(me.body).toMatchObject({ who: "patient", name: expect.stringContaining(ready.given) as unknown })
    const answered = (messages.body as { id: string; reply: { text: string } | null }[]).find(
      (m) => m.id === ready.id,
    )
    expect(answered?.reply?.text).toContain(`Hi ${ready.given},`)
  })
})
