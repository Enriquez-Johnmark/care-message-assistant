import { ChevronRightIcon, CloudDownloadIcon, SirenIcon } from "lucide-react"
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
import { urgencyLabel } from "@/lib/labels"
import { cn } from "@/lib/utils"
import { triageLanes, type Lane } from "@/features/queue/lanes"
import { useFetch, useQueue } from "@/features/queue/queries"
import { laneLine, replyState, rowType, summary, type Tone } from "@/features/queue/words"
import { useDemo } from "@/features/demo/queries"
import { TryMessage } from "@/features/demo/try-message"
import { TryThis } from "@/features/demo/try-this"

/** The care team's inbox (B3) in triage lanes: red flags first, each with
 *  the rule that caught it, then messages to answer today, then the rest,
 *  oldest first (the API's order). Each lane opens with its name, count and
 *  what it means; a line above the table counts where the replies stand. */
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
        {inDemo ? <TryMessage /> : null}
      </PageHeader>
      {inDemo && me.data?.who === "staff" ? <TryThis role={me.data.role} /> : null}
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
        <>
          <Summary rows={queue.data} />
          <div className="overflow-hidden rounded-lg border bg-card">
            <Table containerClassName="px-0">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-4">Patient</TableHead>
                  <TableHead className="hidden md:table-cell">Message</TableHead>
                  <TableHead className="hidden xl:table-cell">Type</TableHead>
                  <TableHead className="hidden sm:table-cell">Reply</TableHead>
                  <TableHead className="hidden sm:table-cell">Received</TableHead>
                  <TableHead aria-hidden className="w-0 pr-4" />
                </TableRow>
              </TableHeader>
              {triageLanes(queue.data).map((lane) => (
                <TableBody key={lane.urgency}>
                  <LaneHeader lane={lane} />
                  {lane.rows.map((row) => (
                    <TableRow key={row.id} className="group relative">
                      <TableCell className="pr-3 pl-4 whitespace-normal sm:pr-2">
                        {/* The one link in the row, stretched over all of it. */}
                        <Link
                          to={`/messages/${row.id}`}
                          className="font-medium underline-offset-4 group-hover:underline after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset md:whitespace-nowrap"
                        >
                          {row.patient}
                          <span className="sr-only">: {row.subject}</span>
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
                        {rowType(row)}
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <ReplyState row={row} />
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground sm:table-cell">
                        {formatDateTime(row.sentAt)}
                      </TableCell>
                      <TableCell aria-hidden className="pr-4 pl-0 text-right">
                        <span className="inline-flex items-center gap-0.5 text-sm text-muted-foreground group-hover:text-primary">
                          <span className="hidden sm:inline">Open</span>
                          <ChevronRightIcon className="size-4" />
                        </span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              ))}
            </Table>
          </div>
        </>
      )}
    </>
  )
}

/** A lane's name, count and meaning, across the table above its rows: a
 *  row-group header, so each row is read with its priority. */
function LaneHeader({ lane }: { lane: Lane }) {
  const look = urgencyLook[lane.urgency]
  const Icon = look.icon
  const count = lane.rows.length
  return (
    <TableRow className={cn("hover:bg-transparent", look.tint)}>
      <th
        scope="rowgroup"
        colSpan={6}
        className="border-t px-4 pt-3 pb-2 text-left font-normal whitespace-normal"
      >
        <span className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <span className={cn("flex items-center gap-1.5 text-sm font-semibold", look.ink)}>
            <Icon aria-hidden className="size-3.5 shrink-0 self-center" />
            <span>
              {urgencyLabel(lane.urgency).label}
              <span className="font-normal tabular-nums">
                {" \u00b7 "}
                {count} {count === 1 ? "message" : "messages"}
              </span>
            </span>
          </span>{" "}
          <span className="text-sm text-muted-foreground">{laneLine(lane.urgency)}</span>
        </span>
      </th>
    </TableRow>
  )
}

const summaryDot: Record<Tone, string> = {
  flag: "bg-flag",
  ready: "bg-primary",
  blocked: "bg-destructive",
  neutral: "bg-muted-foreground/50",
}

/** How many rows stand where, beside the dot their statuses carry. */
function Summary({ rows }: { rows: QueueRow[] }) {
  return (
    <p className="-mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
      {summary(rows).map(({ tone, count, words }) => (
        <span key={tone} className="inline-flex items-center gap-2">
          <span aria-hidden className={cn("size-2 shrink-0 rounded-full", summaryDot[tone])} />
          <span>
            <span className="font-semibold text-foreground tabular-nums">{count}</span> {words}
          </span>
        </span>
      ))}
    </p>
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
  const { tone, words } = replyState(row)
  return <Status tone={tone}>{words}</Status>
}
