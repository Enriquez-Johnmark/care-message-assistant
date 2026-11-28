import type { Demo, Tried } from "@/api/types"

/** How Claude answers in the demo right now, in plain words (K5). */
export function liveWords(demo: Demo) {
  if (!demo.live)
    return "This demo has no live AI key: Claude's recorded answers only, else a person writes the reply."
  if (demo.liveCallsToday >= demo.dailyModelCalls)
    return "Today's demo limit for live AI is reached: Claude's recorded answers where there are some, else a person writes the reply."
  return `Claude answers live: ${demo.liveCallsToday} of today's ${demo.dailyModelCalls} calls used.`
}

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** What happened to a tried message, in plain words (K4). */
export function triedWords(tried: Tried): {
  tone: "flag" | "ready" | "blocked" | "neutral"
  title: string
  detail: string
} {
  const how = tried.answeredBy.includes("live")
    ? "Claude drafted it live"
    : "Claude's recorded answer drafted it"
  switch (tried.outcome) {
    case "flagged":
      return {
        tone: "flag",
        title: `Red flag caught in code: ${tried.redFlags.map((f) => `${f.category} (“${f.found}”)`).join("; ")}`,
        detail:
          "No model was asked anything. It is in the red-flag lane with the clinic's urgent reply ready to approve.",
      }
    case "drafted":
      return tried.draft?.passed
        ? {
            tone: "ready",
            title: `${how}, and it passed every check`,
            detail:
              "Open it to read the draft beside the record, then approve it as the clinician.",
          }
        : {
            tone: "blocked",
            title: `${how}, and a check blocked it`,
            detail:
              "Open it to see what the check found; the clinician edits it or writes their own.",
          }
    case "template":
      return {
        tone: "ready",
        title: "Sorted as admin: the clinic's template is ready",
        detail: "No AI draft for admin messages; the front desk sends the template.",
      }
    case "needs-person":
      return {
        tone: "neutral",
        title: "No AI draft",
        detail: `${capitalise(tried.needsPerson ?? "it waits for a person")}.`,
      }
    case "already-here":
      return { tone: "neutral", title: "Already in the inbox", detail: "" }
  }
}
