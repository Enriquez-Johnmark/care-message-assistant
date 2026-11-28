import { describe, expect, it } from "vitest"

import type { QueueRow } from "@/api/types"
import { triageLanes } from "@/features/queue/lanes"

const row = (id: string, urgency: string): QueueRow => ({
  id,
  patient: "A made-up patient",
  subject: "A subject",
  sentAt: "2026-11-10T09:00:00Z",
  type: null,
  urgency: urgency as QueueRow["urgency"],
  redFlags: [],
  needsPerson: null,
  draftSource: null,
  draftPassed: null,
})

describe("triageLanes", () => {
  it("puts red flags first, then today, then routine, keeping the API's order in each", () => {
    const lanes = triageLanes([
      row("1", "routine"),
      row("2", "urgent"),
      row("3", "soon"),
      row("4", "routine"),
      row("5", "urgent"),
    ])
    expect(lanes.map((l) => [l.urgency, l.rows.map((r) => r.id)])).toEqual([
      ["urgent", ["2", "5"]],
      ["soon", ["3"]],
      ["routine", ["1", "4"]],
    ])
  })

  it("leaves out an empty lane and keeps a row of unknown urgency in routine", () => {
    const lanes = triageLanes([row("1", "odd")])
    expect(lanes.map((l) => [l.urgency, l.rows.map((r) => r.id)])).toEqual([["routine", ["1"]]])
  })
})
