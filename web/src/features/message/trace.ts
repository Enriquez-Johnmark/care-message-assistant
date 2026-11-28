import type { Facts } from "@/api/types"

// The trace: which line of the record each sentence of a draft names. It is a
// reading aid, found by matching words, never a check: the checks that block a
// draft are the API's. A sentence that names nothing in the record is simply
// left unlinked.

/** Words too common in a reply to tie it to one line of the record. */
const common = new Set([
  "type",
  "chronic",
  "disease",
  "level",
  "levels",
  "count",
  "result",
  "results",
  "visit",
  "check",
  "checkup",
  "clinic",
  "total",
  "daily",
  "follow",
])

/** The words of a name worth matching: long words, words with a digit (A1c)
 *  and short capitalised abbreviations (TSH, INR). */
function nameTerms(name: string): string[] {
  const words = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  const picked = words.filter(
    (w) =>
      (w.length >= 6 && !common.has(w.toLowerCase())) ||
      (/\p{N}/u.test(w) && /\p{L}/u.test(w)) ||
      (w.length >= 2 && w === w.toUpperCase() && /\p{L}/u.test(w))
  )
  return [name, ...picked]
}

/** A value is matched only when it is more than one character, so a lone
 *  "2" in a sentence ties it to nothing. */
const valueTerms = (value: number) => (String(value).length >= 2 ? [String(value)] : [])

/** Each line of the record, by the id the page gives it, with its words. */
export function factTerms(facts: Facts): { id: string; terms: string[] }[] {
  return [
    ...facts.conditions.map((c, i) => ({ id: `conditions-${i}`, terms: nameTerms(c.name) })),
    ...facts.medications.map((m, i) => ({ id: `medications-${i}`, terms: [m.name] })),
    ...facts.allergies.map((a, i) => ({ id: `allergies-${i}`, terms: [a.substance] })),
    ...facts.observations.map((o, i) => ({
      id: `observations-${i}`,
      terms: [...nameTerms(o.name), ...valueTerms(o.value)],
    })),
    ...facts.appointments.map((a, i) => ({ id: `appointments-${i}`, terms: [a.kind] })),
  ]
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

function mentions(sentence: string, term: string) {
  const trimmed = term.trim()
  if (trimmed === "") return false
  return new RegExp(`(?<![\\p{L}\\p{N}])${escape(trimmed)}(?![\\p{L}\\p{N}])`, "iu").test(sentence)
}

/** The sentences of `text`, each with the space after it, so joined they give
 *  back `text` exactly. A sentence ends at . ! or ? before a space, or at the
 *  end of a line; "7.4" is not an ending. */
export function splitSentences(text: string): string[] {
  const sentences: string[] = []
  let start = 0
  let i = 0
  while (i < text.length) {
    const char = text[i]
    const atEnd =
      char === "\n" ||
      (/[.!?]/.test(char ?? "") && (i + 1 === text.length || /\s/.test(text[i + 1] ?? "")))
    i++
    if (atEnd) {
      while (i < text.length && /\s/.test(text[i] ?? "")) i++
      sentences.push(text.slice(start, i))
      start = i
    }
  }
  if (start < text.length) sentences.push(text.slice(start))
  return sentences
}

/** Each sentence of a draft with the ids of the record lines it names. */
export function traceDraft(text: string, facts: Facts): { text: string; factIds: string[] }[] {
  const lines = factTerms(facts)
  return splitSentences(text).map((sentence) => ({
    text: sentence,
    factIds: lines
      .filter((line) => line.terms.some((term) => mentions(sentence, term)))
      .map((line) => line.id),
  }))
}
