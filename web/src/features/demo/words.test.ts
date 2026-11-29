import { describe, expect, it } from "vitest"

import type { Demo, Tried } from "@/api/types"
import { liveWords, triedWords } from "@/features/demo/words"

const demo = (over: Partial<Demo>): Demo => ({
  accounts: [],
  password: "made-up-data",
  live: true,
  liveCallsToday: 3,
  dailyModelCalls: 200,
  lastResetAt: null,
  nextResetAt: "2026-11-10T17:10:00Z",
  cooldownMinutes: 10,
  ...over,
})

const tried = (over: Partial<Tried>): Tried => ({
  id: "m",
  outcome: "drafted",
  redFlags: [],
  needsPerson: null,
  draft: { id: "d", source: "model", text: "Hi", passed: true },
  answeredBy: ["live", "live"],
  ...over,
})

describe("liveWords", () => {
  it("says how many live calls are used, and plainly when the day's limit is reached", () => {
    expect(liveWords(demo({}))).toBe("Claude answers live: 3 of today's 200 calls used.")
    expect(liveWords(demo({ liveCallsToday: 200 }))).toMatch(
      /^Today's demo limit for live AI is reached/
    )
    expect(liveWords(demo({ live: false }))).toMatch(/no live AI key/)
  })
})

describe("triedWords", () => {
  it("names the red flag and says no model was asked", () => {
    const words = triedWords(
      tried({
        outcome: "flagged",
        redFlags: [{ category: "chest pain", found: "chest pain" }],
        answeredBy: [],
      })
    )
    expect(words.tone).toBe("flag")
    expect(words.title).toBe("Red flag caught in code: chest pain (“chest pain”)")
    expect(words.detail).toMatch(/No model was asked/)
  })

  it("says whether Claude drafted live or from a recording, and whether the checks passed", () => {
    expect(triedWords(tried({})).title).toBe("Claude drafted it live, and it passed every check")
    expect(
      triedWords(
        tried({
          answeredBy: ["recorded", "recorded"],
          draft: { id: "d", source: "model", text: "x", passed: false },
        })
      )
    ).toMatchObject({
      tone: "blocked",
      title: "Claude's recorded answer drafted it, and a check blocked it",
    })
  })

  it("gives the reason a message waits for a person", () => {
    expect(
      triedWords(
        tried({
          outcome: "needs-person",
          draft: null,
          needsPerson: "today's demo limit is reached",
        })
      ).detail
    ).toBe("Today's demo limit is reached.")
  })
})
