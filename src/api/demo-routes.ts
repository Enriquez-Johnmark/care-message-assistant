/**
 * The live demo's routes (M8), registered only in demo mode (K1): the demo
 * accounts, logged in with their email and the demo password in place of
 * the emailed link a visitor can't receive (K2, K9), a patient's portal
 * opened from a sent reply (K8), "Try a patient message" (K4) and "Reset
 * demo" (K6).
 */

import { randomUUID } from "node:crypto"

import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify"
import { z } from "zod"

import { openSession, type Session } from "../auth.ts"
import { DEMO_PATIENT, DEMO_STAFF, TRY_EXAMPLES, type DemoAccount, type DemoMode } from "../demo-mode.ts"
import { fetchOneAndTakeIn } from "../fetch.ts"
import { triedMessageResource } from "../fhir/build.ts"
import type { Staff } from "../review.ts"
import { latestDraft } from "../review.ts"
import { transaction } from "../store/db.ts"
import type { App } from "./server.ts"

const ROLES = { clinician: "Clinician", "front-desk": "Front desk", administrator: "Administrator" } as const

const DemoLogin = z.object({ email: z.string().max(200), password: z.string().max(200) })

const Portal = z.object({ messageId: z.uuid() })

export function demoRoutes(
  fastify: FastifyInstance,
  app: App,
  demo: DemoMode,
  session: { start: (reply: FastifyReply, secret: string) => void; end: (reply: FastifyReply) => void },
  staffOf: (request: FastifyRequest, reply: FastifyReply) => Promise<Staff | undefined>,
): void {
  /** Starts the visitor's session as `person`, logged as a demo login. */
  async function logIn(reply: FastifyReply, person: Session) {
    const now = app.clock.now()
    const opened = await transaction(app.db, (tx) => openSession(tx, now, person, { demo: true }))
    session.start(reply, opened.secret)
    return { who: person.who }
  }

  fastify.get("/api/demo", async () => {
    const patient = (
      await app.db.query<{ given: string; family: string }>(
        "select given, family from patients where lower(email) = $1",
        [DEMO_PATIENT.email],
      )
    ).rows[0]
    const status = await demo.status()
    return {
      accounts: [
        ...DEMO_STAFF.map((s) => ({ as: s.as, name: s.name, role: ROLES[s.as], email: s.email })),
        ...(patient
          ? [
              {
                as: "patient",
                name: `${patient.given} ${patient.family}`,
                role: "Patient",
                email: DEMO_PATIENT.email,
              },
            ]
          : []),
      ],
      password: demo.password,
      ...status,
      cooldownMinutes: demo.cooldownMinutes,
    }
  })

  // K2, K9: a demo account's email and the demo password, checked in code
  // before the database is read; any other pair is refused.
  fastify.post("/api/demo/login", async (request, reply) => {
    const { email, password } = DemoLogin.parse(request.body)
    const as = demo.account(email, password)
    const person = as && (await demoPerson(app, as))
    if (!person) return reply.code(401).send({ error: "That email and password don't match a demo account." })
    return await logIn(reply, person)
  })

  // K8: the portal of the patient who wrote a message, in place of the
  // emailed link a visitor can't receive.
  fastify.post("/api/demo/portal", async (request, reply) => {
    const { messageId } = Portal.parse(request.body)
    const person = await demoPerson(app, "patient", messageId)
    if (!person) return reply.code(404).send({ error: "that message isn't here; reset the demo" })
    return await logIn(reply, person)
  })

  fastify.post("/api/demo/reset", async (_request, reply) => {
    const done = await demo.reset("visitor")
    if (!done.ok) {
      return reply.code(429).send({
        error: `The demo was reset a moment ago; the next reset is possible at ${done.nextAt.toISOString()}.`,
        nextAt: done.nextAt.toISOString(),
      })
    }
    session.end(reply)
    return { ok: true }
  })

  fastify.get("/api/demo/try", async (request, reply) => {
    if (!(await staffOf(request, reply))) return
    const patients = await app.db.query<{ fhir_id: string; given: string; family: string }>(
      "select fhir_id, given, family from patients order by family, given",
    )
    return {
      patients: patients.rows.map((p) => ({ fhirId: p.fhir_id, name: `${p.given} ${p.family}` })),
      examples: TRY_EXAMPLES,
    }
  })

  // K4: the visitor's message is written to the FHIR server, then fetched back
  // and taken in through the strict reader and the same intake as any other.
  fastify.post("/api/demo/try", async (request, reply) => {
    const who = await staffOf(request, reply)
    if (!who) return
    const body = Try.parse(request.body)
    // One demo database for the whole request, even if a reset swaps it meanwhile.
    const db = app.db
    const known = await db.query("select 1 from patients where fhir_id = $1", [body.patient])
    if (known.rowCount !== 1) return reply.code(400).send({ error: "choose one of the made-up patients" })
    if (!app.fhir) return reply.code(409).send({ error: "no FHIR server is set up" })
    if (!(await demo.takeMessage()))
      return reply
        .code(429)
        .send({ error: "Today's demo limit for tried messages is reached; try again tomorrow." })
    const key = `try-${randomUUID()}`
    const resource = triedMessageResource({
      key,
      patientFhirId: body.patient,
      sent: app.clock.now().toISOString(),
      subject: body.subject,
      text: body.text,
    })
    await app.fhir.putOne(resource)
    const model = demo.model()
    const fetched = await fetchOneAndTakeIn(
      { db, clock: app.clock, model },
      app.fhir,
      resource.id,
      body.patient,
      who.email,
    )
    const message = (
      await db.query<{
        id: string
        red_flags: { category: string; found: string }[]
        needs_person: string | null
      }>("select id, red_flags, needs_person from messages where fhir_id = $1", [resource.id])
    ).rows[0]
    if (!message)
      return reply.code(422).send({ error: "the message couldn't be read back from the FHIR server" })
    const draft = await latestDraft(db, message.id)
    const outcome = Object.entries(fetched.messages).find(([, n]) => n > 0)?.[0] ?? "already-here"
    return {
      id: message.id,
      outcome,
      redFlags: message.red_flags,
      needsPerson: message.needs_person,
      draft: draft
        ? { id: draft.id, source: draft.source, text: draft.text, passed: draft.problems.length === 0 }
        : null,
      answeredBy: model.used,
    }
  })
}

const Try = z.object({
  patient: z.string().regex(/^ecc-p\d{2}$/, "a made-up patient"),
  subject: z.string().trim().min(1).max(120),
  text: z.string().trim().min(1).max(1000),
})

/** The person behind a demo account: a staff member by role, or the demo's
 *  patient, or the patient who wrote `messageId`. */
async function demoPerson(app: App, as: DemoAccount, messageId?: string): Promise<Session | undefined> {
  if (as !== "patient") {
    const email = DEMO_STAFF.find((s) => s.as === as)?.email
    const id = (await app.db.query<{ id: string }>("select id from staff where email = $1", [email])).rows[0]
      ?.id
    return id ? { who: "staff", personId: id } : undefined
  }
  const id = (
    messageId
      ? await app.db.query<{ id: string }>("select patient_id as id from messages where id = $1", [messageId])
      : await app.db.query<{ id: string }>("select id from patients where lower(email) = $1", [
          DEMO_PATIENT.email,
        ])
  ).rows[0]?.id
  return id ? { who: "patient", personId: id } : undefined
}
