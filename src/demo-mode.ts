/**
 * The public live demo (M8), switched on only by `DEMO_MODE=1` (K1). Its
 * settings, and the mail rule: a demo never emails a real person, so it
 * refuses to start unless mail goes to Mailpit on this computer or a private
 * network name, or nowhere at all (K3).
 */

import { z } from "zod"

import { MailpitMailer, type Mailer } from "./mail.ts"

export interface DemoSettings {
  /** Live model calls a day, counted by the Clock's day (UTC). */
  dailyModelCalls: number
  /** Messages visitors may enter with "Try a patient message", a day. */
  dailyMessages: number
  /** How long after one reset a visitor may ask for the next. */
  cooldownMinutes: number
  /** The hour (UTC) of the nightly reset. */
  nightlyResetUtcHour: number
  /** Mailpit, or `undefined` for no mail at all. */
  mailpitUrl: string | undefined
}

const count = (fallback: number) =>
  z
    .string()
    .regex(/^\d{1,6}$/, "a whole number")
    .transform(Number)
    .optional()
    .transform((n) => n ?? fallback)

const Env = z.object({
  DEMO_DAILY_MODEL_CALLS: count(200),
  DEMO_DAILY_MESSAGES: count(300),
  DEMO_RESET_COOLDOWN_MINUTES: count(10),
  DEMO_NIGHTLY_RESET_UTC_HOUR: count(8).pipe(z.number().max(23)),
  MAILPIT_URL: z.string().optional(),
})

/** The demo's settings, or `undefined` when demo mode is off. Throws if a
 *  setting is wrong or mail could reach anyone real. */
export function demoSettings(env: Record<string, string | undefined>): DemoSettings | undefined {
  if (env["DEMO_MODE"] !== "1") return undefined
  const parsed = Env.parse(env)
  const mailpitUrl = parsed.MAILPIT_URL?.trim() === "" ? undefined : parsed.MAILPIT_URL?.trim()
  if (mailpitUrl !== undefined && !isPrivateMailpit(mailpitUrl)) {
    throw new Error(
      `demo mode needs mail to go to Mailpit on this computer or the private network, or nowhere (MAILPIT_URL unset); not ${mailpitUrl}`,
    )
  }
  return {
    dailyModelCalls: parsed.DEMO_DAILY_MODEL_CALLS,
    dailyMessages: parsed.DEMO_DAILY_MESSAGES,
    cooldownMinutes: parsed.DEMO_RESET_COOLDOWN_MINUTES,
    nightlyResetUtcHour: parsed.DEMO_NIGHTLY_RESET_UTC_HOUR,
    mailpitUrl,
  }
}

/** Mailpit's API over http on this computer, or on a one-word host name
 *  (a service on a private container network, such as `mailpit`). */
function isPrivateMailpit(url: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  if (parsed.protocol !== "http:") return false
  const host = parsed.hostname
  return ["127.0.0.1", "localhost", "[::1]"].includes(host) || /^[a-z][a-z0-9-]*$/i.test(host)
}

/** Where a demo's mail goes: Mailpit, or nowhere. */
export function demoMailer(settings: DemoSettings): Mailer {
  return settings.mailpitUrl === undefined ? noMail : new MailpitMailer(settings.mailpitUrl)
}

const noMail: Mailer = { send: () => Promise.resolve() }
