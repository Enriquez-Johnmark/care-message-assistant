import { LightbulbIcon } from "lucide-react"
import { useId } from "react"

import type { Role } from "@/api/types"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"

const steps: Record<Role, string[]> = {
  clinician: [
    "Open a red-flag message: code caught it before any model saw it, and the clinic’s urgent reply is ready.",
    "Open one marked “Ready to review”, read Claude’s draft beside the patient’s record, and approve it.",
    "Press “Try a patient message” to send one of your own.",
  ],
  "front-desk": [
    "Open an admin message and send the clinic’s template.",
    "Open a clinical one: those are the clinician’s to approve, so you can’t approve it.",
  ],
  administrator: [
    "Open Activity to see every step logged.",
    "Open Guidance to change what Claude is told.",
    "Press “Try a patient message” to send one.",
  ],
}

/** The first things to do, in numbered steps, for whoever entered the demo
 *  (K2). */
export function TryThis({ role }: { role: Role }) {
  const title = useId()
  return (
    <Alert
      role="note"
      aria-labelledby={title}
      className="max-w-[90ch] border-primary/20 bg-accent *:[svg]:text-primary"
    >
      <LightbulbIcon />
      <AlertTitle id={title} className="font-semibold">
        Try this
      </AlertTitle>
      <AlertDescription className="text-foreground/85">
        <ol className="mt-1 flex list-decimal flex-col gap-1 pl-5 marker:font-semibold marker:text-primary">
          {steps[role].map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </AlertDescription>
    </Alert>
  )
}
