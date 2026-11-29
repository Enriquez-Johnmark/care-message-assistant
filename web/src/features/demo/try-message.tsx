import { CircleAlertIcon, CircleCheckIcon, InfoIcon, SendIcon, SirenIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router"

import type { Tried, TriedMessage, TryOptions } from "@/api/types"
import { SaveError } from "@/components/save-error"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import { useTry, useTryOptions } from "@/features/demo/queries"
import { triedWords } from "@/features/demo/words"

/** "Try a patient message" (K4), on the inbox in demo mode: a button in
 *  its header that opens a sheet, so the inbox stays the first thing on the
 *  page. In it, an example in one click, or the visitor's own words as a
 *  made-up patient. The API puts it on the FHIR server and takes it in like
 *  any fetched message, so a red flag is caught in code before any model,
 *  and anything else goes to Claude. */
export function TryMessage() {
  const options = useTryOptions(true)
  const send = useTry()
  if (!options.data) return null
  return (
    <Sheet>
      <SheetTrigger render={<Button variant="outline" />}>
        <SendIcon data-icon="inline-start" />
        Try a patient message
      </SheetTrigger>
      <SheetContent className="w-full overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
        <SheetHeader className="pr-12">
          <SheetTitle className="font-semibold">Try a patient message</SheetTitle>
          <SheetDescription>
            Demo only. Send a message as a made-up patient. It goes onto the clinic&rsquo;s FHIR
            server and is taken in like any portal message: red flags are caught in code before any
            model sees it; anything else is sorted and drafted by Claude, then checked.
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">Examples:</span>
            {options.data.examples.map((example) => (
              <Button
                key={example.label}
                variant="outline"
                size="sm"
                disabled={send.isPending}
                onClick={() => send.mutate(example)}
              >
                {example.label}
              </Button>
            ))}
          </div>
          <OwnWords
            options={options.data}
            sending={send.isPending}
            onSend={(m) => send.mutate(m)}
          />
          {send.isPending ? (
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Spinner /> Taking it in&hellip;
            </p>
          ) : null}
          {send.isError ? <SaveError error={send.error} /> : null}
          {send.isSuccess ? <Result tried={send.data} /> : null}
        </div>
      </SheetContent>
    </Sheet>
  )
}

function OwnWords({
  options,
  sending,
  onSend,
}: {
  options: TryOptions
  sending: boolean
  onSend: (message: TriedMessage) => void
}) {
  const [patient, setPatient] = useState(options.examples[0]?.patient ?? "")
  const [subject, setSubject] = useState("")
  const [text, setText] = useState("")
  return (
    <details className="group">
      <summary className="w-fit cursor-pointer rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline">
        Or write your own
      </summary>
      <form
        className="mt-3 grid gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          onSend({ patient, subject, text })
        }}
      >
        <div className="flex flex-col gap-1.5">
          <label htmlFor="try-patient" className="text-sm font-medium">
            From
          </label>
          <NativeSelect
            id="try-patient"
            className="w-full"
            value={patient}
            onChange={(e) => setPatient(e.target.value)}
          >
            {options.patients.map((p) => (
              <NativeSelectOption key={p.fhirId} value={p.fhirId}>
                {p.name} (made up)
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="try-subject" className="text-sm font-medium">
            Subject
          </label>
          <Input
            id="try-subject"
            value={subject}
            maxLength={120}
            required
            onChange={(e) => setSubject(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="try-text" className="text-sm font-medium">
            Message
          </label>
          <Textarea
            id="try-text"
            className="text-read md:text-read"
            rows={3}
            maxLength={1000}
            required
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <p className="text-sm text-muted-foreground">
            Made-up words only: no real person&rsquo;s details.
          </p>
        </div>
        <div>
          <Button type="submit" disabled={sending}>
            <SendIcon data-icon="inline-start" />
            Send as the patient
          </Button>
        </div>
      </form>
    </details>
  )
}

const looks = {
  flag: { variant: "flag", icon: SirenIcon },
  ready: { variant: "success", icon: CircleCheckIcon },
  blocked: { variant: "destructive", icon: CircleAlertIcon },
  neutral: { variant: "default", icon: InfoIcon },
} as const

function Result({ tried }: { tried: Tried }) {
  const words = triedWords(tried)
  const look = looks[words.tone]
  const Icon = look.icon
  return (
    <Alert variant={look.variant} role="status">
      <Icon />
      <AlertTitle>{words.title}</AlertTitle>
      <AlertDescription>
        <p>
          {words.detail}{" "}
          <Link
            to={`/messages/${tried.id}`}
            className="font-medium text-primary underline underline-offset-4"
          >
            Open the message
          </Link>
        </p>
      </AlertDescription>
    </Alert>
  )
}
