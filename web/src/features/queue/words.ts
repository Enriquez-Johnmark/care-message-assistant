import type { QueueRow } from "@/api/types"
import { typeLabel } from "@/lib/labels"

/** The tones the inbox's statuses come in (see `Status`). */
export type Tone = "flag" | "ready" | "blocked" | "neutral"

/** A row's type: a flagged message never reaches the model (B2), so it has
 *  no type, and says why. */
export function rowType(row: QueueRow) {
  return row.redFlags.length > 0 ? "Kept from Claude" : typeLabel(row.type)
}

/** Where a row's reply stands, in a tone and words. */
export function replyState(row: QueueRow): { tone: Tone; words: string } {
  if (row.redFlags.length > 0) return { tone: "flag", words: "Clinic’s urgent reply ready" }
  if (row.draftSource === null) return { tone: "neutral", words: "Needs a person" }
  return row.draftPassed
    ? { tone: "ready", words: "Ready to review" }
    : { tone: "blocked", words: "Blocked by a check" }
}

const lines: Record<QueueRow["urgency"], string> = {
  urgent: "Code caught these before any model saw them.",
  soon: "Claude sorted these as needing an answer today.",
  routine: "Everything else, oldest first.",
}

/** What a lane means, in one line under its name. */
export function laneLine(urgency: QueueRow["urgency"]) {
  return lines[urgency] ?? lines.routine
}

const counted: { tone: Tone; one: string; many: string }[] = [
  { tone: "flag", one: "red flag", many: "red flags" },
  { tone: "ready", one: "ready to review", many: "ready to review" },
  { tone: "blocked", one: "blocked by a check", many: "blocked by a check" },
  { tone: "neutral", one: "needs a person", many: "need a person" },
]

/** The inbox in one line: how many rows stand where, leaving out a zero. */
export function summary(rows: QueueRow[]) {
  return counted
    .map(({ tone, one, many }) => {
      const count = rows.filter((row) => replyState(row).tone === tone).length
      return { tone, count, words: count === 1 ? one : many }
    })
    .filter(({ count }) => count > 0)
}
