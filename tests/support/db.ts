/** A fresh database for a test, with every migration applied, dropped when
 *  the test finishes. */

import { randomUUID } from "node:crypto"

import pg from "pg"
import { onTestFinished } from "vitest"

import { connect, migrate, type Db } from "../../src/store/db.ts"

const base =
  process.env["DATABASE_URL"] ?? "postgres://care_messages:care_messages@localhost:5432/care_messages"

export async function freshDb(): Promise<Db> {
  const name = `test_${randomUUID().replaceAll("-", "")}`
  const admin = new pg.Client({ connectionString: base })
  await admin.connect()
  await admin.query(`create database ${name}`)
  await admin.end()
  const url = new URL(base)
  url.pathname = `/${name}`
  const db = connect(url.toString())
  // The drop below ends any connection still closing; that is expected.
  db.on("error", () => undefined)
  await migrate(db)
  onTestFinished(async () => {
    await db.end()
    await dropSoon(name)
  })
  return db
}

/** Drops a test's database. A server process of another role (autovacuum,
 *  say) can briefly hold it, so it is tried a few times; a database left
 *  behind never fails the test. */
async function dropSoon(name: string): Promise<void> {
  const cleanup = new pg.Client({ connectionString: base })
  await cleanup.connect()
  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        await cleanup.query(`drop database if exists ${name} with (force)`)
        return
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1)))
      }
    }
  } finally {
    await cleanup.end()
  }
}

/** The address of a database from `freshDb`, e.g. to make others beside it. */
export const urlOf = (db: Db): string => db.options.connectionString ?? base
