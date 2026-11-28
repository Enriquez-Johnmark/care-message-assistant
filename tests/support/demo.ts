/** The API in demo mode, on its own home database, with the made-up inbox. */

import { onTestFinished } from "vitest"

import { server } from "../../src/api/server.ts"
import { DemoMode, demoSettings } from "../../src/demo-mode.ts"
import { DEMO_RECORDINGS, RECORDINGS, RecordedModel, type Model } from "../../src/model/client.ts"
import { MODEL } from "../../src/model/questions.ts"
import { KeptMail, BASE } from "./api.ts"
import { freshDb, urlOf } from "./db.ts"
import { loadedFhir } from "./fhir.ts"
import { clock } from "./fixtures.ts"

export async function demoApi(options: { live?: Model | null; env?: Record<string, string> } = {}) {
  const home = await freshDb()
  const time = clock()
  const settings = demoSettings({ DEMO_MODE: "1", ...options.env })
  if (!settings) throw new Error("demo mode is off")
  const fhir = loadedFhir()
  const demo = await DemoMode.start({
    homeUrl: urlOf(home),
    clock: time,
    fhir,
    settings,
    live: options.live ?? null,
    recorded: new RecordedModel(MODEL, [RECORDINGS, DEMO_RECORDINGS]),
    retireAfterMs: 0,
  })
  onTestFinished(() => demo.close({ dropDemo: true }))
  const mail = new KeptMail()
  const app = server({
    get db() {
      return demo.db
    },
    get model() {
      return demo.model()
    },
    clock: time,
    mailer: mail,
    fhir,
    baseUrl: BASE,
    demo,
  })
  return { app, demo, time, mail }
}
