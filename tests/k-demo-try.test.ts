import { createHash } from "node:crypto"

import { describe, expect, it } from "vitest"

import { read } from "../src/fhir/reader.ts"
import { call } from "./support/api.ts"
import { demoApi } from "./support/demo.ts"
import { loadedFhir } from "./support/fhir.ts"
import { FakeModel } from "./support/fixtures.ts"

interface Tried {
  id: string
  outcome: string
  redFlags: { category: string; found: string }[]
  needsPerson: string | null
  draft: { id: string; source: string; text: string; passed: boolean } | null
  answeredBy: string[]
}

const MARIA = "ecc-p01"

async function asClinician(app: Awaited<ReturnType<typeof demoApi>>["app"]) {
  const body = { email: "dr.lee@clinic.example.test", password: "made-up-data" }
  return (await call(app, "POST", "/api/demo/login", { body })).cookie ?? ""
}

describe("k4 try a patient message", () => {
  it("k4 a red flag in a tried message is caught in code and no model is asked", async () => {
    const live = new FakeModel()
    const { app } = await demoApi({ live })
    const cookie = await asClinician(app)

    const tried = await call(app, "POST", "/api/demo/try", {
      cookie,
      body: { patient: MARIA, subject: "Feeling awful", text: "I've had chest pain since this morning." },
    })
    const queue = await call(app, "GET", "/api/queue", { cookie })

    expect(tried.status).toBe(200)
    const body = tried.body as Tried
    expect(body).toMatchObject({ outcome: "flagged", answeredBy: [], draft: { source: "urgent-template" } })
    expect(body.redFlags.map((f) => f.category)).toEqual(["chest pain"])
    expect(live.asked).toEqual([])
    const urgent = (queue.body as { id: string; urgency: string }[]).filter((row) => row.urgency === "urgent")
    expect(urgent.map((row) => row.id)).toContain(body.id)
  })

  it("k4 a routine tried message gets Claude's draft, checked, for a clinician to approve", async () => {
    const live = new FakeModel()
    const { app } = await demoApi({ live })
    const cookie = await asClinician(app)

    const tried = await call(app, "POST", "/api/demo/try", {
      cookie,
      body: { patient: MARIA, subject: "Refill", text: "Could you send a refill of my metformin?" },
    })
    const body = tried.body as Tried
    const approved = await call(app, "POST", `/api/drafts/${body.draft?.id ?? ""}/approve`, {
      cookie,
      body: {
        contentHash: createHash("sha256")
          .update(body.draft?.text ?? "")
          .digest("hex"),
      },
    })

    expect(body).toMatchObject({ outcome: "drafted", answeredBy: ["live", "live"] })
    expect(body.draft).toMatchObject({ source: "model", passed: true })
    expect(live.asked.map((q) => q.purpose)).toEqual(["sort", "draft"])
    expect(approved.status).toBe(200)
  })

  it("k4 a tried message is on the FHIR server, read back as fetched, but never in the clinic's own fetch", async () => {
    const { app, demo } = await demoApi({ live: new FakeModel() })
    const cookie = await asClinician(app)

    const tried = (
      await call(app, "POST", "/api/demo/try", {
        cookie,
        body: { patient: MARIA, subject: "A question", text: "Is my next visit in person?" },
      })
    ).body as Tried
    const stored = (
      await demo.db.query<{ fhir_id: string }>("select fhir_id from messages where id = $1", [tried.id])
    ).rows[0]
    const fromServer = await loadedFhir().search(`Communication?_id=${stored?.fhir_id ?? ""}`)
    const clinic = read(await loadedFhir().fetchClinic())
    const log = await demo.db.query<{ action: string }>(
      "select action from audit_events where subject_id = $1 order by id",
      [tried.id],
    )

    expect(fromServer).toHaveLength(1)
    expect(clinic.messages.some((m) => m.fhirId === stored?.fhir_id)).toBe(false)
    expect(log.rows.map((r) => r.action)).toEqual([
      "message.received",
      "message.sorted",
      "draft.written",
      "draft.checked",
    ])
  })

  it("k4 trying a message needs a staff login, and stops at the day's limit", async () => {
    const { app } = await demoApi({ live: new FakeModel(), env: { DEMO_DAILY_MESSAGES: "1" } })
    const cookie = await asClinician(app)
    const body = { patient: MARIA, subject: "Hello", text: "A question about my visit." }

    const anonymous = await call(app, "POST", "/api/demo/try", { body })
    const first = await call(app, "POST", "/api/demo/try", { cookie, body })
    const second = await call(app, "POST", "/api/demo/try", { cookie, body })
    const unknown = await call(app, "POST", "/api/demo/try", {
      cookie,
      body: { ...body, patient: "ecc-p99" },
    })

    expect(anonymous.status).toBe(401)
    expect(first.status).toBe(200)
    expect(second.status).toBe(429)
    expect(unknown.status).toBe(400)
  })

  it("k4 the examples work with no key: one is a red flag, and Claude's answers to the others are recorded", async () => {
    const { app } = await demoApi({ live: null })
    const cookie = await asClinician(app)
    const offered = (await call(app, "GET", "/api/demo/try", { cookie })).body as {
      examples: { patient: string; subject: string; text: string }[]
      patients: { fhirId: string; name: string }[]
    }

    const outcomes = []
    for (const example of offered.examples) {
      const tried = (await call(app, "POST", "/api/demo/try", { cookie, body: example })).body as Tried
      outcomes.push([tried.outcome, tried.answeredBy, tried.draft?.passed])
    }

    expect(offered.patients).toHaveLength(20)
    expect(outcomes).toEqual([
      ["flagged", [], true],
      ["drafted", ["recorded", "recorded"], true],
      ["drafted", ["recorded", "recorded"], true],
    ])
  })
})
