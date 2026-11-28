import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { api } from "@/api/client"
import type { Guidance } from "@/api/types"
import { useMe } from "@/app/queries"
import { guidanceKeys } from "@/app/query-keys"
import { PageHeader } from "@/components/page-header"
import { QueryError } from "@/components/query-error"
import { SaveError } from "@/components/save-error"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"

/** C4: the clinic's written guidance for replies. Each change makes a new
 *  version; each draft records the version it was written with. Only the
 *  administrator changes it. */
export function GuidancePage() {
  const me = useMe()
  const guidance = useQuery({
    queryKey: guidanceKeys.current(),
    queryFn: () => api<Guidance>("GET", "/api/guidance"),
  })
  const isAdmin = me.data?.who === "staff" && me.data.role === "administrator"
  return (
    <>
      <PageHeader
        title="Guidance"
        description="The clinic's own instructions, given to the model with every draft. The model never sees who the patient is."
      />
      {guidance.isPending ? (
        <Skeleton className="h-64 w-full max-w-[80ch]" />
      ) : guidance.isError ? (
        <QueryError error={guidance.error} />
      ) : isAdmin ? (
        <Editor key={guidance.data.version} current={guidance.data} />
      ) : (
        <div className="flex max-w-[80ch] flex-col rounded-lg border bg-card">
          <p className="border-b px-4 py-2.5 text-sm font-medium">
            Version {guidance.data.version}
          </p>
          <p className="px-4 py-3.5 text-read whitespace-pre-wrap">{guidance.data.text}</p>
        </div>
      )}
    </>
  )
}

function Editor({ current }: { current: Guidance }) {
  const [text, setText] = useState(current.text)
  const queryClient = useQueryClient()
  const save = useMutation({
    mutationFn: () => api<Guidance>("POST", "/api/guidance", { text }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: guidanceKeys.current() }),
  })
  return (
    <form
      className="flex max-w-[80ch] flex-col rounded-lg border bg-card transition-[border-color,box-shadow] duration-150 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/40"
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
    >
      <label htmlFor="guidance" className="border-b px-4 py-2.5 text-sm font-medium">
        Version {current.version}
      </label>
      <Textarea
        id="guidance"
        className="rounded-none border-0 bg-transparent px-4 py-3.5 text-read focus-visible:ring-0 md:text-read"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={10}
      />
      <div className="flex flex-col gap-3 rounded-b-lg border-t bg-muted/50 px-4 py-3">
        <div>
          <Button type="submit" disabled={save.isPending || text.trim() === current.text}>
            {save.isPending ? <Spinner data-icon="inline-start" /> : null}
            Save as a new version
          </Button>
        </div>
        {save.isError ? <SaveError error={save.error} /> : null}
      </div>
    </form>
  )
}
