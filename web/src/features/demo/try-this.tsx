import type { Role } from "@/api/types"

const lines: Record<Role, string> = {
  clinician:
    "Try this: open a red-flag message to see what code caught before any model saw it, then open one marked “Ready to review” and approve Claude’s draft. Or press “Try a patient message” to send one of your own.",
  "front-desk":
    "Try this: open an admin message and send the clinic’s template. Clinical replies are the clinician’s to approve, so you can’t approve those.",
  administrator:
    "Try this: open Activity to see every step logged, or Guidance to change what Claude is told. Then press “Try a patient message” to send one.",
}

/** The first thing to do, for whoever entered the demo (K2). */
export function TryThis({ role }: { role: Role }) {
  return <p className="max-w-[90ch] text-sm font-medium text-primary">{lines[role]}</p>
}
