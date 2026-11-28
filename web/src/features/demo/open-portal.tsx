import { ExternalLinkIcon } from "lucide-react"

import { SaveError } from "@/components/save-error"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useDemo, useEnter } from "@/features/demo/queries"

/** In demo mode, a sent reply's way into that patient's portal (K8): a real
 *  patient logs in by an emailed link, which a visitor can't receive. */
export function OpenPortal({ messageId, patient }: { messageId: string; patient: string }) {
  const demo = useDemo()
  const enter = useEnter()
  if (!demo.data) return null
  return (
    <div className="mt-3 flex flex-col gap-2">
      <div>
        <Button
          variant="outline"
          size="sm"
          disabled={enter.isPending}
          onClick={() => enter.mutate({ as: "patient", messageId })}
        >
          {enter.isPending ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <ExternalLinkIcon data-icon="inline-start" />
          )}
          Open {patient}&rsquo;s portal (demo only)
        </Button>
      </div>
      {enter.isError ? <SaveError error={enter.error} /> : null}
    </div>
  )
}
