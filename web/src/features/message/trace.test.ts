import { describe, expect, it } from "vitest"

import type { Facts } from "@/api/types"
import { splitSentences, traceDraft } from "@/features/message/trace"

const facts: Facts = {
  conditions: [
    { name: "type 2 diabetes", since: "2018-03-01" },
    { name: "hypertension", since: "2015-06-10" },
  ],
  medications: [
    { name: "metformin", dose: "500 mg", frequency: "twice a day" },
    { name: "lisinopril", dose: "10 mg", frequency: "once a day" },
  ],
  allergies: [{ substance: "penicillin", reaction: "rash" }],
  observations: [
    { name: "Hemoglobin A1c", value: 7.4, unit: "%", date: "2026-09-14", low: 4, high: 5.6 },
    { name: "Systolic blood pressure", value: 138, unit: "mmHg", date: "2026-09-14" },
    { name: "TSH", value: 2, unit: "mIU/L", date: "2026-09-14" },
  ],
  appointments: [
    { start: "2026-11-24T17:30:00Z", kind: "follow-up visit", with: "Dr. Example Lee" },
  ],
}

describe("splitSentences", () => {
  it("splits at the end of each sentence and line, keeping every character", () => {
    const text = "Hi {first_name}, thanks.\nYour A1c was 7.4 last time! Is that ok? Call us"
    const sentences = splitSentences(text)
    expect(sentences.join("")).toBe(text)
    expect(sentences.map((s) => s.trim())).toEqual([
      "Hi {first_name}, thanks.",
      "Your A1c was 7.4 last time!",
      "Is that ok?",
      "Call us",
    ])
  })
})

describe("traceDraft", () => {
  it("links each sentence to the record lines it names, and leaves the rest unlinked", () => {
    const traced = traceDraft(
      "Hi {first_name}, thank you. Lisinopril is on your list. Your diabetes and your A1c of 7.4 matter. Keep checking your pressure. Your TSH is fine. See you at your follow-up visit.",
      facts
    )
    expect(traced.map((t) => t.factIds)).toEqual([
      [],
      ["medications-1"],
      ["conditions-0", "observations-0"],
      ["observations-1"],
      ["observations-2"],
      ["appointments-0"],
    ])
  })

  it("matches whole words only, and never a lone digit", () => {
    const traced = traceDraft("Take 2 steps. Metformins are not a word here.", facts)
    expect(traced.map((t) => t.factIds)).toEqual([[], []])
  })
})
