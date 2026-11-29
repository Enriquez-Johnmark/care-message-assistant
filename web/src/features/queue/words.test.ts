import { describe, expect, it } from "vitest"

import type { QueueRow } from "@/api/types"
import { laneLine, replyState, rowType, summary } from "@/features/queue/words"

const row = (over: Partial<QueueRow>): QueueRow => ({
  id: "1",
  patient: "A made-up patient",
  subject: "A subject",
  sentAt: "2026-11-10T09:00:00Z",
  type: "medication",
  urgency: "routine",
  redFlags: [],
  needsPerson: null,
  draftSource: "model",
  draftPassed: true,
  ...over,
})

const flagged = row({
  type: null,
  urgency: "urgent",
  redFlags: [{ category: "chest pain", found: "chest hurts" }],
  draftSource: "urgent-template",
})

describe("the inbox's words", () => {
  it("b2 says a flagged message was kept from Claude, with the clinic's urgent reply ready", () => {
    expect(rowType(flagged)).toBe("Kept from Claude")
    expect(replyState(flagged)).toEqual({ tone: "flag", words: "Clinic’s urgent reply ready" })
  })

  it("names the type of a sorted message, and of one Claude couldn't sort", () => {
    expect(rowType(row({ type: "test-result" }))).toBe("Test result")
    expect(rowType(row({ type: null, needsPerson: "no model is set up" }))).toBe("Not sorted")
  })

  it("says where each other reply stands", () => {
    expect(replyState(row({}))).toEqual({ tone: "ready", words: "Ready to review" })
    expect(replyState(row({ draftPassed: false }))).toEqual({
      tone: "blocked",
      words: "Blocked by a check",
    })
    expect(replyState(row({ draftSource: null, draftPassed: null }))).toEqual({
      tone: "neutral",
      words: "Needs a person",
    })
  })

  it("says in one line what each lane means", () => {
    expect(laneLine("urgent")).toBe("Code caught these before any model saw them.")
    expect(laneLine("soon")).toMatch(/today/)
    expect(laneLine("routine")).toMatch(/oldest first/)
  })

  it("counts the inbox by where each reply stands, leaving out what has none", () => {
    expect(summary([flagged, flagged, row({}), row({ draftPassed: false }), row({})])).toEqual([
      { tone: "flag", count: 2, words: "red flags" },
      { tone: "ready", count: 2, words: "ready to review" },
      { tone: "blocked", count: 1, words: "blocked by a check" },
    ])
    expect(summary([flagged, row({ draftSource: null, draftPassed: null })])).toEqual([
      { tone: "flag", count: 1, words: "red flag" },
      { tone: "neutral", count: 1, words: "needs a person" },
    ])
  })
})
