import { ArrowRightIcon } from "lucide-react"
import { useNavigate } from "react-router"

import type { Demo, DemoAccount } from "@/api/types"
import { SaveError } from "@/components/save-error"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { useEnter } from "@/features/demo/queries"

const roles: Record<DemoAccount, string> = {
  clinician: "Clinician: reviews Claude's drafts, edits and approves replies",
  "front-desk": "Front desk: sends the clinic's template to admin messages",
  administrator: "Administrator: fetches messages, edits the guidance, reads the log",
  patient: "Patient: reads approved replies in the made-up portal",
}

/** The login page in demo mode (K2): each demo account, entered in one
 *  click, in place of the emailed link a visitor can't receive. */
export function DemoAccounts({ demo }: { demo: Demo }) {
  const enter = useEnter()
  const navigate = useNavigate()
  return (
    <Card className="shadow-[0_16px_40px_-16px_rgb(0_0_0/0.5)] ring-0">
      <CardHeader>
        <CardTitle className="text-lg font-semibold">Try the demo</CardTitle>
        <CardDescription>
          A made-up clinic with made-up patients. Pick who to be; there&rsquo;s no email to wait
          for. Start as the clinician.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <ul className="flex flex-col divide-y rounded-lg border">
          {demo.accounts.map((account) => (
            <li key={account.as} className="flex items-center justify-between gap-3 px-3 py-2.5">
              <span className="flex min-w-0 flex-col">
                <span className="font-medium">{account.name}</span>
                <span className="text-sm text-muted-foreground">{roles[account.as]}</span>
              </span>
              <Button
                size="sm"
                variant={account.as === "clinician" ? "default" : "outline"}
                aria-label={`Enter as ${account.name}`}
                disabled={enter.isPending}
                onClick={() =>
                  enter.mutate(
                    { as: account.as },
                    { onSuccess: ({ who }) => navigate(who === "patient" ? "/portal" : "/") }
                  )
                }
              >
                {enter.isPending && enter.variables.as === account.as ? (
                  <Spinner data-icon="inline-start" />
                ) : null}
                Enter
                <ArrowRightIcon data-icon="inline-end" />
              </Button>
            </li>
          ))}
        </ul>
        {enter.isError ? <SaveError error={enter.error} /> : null}
      </CardContent>
    </Card>
  )
}
