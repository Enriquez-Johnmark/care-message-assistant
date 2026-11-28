/**
 * The live demo's routes (M8), registered only in demo mode (K1): the demo
 * accounts entered in one click in place of the emailed link a visitor can't
 * receive (K2), a patient's portal opened from a sent reply (K8), and
 * "Reset demo" (K6).
 */

import type { FastifyInstance, FastifyReply } from "fastify"
import { z } from "zod"

import { openSession, type Session } from "../auth.ts"
import { DEMO_STAFF, type DemoMode } from "../demo-mode.ts"
import { transaction } from "../store/db.ts"
import type { App } from "./server.ts"

/** The made-up patient whose portal the login page offers. */
export const DEMO_PATIENT = "maria.delgado@example.test"

const Enter = z.object({
  as: z.enum(["clinician", "front-desk", "administrator", "patient"]),
  messageId: z.uuid().optional(),
})

export function demoRoutes(
  fastify: FastifyInstance,
  app: App,
  demo: DemoMode,
  session: { start: (reply: FastifyReply, secret: string) => void; end: (reply: FastifyReply) => void },
): void {
  fastify.get("/api/demo", async () => {
    const patient = (
      await app.db.query<{ given: string; family: string }>(
        "select given, family from patients where lower(email) = $1",
        [DEMO_PATIENT],
      )
    ).rows[0]
    const status = await demo.status()
    return {
      accounts: [
        ...DEMO_STAFF.map((s) => ({ as: s.as, name: s.name })),
        ...(patient ? [{ as: "patient", name: `${patient.given} ${patient.family}` }] : []),
      ],
      ...status,
      cooldownMinutes: demo.cooldownMinutes,
    }
  })

  fastify.post("/api/demo/enter", async (request, reply) => {
    const { as, messageId } = Enter.parse(request.body)
    const person = await demoPerson(app, as, messageId)
    if (!person) return reply.code(404).send({ error: "that demo account isn't here; reset the demo" })
    const now = app.clock.now()
    const opened = await transaction(app.db, (tx) => openSession(tx, now, person, { demo: true }))
    session.start(reply, opened.secret)
    return { who: person.who }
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
}

/** The person behind a demo account: a staff member by role, or the demo's
 *  patient, or the patient who wrote `messageId`. */
async function demoPerson(
  app: App,
  as: z.infer<typeof Enter>["as"],
  messageId?: string,
): Promise<Session | undefined> {
  if (as !== "patient") {
    const email = DEMO_STAFF.find((s) => s.as === as)?.email
    const id = (await app.db.query<{ id: string }>("select id from staff where email = $1", [email])).rows[0]
      ?.id
    return id ? { who: "staff", personId: id } : undefined
  }
  const id = (
    messageId
      ? await app.db.query<{ id: string }>("select patient_id as id from messages where id = $1", [messageId])
      : await app.db.query<{ id: string }>("select id from patients where lower(email) = $1", [DEMO_PATIENT])
  ).rows[0]?.id
  return id ? { who: "patient", personId: id } : undefined
}
