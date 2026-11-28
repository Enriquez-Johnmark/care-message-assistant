/** The `care-message-assistant` commands (`pnpm cli <command>`). */

import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { parseArgs } from "node:util"

import { z } from "zod"

import { server, type App } from "./api/server.ts"
import { systemClock, type Clock } from "./clock.ts"
import { demoMessages, demoPatients } from "./demo.ts"
import { measure, report } from "./eval.ts"
import { build, gaps, html, type Results } from "./evidence.ts"
import { messageResource, patientResources } from "./fhir/build.ts"
import { read } from "./fhir/reader.ts"
import { fetchAndTakeIn } from "./fetch.ts"
import { FhirServer } from "./fhir/client.ts"
import { MailpitMailer } from "./mail.ts"
import { redFlags } from "./core/red-flags.ts"
import { DemoMode, demoMailer, demoSettings, TRY_EXAMPLES, type DemoSettings } from "./demo-mode.ts"
import { patientId, triedMessageResource } from "./fhir/build.ts"
import { DEFAULT_GUIDANCE } from "./guidance.ts"
import {
  ClaudeModel,
  DEMO_RECORDINGS,
  parseAnswer,
  RecordedModel,
  RECORDINGS,
  RecordingModel,
  removeUnused,
  type Model,
} from "./model/client.ts"
import { draftQuestion, MODEL, SortAnswer, sortQuestion } from "./model/questions.ts"
import { writeReplies } from "./sending.ts"
import { connect, migrate, type Db } from "./store/db.ts"

const USAGE = `usage: pnpm cli migrate
       pnpm cli add-staff --email EMAIL --name NAME --role administrator|clinician|front-desk
       pnpm cli load-made-up [--url URL]
       pnpm cli fetch [--url URL] [--recorded]
       pnpm cli serve [--recorded]
       pnpm cli eval [--record]
       pnpm cli record-demo-examples
       pnpm cli evidence --results FILE --commit SHA [--out FILE]`

const clock = (): Clock => systemClock
const fhirUrl = (url: string | undefined) => url ?? process.env["FHIR_URL"] ?? "http://127.0.0.1:8090/fhir"

/** Recorded answers (`--recorded`: no key, no cost), else Claude with the
 *  owner's key if it is set, else no model: messages wait for a person. */
function chooseModel(recorded: boolean): Model | null {
  if (recorded) return new RecordedModel(MODEL)
  return process.env["OWNER_ANTHROPIC_API_KEY"] ? new ClaudeModel(MODEL) : null
}

async function migrated(db: Db): Promise<Db> {
  await migrate(db)
  return db
}

/** Demo mode: the made-up data on the FHIR server, then the demo database
 *  the last reset made (or a fresh one). Claude answers live with the
 *  owner's key, unless `--recorded`; the inbox is drafted from the recordings. */
async function startDemo(
  settings: DemoSettings,
  fhir: FhirServer,
  recordedOnly: boolean,
  baseUrl: string,
  webDir: string,
): Promise<App> {
  const homeUrl = process.env["DATABASE_URL"]
  if (!homeUrl) throw new Error("DATABASE_URL is not set (see .env.example)")
  await fhir.loadMadeUp(
    demoPatients(),
    demoMessages().filter((m) => m.demo),
  )
  const live = !recordedOnly && process.env["OWNER_ANTHROPIC_API_KEY"] ? new ClaudeModel(MODEL) : null
  const demo = await DemoMode.start({
    homeUrl,
    clock: clock(),
    fhir,
    settings,
    live,
    recorded: new RecordedModel(MODEL, [RECORDINGS, DEMO_RECORDINGS]),
  })
  return {
    get db() {
      return demo.db
    },
    get model() {
      return demo.model()
    },
    clock: clock(),
    mailer: demoMailer(settings),
    fhir,
    baseUrl,
    webDir,
    demo,
  }
}

