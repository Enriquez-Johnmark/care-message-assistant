import { useQuery } from "@tanstack/react-query"
import { useSearchParams } from "react-router"

import { api } from "@/api/client"
import type { Entry } from "@/api/types"
import { activityKeys } from "@/app/query-keys"
import { PageHeader } from "@/components/page-header"
import { QueryError } from "@/components/query-error"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { formatDateTime } from "@/lib/dates"
import { actionChoices, actionLabel } from "@/lib/labels"

/** G3: the clinic's activity log, newest first, for the administrator; the
 *  filters live in the address so a filtered view can be shared. */
export function ActivityPage() {
  const [params, setParams] = useSearchParams()
  const actor = params.get("actor") ?? ""
  const action = params.get("action") ?? ""
  const activity = useQuery({
    queryKey: activityKeys.list(actor, action),
    queryFn: () =>
      api<Entry[]>("GET", `/api/activity?${new URLSearchParams({ actor, action }).toString()}`),
  })
  const setFilter = (name: string, value: string) =>
    setParams((old) => {
      const next = new URLSearchParams(old)
      if (value) next.set(name, value)
      else next.delete(name)
      return next
    })

  return (
    <>
      <PageHeader
        title="Activity"
        description="Every fetch, flag, draft, check, approval and reply: who did it and when."
      />
      <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-card px-3 py-2.5">
        <div className="flex min-w-60 flex-1 flex-col gap-1 sm:max-w-80">
          <label htmlFor="actor" className="text-xs font-medium text-muted-foreground">
            Person
          </label>
          <Input
            id="actor"
            type="email"
            spellCheck={false}
            placeholder="dr.lee@clinic.example.test…"
            defaultValue={actor}
            onBlur={(event) => setFilter("actor", event.target.value.trim())}
            onKeyDown={(event) => {
              if (event.key === "Enter") setFilter("actor", event.currentTarget.value.trim())
            }}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="action" className="text-xs font-medium text-muted-foreground">
            Step
          </label>
          <NativeSelect
            id="action"
            value={action}
            onChange={(event) => setFilter("action", event.target.value)}
          >
            <NativeSelectOption value="">Every step</NativeSelectOption>
            {actionChoices.map(([code, label]) => (
              <NativeSelectOption key={code} value={code}>
                {label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      </div>
      {activity.isPending ? (
        <div className="flex flex-col gap-2 rounded-lg border bg-card p-3" aria-hidden>
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-6 w-full" />
          ))}
        </div>
      ) : activity.isError ? (
        <QueryError error={activity.error} />
      ) : activity.data.length === 0 ? (
        <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          {actor || action ? "Nothing matches these filters." : "Nothing has happened yet."}
        </p>
      ) : (
        <div className="overflow-hidden rounded-lg border bg-card">
          <Table containerClassName="px-2">
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Step</TableHead>
                <TableHead>Who</TableHead>
                <TableHead>Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {activity.data.map((entry, index) => (
                <TableRow key={`${entry.at}-${index}`}>
                  <TableCell className="text-muted-foreground tabular-nums">
                    {formatDateTime(entry.at)}
                  </TableCell>
                  <TableCell>{actionLabel(entry.action)}</TableCell>
                  <TableCell>{entry.actor}</TableCell>
                  <TableCell className="whitespace-normal">
                    <span className={detailTone(entry)}>{summary(entry)}</span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  )
}

/** A blocked check reads in the failure colour, a red flag in triage red;
 *  every other detail stays quiet. */
function detailTone(entry: Entry) {
  if (entry.action === "message.flagged") return "font-medium text-flag-ink"
  if (
    entry.action === "draft.checked" &&
    Array.isArray(entry.details["problems"]) &&
    entry.details["problems"].length > 0
  )
    return "font-medium text-destructive"
  return "text-muted-foreground"
}

/** One line about an entry, from its details. */
function summary(entry: Entry) {
  const details = entry.details
  const text = (key: string) => (typeof details[key] === "string" ? details[key] : "")
  switch (entry.action) {
    case "draft.discarded":
      return text("reason")
    case "message.needs_person":
      return text("why")
    case "draft.checked":
      return Array.isArray(details["problems"]) && details["problems"].length > 0
        ? "Blocked by a check"
        : "Passed every check"
    case "message.flagged":
      return "Red flag found before any model"
    default:
      return ""
  }
}
