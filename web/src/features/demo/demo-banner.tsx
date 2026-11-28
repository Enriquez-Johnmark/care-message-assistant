import { FlaskConicalIcon, RotateCcwIcon } from "lucide-react"
import { Link } from "react-router"

import { ApiError } from "@/api/client"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { formatDateTime } from "@/lib/dates"
import { useDemo, useReset } from "@/features/demo/queries"
import { liveWords } from "@/features/demo/words"

/** On every page in demo mode (K2): what this is, how Claude answers today,
 *  another account, and "Reset demo" with its cooldown said plainly (K6).
 *  Outside demo mode it is nothing. */
export function DemoBanner() {
  const demo = useDemo()
  const reset = useReset()
  if (!demo.data) return null
  const refused =
    reset.error instanceof ApiError && reset.error.status === 429
      ? `Reset is possible again at ${formatDateTime(demo.data.nextResetAt)} (once every ${demo.data.cooldownMinutes} minutes).`
      : reset.error?.message
  return (
    <div
      role="region"
      aria-label="Demo"
      className="border-b border-primary/20 bg-accent text-sm text-accent-foreground"
    >
      <div className="mx-auto flex max-w-[110rem] flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-1.5 md:px-6">
        <p className="flex items-center gap-2 font-medium">
          <FlaskConicalIcon aria-hidden className="size-4 shrink-0 text-primary" />
          Demo: made-up patients, made-up clinic.
        </p>
        <p className="text-muted-foreground">{liveWords(demo.data)}</p>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="ghost" size="sm" render={<Link to="/login" />} nativeButton={false}>
            Switch account
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => reset.mutate()}
            disabled={reset.isPending}
          >
            {reset.isPending ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <RotateCcwIcon data-icon="inline-start" />
            )}
            Reset demo
          </Button>
        </div>
        {refused ? (
          <p role="status" className="basis-full text-muted-foreground">
            {refused}
          </p>
        ) : null}
      </div>
    </div>
  )
}
