import { ClockIcon, InboxIcon, SirenIcon, type LucideIcon } from "lucide-react"

import type { QueueRow } from "@/api/types"
import { urgencyLabel } from "@/lib/labels"
import { cn } from "@/lib/utils"

/** Triage's three colours: a tint for the lane, an ink for words on it, and
 *  an icon, so colour is never the only sign. Used for urgency only. */
export const urgencyLook: Record<
  QueueRow["urgency"],
  { icon: LucideIcon; tint: string; ink: string; edge: string }
> = {
  urgent: { icon: SirenIcon, tint: "bg-flag-tint", ink: "text-flag-ink", edge: "border-flag/35" },
  soon: { icon: ClockIcon, tint: "bg-soon-tint", ink: "text-soon-ink", edge: "border-soon/60" },
  routine: {
    icon: InboxIcon,
    tint: "bg-routine-tint",
    ink: "text-routine-ink",
    edge: "border-routine/40",
  },
}

/** A message's priority as a small chip in its lane's colours. */
export function UrgencyChip({ urgency }: { urgency: QueueRow["urgency"] }) {
  const look = urgencyLook[urgency] ?? urgencyLook.routine
  const Icon = look.icon
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1.5 rounded-sm border px-2 text-xs font-semibold",
        look.tint,
        look.ink,
        look.edge
      )}
    >
      <Icon aria-hidden className="size-3.5" />
      {urgencyLabel(urgency).label}
    </span>
  )
}
