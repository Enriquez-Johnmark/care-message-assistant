import { onTestFinished, describe, expect, it } from "vitest"

import { DemoMode, demoSettings } from "../src/demo-mode.ts"
import { takeIn } from "../src/intake.ts"
import { ModelUnavailable, RecordedModel } from "../src/model/client.ts"
import { MODEL, sortQuestion } from "../src/model/questions.ts"
import { freshDb, urlOf } from "./support/db.ts"
import { loadedFhir } from "./support/fhir.ts"
import { clock, FakeModel, messageAndRecord } from "./support/fixtures.ts"

async function startDemo(dailyModelCalls: number, live: FakeModel | null) {
  const home = await freshDb()
  const time = clock()
  const settings = demoSettings({ DEMO_MODE: "1", DEMO_DAILY_MODEL_CALLS: String(dailyModelCalls) })
  if (!settings) throw new Error("demo mode is off")
  const demo = await DemoMode.start({
    homeUrl: urlOf(home),
    clock: time,
    fhir: loadedFhir(),
    settings,
    live,
    recorded: new RecordedModel(MODEL),
    retireAfterMs: 0,
  })
  onTestFinished(() => demo.close({ dropDemo: true }))
  return { demo, time }
}

/** A question Claude's recorded answers hold: sorting the demo's m01. */
function recordedQuestion() {
  const { message, record } = messageAndRecord("m01")
  return sortQuestion(message, record.person)
}

describe("k5 a daily cap on live model calls", () => {
  it("k5 live calls stop at the day's cap, counted by the Clock's day", async () => {
    const live = new FakeModel()
    const { demo, time } = await startDemo(2, live)
    const unrecorded = {
      ...recordedQuestion(),
      user: "<subject>Hello</subject>\n<message>\nnew words\n</message>",
    }

    await demo.model().ask(unrecorded)
    await demo.model().ask(unrecorded)
    const past = demo.model().ask(unrecorded)
    await expect(past).rejects.toBeInstanceOf(ModelUnavailable)
    await expect(past).rejects.toThrow(/today's demo limit/)
    time.advance(24 * 3_600_000)
    const nextDay = demo.model()
    await nextDay.ask(unrecorded)

    expect(live.asked).toHaveLength(3)
    expect(nextDay.used).toEqual(["live"])
    expect(await demo.status()).toMatchObject({ liveCallsToday: 1, dailyModelCalls: 2, live: true })
  })

  it("k5 past the cap, a question gets Claude's recorded answer where one exists", async () => {
    const live = new FakeModel()
    const { demo } = await startDemo(0, live)
    const model = demo.model()

    const answer = await model.ask(recordedQuestion())

    expect(JSON.parse(answer.text)).toHaveProperty("type")
    expect(model.used).toEqual(["recorded"])
    expect(live.asked).toEqual([])
  })

  it("k5 when a live call fails, a question gets Claude's recorded answer where one exists", async () => {
    const failing = new FakeModel()
    failing.ask = () => Promise.reject(new Error("overloaded"))
    const { demo } = await startDemo(5, failing)
    const model = demo.model()

    const answer = await model.ask(recordedQuestion())

    expect(JSON.parse(answer.text)).toHaveProperty("type")
    expect(model.used).toEqual(["recorded"])
  })

  it("k5 past the cap with no recorded answer, the message waits for a person who is told why", async () => {
    const { demo, time } = await startDemo(0, new FakeModel())
    const { message, record } = messageAndRecord("m01")
    const changed = { ...message, fhirId: "ecc-k5-new", text: `${message.text} And one more thing.` }

    const taken = await takeIn({ db: demo.db, clock: time, model: demo.model() }, changed, record)
    const row = await demo.db.query<{ needs_person: string }>(
      "select needs_person from messages where id = $1",
      [taken.id],
    )
    const calls = await demo.db.query("select 1 from model_calls where message_id = $1", [taken.id])

    expect(taken.outcome).toBe("needs-person")
    expect(row.rows[0]?.needs_person).toMatch(/today's demo limit for live AI is reached/)
    expect(calls.rowCount).toBe(0)
  })
})
