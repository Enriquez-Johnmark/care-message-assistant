/**
 * The public live demo (M8), switched on only by `DEMO_MODE=1` (K1).
 *
 * - Mail: a demo never emails a real person, so it refuses to start unless
 *   mail goes to Mailpit on this computer or a private network name, or
 *   nowhere at all (K3).
 * - Reset: the app has one clinic and no clinic column, so a fresh demo is a
 *   fresh database. `DATABASE_URL` names a home database holding only the
 *   demo's bookkeeping; each reset creates a database beside it, migrates it,
 *   adds the staff, takes in the made-up inbox from the FHIR server, drafted
 *   from Claude's recorded answers, then switches to it and drops the old one
 *   whole. No log entry is ever changed or deleted, and no trigger turned off
 *   (K6, K7).
 */

import { createHash, randomBytes, timingSafeEqual } from "node:crypto"

import { z } from "zod"

import type { Clock } from "./clock.ts"
import type { FhirServer } from "./fhir/client.ts"
import { fetchAndTakeIn } from "./fetch.ts"
import { MailpitMailer, type Mailer } from "./mail.ts"
import { ModelUnavailable, type Answer, type Model } from "./model/client.ts"
import type { Question } from "./model/questions.ts"
import { connect, migrate, type Db } from "./store/db.ts"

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
  /** Every demo account's password (K2). Not a secret, since the login page
   *  shows it, but never logged all the same. */
  password: string
}

/** The demo password unless `DEMO_PASSWORD` sets another. It opens only
 *  made-up data, and the login page shows it to everyone. */
export const DEFAULT_DEMO_PASSWORD = "made-up-data"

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
  DEMO_PASSWORD: z.string().optional(),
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
    password: parsed.DEMO_PASSWORD?.trim() || DEFAULT_DEMO_PASSWORD,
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

/** The demo's staff, added to every fresh demo. */
export const DEMO_STAFF = [
  { as: "clinician", email: "dr.lee@clinic.example.test", name: "Dr. Example Lee" },
  { as: "front-desk", email: "desk@clinic.example.test", name: "Example Front Desk" },
  { as: "administrator", email: "admin@clinic.example.test", name: "Example Administrator" },
] as const

/** The made-up patient whose portal is a demo account. */
export const DEMO_PATIENT = { email: "maria.delgado@example.test" } as const

export type DemoAccount = (typeof DEMO_STAFF)[number]["as"] | "patient"

/** Every demo account's address, the patient's last. */
export const DEMO_EMAILS: readonly { as: DemoAccount; email: string }[] = [
  ...DEMO_STAFF.map((s) => ({ as: s.as, email: s.email })),
  { as: "patient", email: DEMO_PATIENT.email },
]

/** The demo account `email` and `password` log in to, if any (K2, K9). The
 *  address is read as a visitor might type it (any case, spaces around it).
 *  Every comparison is made, each in constant time on SHA-256 digests, so
 *  the answer takes as long whichever part is wrong; nothing is read from the
 *  database, so a wrong guess costs nothing. */
export function demoAccount(email: string, password: string, demoPassword: string): DemoAccount | undefined {
  const address = email.trim().toLowerCase()
  const passwordMatches = same(password, demoPassword)
  let found: DemoAccount | undefined
  for (const account of DEMO_EMAILS) if (same(address, account.email)) found = account.as
  return passwordMatches ? found : undefined
}

function same(a: string, b: string): boolean {
  const digest = (s: string) => createHash("sha256").update(s).digest()
  return timingSafeEqual(digest(a), digest(b))
}

/** The examples on "Try a patient message", all from Maria Delgado (made
 *  up), whose record holds metformin and an A1c result. Claude's answers to
 *  the routine ones are recorded (`demo/recorded/`), so they work with no
 *  key or past the day's cap. */
