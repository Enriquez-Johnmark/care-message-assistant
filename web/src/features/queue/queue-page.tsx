import { CloudDownloadIcon, SirenIcon } from "lucide-react"
import { Link } from "react-router"

import type { QueueRow } from "@/api/types"
import { useMe } from "@/app/queries"
import { PageHeader } from "@/components/page-header"
import { QueryError } from "@/components/query-error"
import { SaveError } from "@/components/save-error"
import { Status } from "@/components/status"
import { urgencyLook } from "@/components/urgency"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { formatDateTime } from "@/lib/dates"
import { typeLabel, urgencyLabel } from "@/lib/labels"
import { cn } from "@/lib/utils"
import { triageLanes, type Lane } from "@/features/queue/lanes"
import { useFetch, useQueue } from "@/features/queue/queries"
import { useDemo } from "@/features/demo/queries"
import { TryMessage } from "@/features/demo/try-message"
import { TryThis } from "@/features/demo/try-this"

/** The care team's inbox (B3) in triage lanes: red flags first, each with
 *  the rule that caught it, then messages to look at today, then the rest,
 *  oldest first (the API's order). */
export function QueuePage() {
  const queue = useQueue()
  const me = useMe()
  const isAdmin = me.data?.who === "staff" && me.data.role === "administrator"
  const fetch = useFetch()
  const demo = useDemo()
  const inDemo = Boolean(demo.data) && me.data?.who === "staff"

  return (
    <>
      <PageHeader
        title="Inbox"
        description="Patients' portal messages, red flags first. Every reply is approved by a person before the patient sees it."
      >
        {isAdmin ? (
          <Button onClick={() => fetch.mutate(undefined)} disabled={fetch.isPending}>
            {fetch.isPending ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <CloudDownloadIcon data-icon="inline-start" />
            )}
            Fetch new messages
          </Button>
        ) : null}
      </PageHeader>
      {inDemo && me.data?.who === "staff" ? <TryThis role={me.data.role} /> : null}
      {inDemo ? <TryMessage /> : null}
      {fetch.isError ? <SaveError error={fetch.error} /> : null}
      {fetch.isSuccess ? (
        <p role="status" className="text-sm text-muted-foreground">
          Fetched {fetch.data.patients} patients&rsquo; records.{" "}
          {Object.values(fetch.data.messages).reduce((a, b) => a + b, 0) -
            (fetch.data.messages["already-here"] ?? 0)}{" "}
          new messages, {fetch.data.messages["flagged"] ?? 0} with a red flag.
        </p>
      ) : null}
      {queue.isPending ? (
        <div className="flex flex-col gap-2 rounded-lg border bg-card p-3" aria-hidden>
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-6 w-full" />
          ))}
        </div>
      ) : queue.isError ? (
        <QueryError error={queue.error} />
      ) : queue.data.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No messages waiting</EmptyTitle>
            <EmptyDescription>New portal messages appear here as they arrive.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="overflow-hidden rounded-lg border bg-card">
          <Table containerClassName="px-0">
            <TableHeader>
              <TableRow>
                <TableHead className="w-0 px-3">Priority</TableHead>
                <TableHead>Patient</TableHead>
                <TableHead className="hidden md:table-cell">Message</TableHead>
                <TableHead className="hidden xl:table-cell">Type</TableHead>
                <TableHead className="hidden sm:table-cell">Reply</TableHead>
                <TableHead className="hidden pr-4 sm:table-cell">Sent</TableHead>
              </TableRow>
            </TableHeader>
            {triageLanes(queue.data).map((lane) => (
              <TableBody key={lane.urgency} className="border-t-2 first-of-type:border-t-0">
                {lane.rows.map((row, index) => (
                  <TableRow key={row.id}>
                    {index === 0 ? <LaneHeader lane={lane} /> : null}
                    <TableCell className="pr-3 whitespace-normal sm:pr-2">
                      <Link
                        to={`/messages/${row.id}`}
                        className="font-medium underline-offset-4 hover:underline"
                      >
                        {row.patient}
                      </Link>
                      <span className="mt-0.5 block truncate text-muted-foreground md:hidden">
                        {row.subject}
                      </span>
                      <FlagRule row={row} className="md:hidden" />
                      <span className="mt-1 block sm:hidden">
                        <ReplyState row={row} />
                      </span>
                    </TableCell>
                    <TableCell className="hidden max-w-80 md:table-cell">
                      <span className="block truncate">{row.subject}</span>
                      <FlagRule row={row} />
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground xl:table-cell">
                      {typeLabel(row.type)}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <ReplyState row={row} />
                    </TableCell>
                    <TableCell className="hidden pr-4 text-muted-foreground sm:table-cell">
                      {formatDateTime(row.sentAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            ))}
          </Table>
        </div>
      )}
    </>
  )
}

/** The lane's name down its first column: a row-group header, so each row
 *  is read with its priority. */
function LaneHeader({ lane }: { lane: Lane }) {
  const look = urgencyLook[lane.urgency]
  const Icon = look.icon
  const count = lane.rows.length
  return (
    <th
      scope="rowgroup"
      rowSpan={count}
      className={cn("border-r px-3 py-2.5 text-left align-top font-normal", look.tint)}
    >
      <span className={cn("flex items-center gap-1.5 font-semibold whitespace-nowrap", look.ink)}>
        <Icon aria-hidden className="size-3.5 shrink-0" />
        {urgencyLabel(lane.urgency).label}
      </span>
      <span className="mt-0.5 block text-xs whitespace-nowrap text-muted-foreground">
        {count} {count === 1 ? "message" : "messages"}
      </span>
    </th>
  )
}

/** On a flagged row, the rule that caught it and the words it found. */
function FlagRule({ row, className }: { row: QueueRow; className?: string }) {
  if (row.redFlags.length === 0) return null
  return (
    <span className={cn("mt-0.5 flex items-start gap-1 text-xs text-flag-ink", className)}>
      <SirenIcon aria-hidden className="mt-px size-3 shrink-0" />
      <span className="min-w-0">
        {row.redFlags.map((f) => `${capitalise(f.category)}: \u201c${f.found}\u201d`).join("; ")}
      </span>
    </span>
  )
}

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

function ReplyState({ row }: { row: QueueRow }) {
  if (row.redFlags.length > 0) return <Status tone="flag">Urgent reply ready</Status>
  if (row.draftSource === null) return <Status tone="neutral">Needs a person</Status>
  return row.draftPassed ? (
    <Status tone="ready">Ready to review</Status>
  ) : (
    <Status tone="blocked">Blocked by a check</Status>
  )
}
