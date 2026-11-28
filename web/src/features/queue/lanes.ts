import type { QueueRow } from "@/api/types"

type Urgency = QueueRow["urgency"]

export interface Lane {
  urgency: Urgency
  rows: QueueRow[]
}

const order: Urgency[] = ["urgent", "soon", "routine"]

/** The inbox as the handoff reads it: red flags, then today, then routine.
 *  The API already sends them in that order; this only groups them, keeping
 *  its order inside each lane. Empty lanes are left out. */
export function triageLanes(rows: QueueRow[]): Lane[] {
  const byUrgency = new Map<Urgency, QueueRow[]>(order.map((u) => [u, []]))
  for (const row of rows) {
    const lane = byUrgency.get(row.urgency) ?? byUrgency.get("routine")
    lane?.push(row)
  }
  return order
    .map((urgency) => ({ urgency, rows: byUrgency.get(urgency) ?? [] }))
    .filter((lane) => lane.rows.length > 0)
}