export const TRY_EXAMPLES = [
  {
    label: "Chest pain (a red flag)",
    patient: "ecc-p01",
    subject: "Feeling awful today",
    text: "I've had chest pain since this morning and it gets worse when I walk up the stairs. Should I just wait for my next visit?",
  },
  {
    label: "A refill",
    patient: "ecc-p01",
    subject: "Metformin refill",
    text: "Hi, I'm almost out of my metformin. Could you send a refill to my usual pharmacy? Thank you.",
  },
  {
    label: "A test result",
    patient: "ecc-p01",
    subject: "My A1c result",
    text: "I saw my A1c result in the portal. Is that number good or bad for me?",
  },
] as const

export type ResetReason = "start" | "visitor" | "nightly"

/** A reset done, or refused within the cooldown with when the next is possible. */
export type Reset = { ok: true } | { ok: false; nextAt: Date }

export interface DemoDeps {
  /** The home database: the demo's bookkeeping, and where its databases are made. */
  homeUrl: string
  clock: Clock
  fhir: FhirServer
  settings: DemoSettings
  /** Claude with the owner's key, or `null` with no key. */
  live: Model | null
  /** Claude's recorded answers, which draft the made-up inbox at each reset. */
  recorded: Model
  /** How long the old demo stays open after a reset, so requests under way
   *  can finish, before it is dropped (default 15 seconds). */
  retireAfterMs?: number
}

export class DemoMode {
  readonly #deps: DemoDeps
  readonly #home: Db
  readonly #prefix: string
  #db: Db | undefined
  #database = ""
  #resetting: Promise<Reset> | undefined
  #retiring: Promise<void> = Promise.resolve()

  private constructor(deps: DemoDeps, home: Db, prefix: string) {
    this.#deps = deps
    this.#home = home
    this.#prefix = prefix
  }

