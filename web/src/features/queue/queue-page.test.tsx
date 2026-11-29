import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { MemoryRouter } from "react-router"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { Demo, QueueRow, TryOptions } from "@/api/types"
import { QueuePage } from "@/features/queue/queue-page"

function wrap(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  )
}

/** Answers each API path with a status and a JSON body. */
function answer(byPath: Record<string, [number, unknown]>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) => {
      const [status, body] = byPath[path] ?? [404, { error: "not found" }]
      return new Response(JSON.stringify(body), { status })
    })
  )
}

afterEach(() => vi.unstubAllGlobals())

const row = (over: Partial<QueueRow>): QueueRow => ({
  id: "m1",
  patient: "Maria Delgado",
  subject: "Metformin refill",
  sentAt: "2026-11-10T09:00:00Z",
  type: "medication",
  urgency: "routine",
  redFlags: [],
  needsPerson: null,
  draftSource: "model",
  draftPassed: true,
  ...over,
})

const queue: QueueRow[] = [
  row({
    id: "m2",
    patient: "Linh Tran",
    subject: "Cough",
    type: null,
    urgency: "urgent",
    redFlags: [{ category: "chest pain", found: "chest pain" }],
    draftSource: "urgent-template",
  }),
  row({ id: "m3", patient: "Priya Raman", subject: "Rash", urgency: "soon", draftPassed: false }),
  row({}),
]

const clinician = { who: "staff", name: "Dr. Example Lee", email: "d@x.test", role: "clinician" }

describe("QueuePage", () => {
  it("b3 opens each lane with its name, count and meaning, red flags first", async () => {
    answer({ "/api/queue": [200, queue], "/api/me": [200, clinician] })
    render(wrap(<QueuePage />))
    const lanes = await screen.findAllByRole("rowheader")
    expect(lanes.map((lane) => lane.textContent)).toEqual([
      expect.stringMatching(/^Red flag · 1 message Code caught these before any model saw them\.$/),
      expect.stringMatching(/^Answer today · 1 message Claude sorted/),
      expect.stringMatching(/^Routine · 1 message Everything else/),
    ])
    expect(screen.queryByRole("columnheader", { name: "Priority" })).toBeNull()
    expect(screen.getByRole("columnheader", { name: "Received" })).toBeInTheDocument()
    expect(screen.getByText("Kept from Claude")).toBeInTheDocument()
  })

  it("counts where the replies stand above the table", async () => {
    answer({ "/api/queue": [200, queue], "/api/me": [200, clinician] })
    render(wrap(<QueuePage />))
    const line = await screen.findByText(/red flag$/, { selector: "span" })
    expect(line.closest("p")).toHaveTextContent("1 red flag1 ready to review1 blocked by a check")
  })

  it("makes each whole row one link to its message, named by the patient and subject", async () => {
    answer({ "/api/queue": [200, queue], "/api/me": [200, clinician] })
    render(wrap(<QueuePage />))
    const rows = (await screen.findAllByRole("row")).filter(
      (r) => within(r).queryAllByRole("link").length > 0
    )
    expect(rows).toHaveLength(3)
    for (const r of rows) expect(within(r).getAllByRole("link")).toHaveLength(1)
    const maria = screen.getByRole("link", { name: /Maria Delgado/ })
    expect(maria).toHaveAttribute("href", "/messages/m1")
    expect(maria).toHaveAccessibleName("Maria Delgado: Metformin refill")
    // The link stretches over its row, which shows it can be opened.
    expect(maria.closest("tr")).toHaveClass("relative")
    expect(within(maria.closest("tr")!).getByText("Open")).toBeInTheDocument()
  })

  it("k4 keeps the inbox first, with Try a patient message a button in the header that opens it", async () => {
    answer({
      "/api/queue": [200, queue],
      "/api/me": [200, clinician],
      "/api/demo": [200, demo],
      "/api/demo/try": [200, tryOptions],
    })
    render(wrap(<QueuePage />))
    const open = await screen.findByRole("button", { name: "Try a patient message" })
    expect(screen.queryByRole("button", { name: "Chest pain (a red flag)" })).toBeNull()
    // Nothing stands between the header and the inbox but the count line.
    const table = screen.getByRole("table")
    expect(open.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await userEvent.click(open)
    const sheet = await screen.findByRole("dialog", { name: "Try a patient message" })
    expect(within(sheet).getByRole("button", { name: "Chest pain (a red flag)" })).toBeVisible()
  })

  it("has no Try a patient message outside demo mode", async () => {
    answer({ "/api/queue": [200, queue], "/api/me": [200, clinician] })
    render(wrap(<QueuePage />))
    await screen.findAllByRole("rowheader")
    expect(screen.queryByRole("button", { name: "Try a patient message" })).toBeNull()
  })
})

const demo: Demo = {
  accounts: [],
  password: "made-up-data",
  live: false,
  liveCallsToday: 0,
  dailyModelCalls: 200,
  lastResetAt: null,
  nextResetAt: "2026-11-29T00:10:00.000Z",
  cooldownMinutes: 10,
}

const tryOptions: TryOptions = {
  patients: [{ fhirId: "p1", name: "Maria Delgado" }],
  examples: [
    { label: "Chest pain (a red flag)", patient: "p1", subject: "Chest", text: "My chest hurts" },
  ],
}