async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv
  const { values } = parseArgs({
    args: rest,
    options: {
      url: { type: "string" },
      results: { type: "string" },
      commit: { type: "string" },
      out: { type: "string" },
      email: { type: "string" },
      name: { type: "string" },
      role: { type: "string" },
      recorded: { type: "boolean" },
      record: { type: "boolean" },
    },
  })
  switch (command) {
    case "migrate": {
      const db = connect()
      const applied = await migrate(db)
      await db.end()
      console.log(applied.length === 0 ? "up to date" : `applied ${applied.join(", ")}`)
      return 0
    }
    case "add-staff": {
      const role = z.enum(["administrator", "clinician", "front-desk"]).parse(values.role)
      if (!values.email || !values.name) break
      const db = connect()
      await db.query(
        `insert into staff (email, name, role) values ($1, $2, $3)
         on conflict (email) do update set name = excluded.name, role = excluded.role`,
        [values.email.trim().toLowerCase(), values.name.trim(), role],
      )
      await db.end()
      console.log(`${values.name} <${values.email}> is a ${role}`)
      return 0
    }
    case "load-made-up": {
      // Every patient is loaded; the inbox holds the 30 demo messages.
      const messages = demoMessages().filter((m) => m.demo)
      const count = await new FhirServer(fhirUrl(values.url)).loadMadeUp(demoPatients(), messages)
      console.log(`loaded ${count} made-up resources into ${fhirUrl(values.url)}`)
      return 0
    }
    case "fetch": {
      const db = connect()
      const fetched = await fetchAndTakeIn(
        { db, clock: clock(), model: chooseModel(values.recorded === true) },
        new FhirServer(fhirUrl(values.url)),
        "operator",
      )
      await db.end()
      console.log(`${fetched.patients} patients; messages: ${JSON.stringify(fetched.messages)}`)
      for (const refused of fetched.refused) console.log(`  ${refused.resource}: ${refused.reason}`)
      return 0
    }
    case "serve": {
      const bind = process.env["BIND_ADDR"] ?? "127.0.0.1:3000"
      const [host = "127.0.0.1", port = "3000"] = bind.split(":")
      const baseUrl = process.env["PUBLIC_BASE_URL"] ?? `http://${bind}`
      const fhir = new FhirServer(fhirUrl(values.url))
      const webDir = process.env["WEB_DIR"] ?? join(import.meta.dirname, "../web/dist")
      // Demo mode (M8) refuses to start if mail could reach anyone real (K3).
      const settings = demoSettings(process.env)
      const deps: App = settings
        ? await startDemo(settings, fhir, values.recorded === true, baseUrl, webDir)
        : {
            db: await migrated(connect()),
            clock: clock(),
            mailer: new MailpitMailer(),
            model: chooseModel(values.recorded === true),
            fhir,
            baseUrl,
            webDir,
          }
      await server(deps).listen({ host, port: Number(port) })
      console.log(
        `serving on ${baseUrl}${deps.demo ? " in demo mode" : ""}; drafting with ${deps.model?.name ?? "no model"}`,
      )
      // The worker: new messages are fetched and taken in every minute.
      const tick = Number(process.env["WORKER_TICK_SECS"] ?? "60") * 1000
      setInterval(() => {
        // Each round on one demo database, even if a reset swaps it meanwhile.
        fetchAndTakeIn({ db: deps.db, clock: deps.clock, model: deps.model }, fhir).catch(
          (error: unknown) => {
            console.error("fetching failed:", error instanceof Error ? error.message : error)
          },
        )
      }, tick)
      // Approved replies are written to the FHIR server within seconds (F4).
      setInterval(() => {
        writeReplies({ db: deps.db, clock: deps.clock }, fhir).catch((error: unknown) => {
          console.error("writing replies failed:", error instanceof Error ? error.message : error)
        })
      }, 5_000)
      // A demo is reset each night (K6).
      const demo = deps.demo
      if (demo) {
        setInterval(() => {
          demo.nightly().catch((error: unknown) => {
            console.error("the nightly demo reset failed:", error instanceof Error ? error.message : error)
          })
        }, 60_000)
      }
      return await new Promise<number>(() => undefined)
    }
    case "eval": {
      // The labelled messages, read as from the FHIR server.
      const fromFhir = read([
        ...demoPatients().flatMap(patientResources),
        ...demoMessages().map(messageResource),
      ])
      const labelled = demoMessages().flatMap((label) => {
        const message = fromFhir.messages.find((m) => m.key === label.id)
        const record = fromFhir.records.find((r) => r.person.fhirId === message?.patientFhirId)
        return message && record ? [{ label, message, record }] : []
      })
      const live = values.record === true ? new RecordingModel(new ClaudeModel(MODEL)) : undefined
      const measured = await measure(live ?? new RecordedModel(MODEL), labelled)
      if (live) {
        console.log(`asked Claude ${String(live.liveCalls)} time(s); the rest were recorded`)
        console.log(`removed ${String(removeUnused(live.used))} recording(s) no question uses any more`)
      }
      const text = report(measured)
      writeFileSync("evalset/report.md", text)
      console.log(text)
      return 0
    }
    case "record-demo-examples": {
      // Claude's answers to the demo's routine examples, asked once with the
      // owner's key, exactly as intake asks them on a fresh demo.
      const model = new RecordingModel(new ClaudeModel(MODEL), DEMO_RECORDINGS)
      for (const example of TRY_EXAMPLES) {
        const patient = demoPatients().find((p) => patientId(p.id) === example.patient)
        if (!patient) throw new Error(`no made-up patient ${example.patient}`)
        const resource = triedMessageResource({
          key: "try-example",
          patientFhirId: example.patient,
          sent: "2026-11-10T17:00:00Z",
          subject: example.subject,
          text: example.text,
        })
        const { messages, records } = read([...patientResources(patient), resource])
        const [message, record] = [messages[0], records[0]]
        if (!message || !record) throw new Error(`${example.label} wasn't read`)
        if (redFlags(`${message.subject}\n${message.text}`).length > 0) continue
        const sort = parseAnswer(SortAnswer, (await model.ask(sortQuestion(message, record.person))).text)
        if (sort && sort.type !== "admin") await model.ask(draftQuestion(message, record, DEFAULT_GUIDANCE))
        console.log(`${example.label}: ${JSON.stringify(sort)}`)
      }
      console.log(`asked Claude ${String(model.liveCalls)} time(s); the rest were recorded`)
      return 0
    }
    case "evidence": {
      if (!values.results || !values.commit) break
      const rows = build(
        readFileSync("docs/product/spec.md", "utf8"),
        readFileSync("docs/architecture.md", "utf8"),
        JSON.parse(readFileSync(values.results, "utf8")) as Results,
      )
      writeFileSync(values.out ?? "evidence.html", html(rows, values.commit))
      const missing = gaps(rows)
      for (const gap of missing) console.error(`gap: ${gap}`)
      console.log(`${rows.filter((r) => r.status === "proven").length} of ${rows.length} criteria proven`)
      return missing.length === 0 ? 0 : 1
    }
  }
  console.error(USAGE)
  return 2
}

process.exitCode = await main(process.argv.slice(2)).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  return 1
})