  /** Starts on the demo database the last reset made, or a fresh one; drops
   *  any other left behind (by a crash mid-reset, say). */
  static async start(deps: DemoDeps): Promise<DemoMode> {
    const homeName = decodeURIComponent(new URL(deps.homeUrl).pathname.slice(1))
    if (!/^[a-z0-9_]{1,39}$/.test(homeName) || homeName.includes("_demo_"))
      throw new Error(
        `the home database's name must be at most 39 of a-z, 0-9 and _, without "_demo_": ${homeName}`,
      )
    const home = open(deps.homeUrl)
    await migrate(home)
    const demo = new DemoMode(deps, home, `${homeName}_demo_`)
    const last = (
      await home.query<{ database: string }>(
        `select r.database from demo_resets r join pg_database d on d.datname = r.database
         order by r.id desc limit 1`,
      )
    ).rows[0]
    if (last) {
      demo.#db = open(demo.#url(last.database))
      demo.#database = last.database
      await migrate(demo.#db)
    } else {
      await demo.reset("start")
    }
    await demo.#dropOthers()
    return demo
  }

  /** The current demo's database. */
  get db(): Db {
    if (!this.#db) throw new Error("the demo has no database yet")
    return this.#db
  }

  /** Every demo account's password, for the login page to show. */
  get password(): string {
    return this.#deps.settings.password
  }

  /** The demo account `email` and `password` log in to, if any (K9). */
  account(email: string, password: string): DemoAccount | undefined {
    return demoAccount(email, password, this.#deps.settings.password)
  }

  /** How long after one reset a visitor may ask for the next. */
  get cooldownMinutes(): number {
    return this.#deps.settings.cooldownMinutes
  }

  /** The current demo database's name. */
  get database(): string {
    return this.#database
  }

  /** When the last reset was, and when a visitor may ask for the next. */
  async resets(): Promise<{ lastAt: Date | null; nextAt: Date }> {
    const lastAt =
      (await this.#home.query<{ at: Date }>("select at from demo_resets order by id desc limit 1")).rows[0]
        ?.at ?? null
    const nextAt = new Date(
      (lastAt ?? this.#deps.clock.now()).getTime() + this.#deps.settings.cooldownMinutes * 60_000,
    )
    return { lastAt, nextAt }
  }

  /** A fresh demo. A visitor's is refused within the cooldown, saying when
   *  the next is possible. One asked for while another runs shares its
   *  outcome, refusal or failure included. */
  async reset(reason: ResetReason): Promise<Reset> {
    if (this.#resetting) return await this.#resetting
    // Claimed before anything is awaited, so two at once make one demo.
    const work = this.#checkAndReplace(reason)
    this.#resetting = work
    try {
      return await work
    } finally {
      this.#resetting = undefined
    }
  }

  async #checkAndReplace(reason: ResetReason): Promise<Reset> {
    if (reason === "visitor") {
      const { lastAt, nextAt } = await this.resets()
      if (lastAt && nextAt > this.#deps.clock.now()) return { ok: false, nextAt }
    }
    await this.#replace(reason)
    return { ok: true }
  }

  /** Resets once each night, at the set hour (UTC), by the Clock; `true` if it did. */
  async nightly(): Promise<boolean> {
    const now = this.#deps.clock.now()
    const due = new Date(now)
    due.setUTCHours(this.#deps.settings.nightlyResetUtcHour, 0, 0, 0)
    if (due > now) due.setUTCDate(due.getUTCDate() - 1)
    const { lastAt } = await this.resets()
    if (lastAt && lastAt >= due) return false
    return (await this.reset("nightly")).ok
  }

  /** The model for messages visitors enter: Claude live while the day's
   *  count is under the cap; past it (or with no key) Claude's recorded
   *  answer if one exists; else none, and the message waits for a person (K5). */
  model(): DemoModel {
    return new DemoModel(this.#deps.live, this.#deps.recorded, () =>
      this.#take("model-call", this.#deps.settings.dailyModelCalls),
    )
  }

  /** Counts one message a visitor entered; `false` past the day's limit. */
  takeMessage(): Promise<boolean> {
    return this.#take("message", this.#deps.settings.dailyMessages)
  }

  /** What the banner says: live calls today against the cap, and the resets. */
  async status(): Promise<{
    live: boolean
    liveCallsToday: number
    dailyModelCalls: number
    lastResetAt: Date | null
    nextResetAt: Date
  }> {
    const used = await this.#home.query<{ count: number }>(
      "select count from demo_counts where day = $1 and what = 'model-call'",
      [this.#day()],
    )
    const { lastAt, nextAt } = await this.resets()
    return {
      live: this.#deps.live !== null,
      liveCallsToday: used.rows[0]?.count ?? 0,
      dailyModelCalls: this.#deps.settings.dailyModelCalls,
      lastResetAt: lastAt,
      nextResetAt: nextAt,
    }
  }

  /** Takes one of the day's `cap`, by the Clock's day (UTC); `false` if none is left. */
  async #take(what: "model-call" | "message", cap: number): Promise<boolean> {
    if (cap <= 0) return false
    const taken = await this.#home.query(
      `insert into demo_counts (day, what, count) values ($1, $2, 1)
       on conflict (day, what) do update set count = demo_counts.count + 1 where demo_counts.count < $3
       returning count`,
      [this.#day(), what, cap],
    )
    return taken.rowCount === 1
  }

  #day(): string {
    return this.#deps.clock.now().toISOString().slice(0, 10)
  }

  /** Resolves once every old demo is dropped. */
  retired(): Promise<void> {
    return this.#retiring
  }

  /** Ends the connections; with `dropDemo`, drops the demo database too (tests). */
  async close({ dropDemo }: { dropDemo: boolean }): Promise<void> {
    await this.#retiring
    await this.#db?.end()
    if (dropDemo && this.#database) await this.#drop(this.#database)
    await this.#home.end()
  }

  async #replace(reason: ResetReason): Promise<void> {
    const { clock, fhir, recorded } = this.#deps
    const stamp = clock.now().toISOString().replace(/\D/g, "").slice(0, 14)
    const name = `${this.#prefix}${stamp}${randomBytes(2).toString("hex")}`
    await this.#home.query(`create database ${name}`)
    const db = open(this.#url(name))
    try {
      await migrate(db)
      for (const staff of DEMO_STAFF) {
        await db.query("insert into staff (email, name, role) values ($1, $2, $3)", [
          staff.email,
          staff.name,
          staff.as,
        ])
      }
      await fetchAndTakeIn({ db, clock, model: recorded }, fhir, "demo reset")
      await this.#home.query("insert into demo_resets (at, database, reason) values ($1, $2, $3)", [
        clock.now(),
        name,
        reason,
      ])
    } catch (error) {
      await db.end()
      await this.#drop(name)
      throw error
    }
    const old = { db: this.#db, database: this.#database }
    this.#db = db
    this.#database = name
    if (old.db) this.#retire(old.db, old.database)
    // With no wait (tests), the reset ends with the old demo gone.
    if (this.#deps.retireAfterMs === 0) await this.#retiring
  }

  /** Drops the old demo once requests under way have had time to finish. */
  #retire(db: Db, database: string): void {
    const wait = this.#deps.retireAfterMs ?? 15_000
    this.#retiring = this.#retiring
      .then(() => new Promise((resolve) => setTimeout(resolve, wait)))
      .then(() => db.end())
      .then(() => this.#drop(database))
      .catch((error: unknown) => {
        console.error("dropping the old demo failed:", error instanceof Error ? error.message : error)
      })
  }

  async #dropOthers(): Promise<void> {
    const others = await this.#home.query<{ datname: string }>(
      "select datname from pg_database where left(datname, $1) = $2 and datname <> $3",
      [this.#prefix.length, this.#prefix, this.#database],
    )
    for (const { datname } of others.rows) if (this.#made(datname)) await this.#drop(datname)
  }

  async #drop(name: string): Promise<void> {
    if (!this.#made(name)) return
    await this.#home.query(`drop database if exists ${name} with (force)`)
  }

  /** Whether `name` is one this demo's resets make: the prefix, the time and
   *  four hex digits, and nothing else. Only those are ever dropped. */
  #made(name: string): boolean {
    return name.startsWith(this.#prefix) && /^\d{14}[0-9a-f]{4}$/.test(name.slice(this.#prefix.length))
  }

  #url(database: string): string {
    const url = new URL(this.#deps.homeUrl)
    url.pathname = `/${database}`
    return url.toString()
  }
}

/** A pool for the demo's databases. Dropping an old demo ends its
 *  connections on purpose, and the database server may end an idle one at
 *  any time; neither may stop the server (pg takes a new one when needed). */
function open(url: string): Db {
  const db = connect(url)
  db.on("error", () => undefined)
  return db
}

const LIMIT_REACHED =
  "today's demo limit for live AI is reached and this message has no recorded answer, so write the reply by hand"
const NO_LIVE_MODEL =
  "this demo has no live AI and this message has no recorded answer, so write the reply by hand"

/** One message's model in the demo, keeping how each question was answered. */
export class DemoModel implements Model {
  readonly name: string
  /** How each question was answered, in order. */
  readonly used: ("live" | "recorded")[] = []

  constructor(
    private readonly live: Model | null,
    private readonly recorded: Model,
    private readonly takeCall: () => Promise<boolean>,
  ) {
    this.name = live?.name ?? recorded.name
  }

  async ask(question: Question): Promise<Answer> {
    let liveFailed: Error | undefined
    if (this.live && (await this.takeCall())) {
      try {
        const answer = await this.live.ask(question)
        this.used.push("live")
        return answer
      } catch (error) {
        // An outage or a refusal: a recorded answer still serves, if there is one.
        liveFailed = error instanceof Error ? error : new Error(String(error))
      }
    }
    let answer: Answer
    try {
      answer = await this.recorded.ask(question)
    } catch {
      if (liveFailed !== undefined) throw liveFailed
      throw new ModelUnavailable(this.live ? LIMIT_REACHED : NO_LIVE_MODEL)
    }
    this.used.push("recorded")
    return answer
  }
}
