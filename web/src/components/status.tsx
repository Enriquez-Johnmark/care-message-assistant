import { cn } from "@/lib/utils"

type Tone = "flag" | "ready" | "blocked" | "neutral" | "sent"

const dot: Record<Tone, string> = {
  flag: "bg-flag",
  ready: "bg-primary",
  blocked: "bg-destructive",
  neutral: "bg-muted-foreground/50",
  sent: "bg-success",
}

const words: Record<Tone, string> = {
  flag: "font-medium text-flag-ink",
  ready: "text-foreground",
  blocked: "font-medium text-destructive",
  neutral: "text-muted-foreground",
  sent: "text-foreground",
}

/** A status in words with a small dot of its colour: the words carry the
 *  meaning, so the colour is never the only signal, and the accent isn't
 *  spent as a solid pill on every row. */
export function Status({ tone, children }: { tone: Tone; children: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-sm", words[tone])}>
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", dot[tone])} />
      {children}
    </span>
  )
}
