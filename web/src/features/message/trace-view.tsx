import { createContext, use, useMemo, useState, type ReactNode } from "react"

import type { Facts } from "@/api/types"
import { traceDraft } from "@/features/message/trace"
import { cn } from "@/lib/utils"

type Sentence = { text: string; factIds: string[] }
/** What the reader is pointing at: a sentence (and the lines it names) or one
 *  line of the record. */
type Pointed = { sentence: number } | { factId: string } | null

interface Trace {
  sentences: Sentence[]
  pointed: Pointed
  point: (pointed: Pointed) => void
}

const TraceContext = createContext<Trace | null>(null)

/** Holds the trace between the draft on show and the record beside it. */
export function TraceProvider({
  text,
  facts,
  children,
}: {
  text: string | null
  facts: Facts
  children: ReactNode
}) {
  const [pointed, point] = useState<Pointed>(null)
  const sentences = useMemo(() => (text === null ? [] : traceDraft(text, facts)), [text, facts])
  const value = useMemo(() => ({ sentences, pointed, point }), [sentences, pointed])
  return <TraceContext value={value}>{children}</TraceContext>
}

function useTrace() {
  const trace = use(TraceContext)
  if (!trace) throw new Error("useTrace needs a TraceProvider")
  return trace
}

/** The id a record line carries, so a sentence can name it to a screen reader. */
export const factElementId = (factId: string) => `record-line-${factId}`

/** The draft's text, each sentence that names a line of the record dotted
 *  underneath. Pointing at it, or focusing it, lights that line. */
export function TracedDraft() {
  const { sentences, pointed, point } = useTrace()
  const traced = sentences.some((s) => s.factIds.length > 0)
  return (
    <>
      <p className="max-w-[70ch] text-read whitespace-pre-wrap">
        {sentences.map((sentence, index) => {
          if (sentence.factIds.length === 0) return <span key={index}>{sentence.text}</span>
          const lit =
            pointed !== null &&
            ("sentence" in pointed
              ? pointed.sentence === index
              : sentence.factIds.includes(pointed.factId))
          // The space after a sentence stays outside its mark.
          const body = sentence.text.trimEnd()
          return (
            <span key={index}>
              <span
                tabIndex={0}
                data-lit={lit || undefined}
                aria-describedby={sentence.factIds.map(factElementId).join(" ")}
                onMouseEnter={() => point({ sentence: index })}
                onMouseLeave={() => point(null)}
                onFocus={() => point({ sentence: index })}
                onBlur={() => point(null)}
                className="-mx-0.5 rounded-sm box-decoration-clone px-0.5 underline decoration-trace-line decoration-dotted decoration-[1.5px] underline-offset-[5px] transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 data-lit:bg-trace data-lit:decoration-solid"
              >
                {body}
              </span>
              {sentence.text.slice(body.length)}
            </span>
          )
        })}
      </p>
      {traced ? (
        <p className="text-xs text-muted-foreground">
          A dotted sentence names something in the record; point at it to see the line.
        </p>
      ) : null}
    </>
  )
}

/** One line of the record, lit while a sentence naming it is pointed at. */
export function RecordLine({ factId, children }: { factId: string; children: ReactNode }) {
  const { sentences, pointed, point } = useTrace()
  const named = sentences.some((s) => s.factIds.includes(factId))
  const lit =
    pointed !== null &&
    ("factId" in pointed
      ? pointed.factId === factId
      : (sentences[pointed.sentence]?.factIds.includes(factId) ?? false))
  return (
    <li
      id={factElementId(factId)}
      data-lit={lit || undefined}
      onMouseEnter={named ? () => point({ factId }) : undefined}
      onMouseLeave={named ? () => point(null) : undefined}
      className={cn(
        "-mx-1.5 rounded-sm px-1.5 py-0.5 transition-colors duration-150 data-lit:bg-trace",
        named && "underline decoration-trace-line decoration-dotted underline-offset-[5px]"
      )}
    >
      {children}
    </li>
  )
}
