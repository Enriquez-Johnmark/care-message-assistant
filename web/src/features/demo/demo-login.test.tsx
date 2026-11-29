import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { Demo } from "@/api/types"
import { LoginPage } from "@/features/login/login-page"

import { DemoLogin } from "./demo-login"

function wrap(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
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

const demo: Demo = {
  accounts: [
    {
      as: "clinician",
      name: "Dr. Example Lee",
      role: "Clinician",
      email: "dr.lee@clinic.example.test",
    },
    {
      as: "front-desk",
      name: "Example Front Desk",
      role: "Front desk",
      email: "desk@clinic.example.test",
    },
    {
      as: "administrator",
      name: "Example Administrator",
      role: "Administrator",
      email: "admin@clinic.example.test",
    },
    { as: "patient", name: "Maria Delgado", role: "Patient", email: "maria.delgado@example.test" },
  ],
  password: "made-up-data",
  live: false,
  liveCallsToday: 0,
  dailyModelCalls: 200,
  lastResetAt: null,
  nextResetAt: "2026-11-29T00:10:00.000Z",
  cooldownMinutes: 10,
}

afterEach(() => vi.unstubAllGlobals())

const fieldValues = () => [
  (screen.getByLabelText("Email") as HTMLInputElement).value,
  (screen.getByLabelText("Password") as HTMLInputElement).value,
]

describe("DemoLogin", () => {
  it("k2 lists each demo account with its role, email and the password, and fills the form with one", async () => {
    answer({})
    render(wrap(<DemoLogin demo={demo} />))
    expect(fieldValues()).toEqual(["", ""])
    const lee = screen.getByRole("button", { name: "Use Dr. Example Lee's account (clinician)" })
    expect(lee).toHaveTextContent("Clinician")
    expect(lee).toHaveTextContent("dr.lee@clinic.example.test")
    expect(lee).toHaveTextContent("made-up-data")
    expect(lee).toHaveAccessibleDescription("dr.lee@clinic.example.test Password made-up-data")
    expect(
      screen.getByRole("button", { name: "Use Maria Delgado's account (patient)" })
    ).toHaveTextContent("maria.delgado@example.test")
    expect(screen.getByText("Made-up clinic")).toBeVisible()

    await userEvent.click(
      screen.getByRole("button", { name: "Use Example Front Desk's account (front desk)" })
    )
    expect(fieldValues()).toEqual(["desk@clinic.example.test", "made-up-data"])
    expect(screen.getByText("Filled in")).toBeVisible()
    expect(
      screen.getByText("Example Front Desk's email and password are filled in.")
    ).toBeInTheDocument()
    // Ready to log in, but not logged in: that is the visitor's own step.
    expect(screen.getByRole("button", { name: "Log in" })).toHaveFocus()
    expect(fetch).not.toHaveBeenCalled()
  })

  it("k2 logs in with the pair in the form, and the patient lands on the portal", async () => {
    answer({ "/api/demo/login": [200, { who: "patient" }] })
    vi.stubGlobal("location", { ...location, assign: vi.fn() })
    render(wrap(<DemoLogin demo={demo} />))
    await userEvent.click(
      screen.getByRole("button", { name: "Use Maria Delgado's account (patient)" })
    )
    await userEvent.click(screen.getByRole("button", { name: "Log in" }))
    await vi.waitFor(() => expect(location.assign).toHaveBeenCalledWith("/portal"))
    const [path, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit]
    expect(path).toBe("/api/demo/login")
    expect(JSON.parse(init.body as string)).toEqual({
      email: "maria.delgado@example.test",
      password: "made-up-data",
    })
  })

  it("k9 says when the email and password don't match a demo account", async () => {
    const refused = "That email and password don't match a demo account."
    answer({ "/api/demo/login": [401, { error: refused }] })
    render(wrap(<DemoLogin demo={demo} />))
    await userEvent.type(screen.getByLabelText("Email"), "dr.lee@clinic.example.test")
    await userEvent.type(screen.getByLabelText("Password"), "guess")
    await userEvent.click(screen.getByRole("button", { name: "Log in" }))
    expect(await screen.findByRole("alert")).toHaveTextContent(refused)
  })

  it("asks for both fields before asking the API", async () => {
    answer({})
    render(wrap(<DemoLogin demo={demo} />))
    await userEvent.click(screen.getByRole("button", { name: "Log in" }))
    expect(await screen.findByText("Enter the demo account's email.")).toBeVisible()
    expect(screen.getByText("Enter the password.")).toBeVisible()
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe("LoginPage in demo mode", () => {
  it("k2 leaves the demo banner to the pages after logging in", async () => {
    answer({ "/api/demo": [200, demo] })
    render(wrap(<LoginPage />))
    expect(await screen.findByRole("heading", { name: "Log in" })).toBeVisible()
    expect(screen.queryByText("Demo: made-up patients, made-up clinic.")).toBeNull()
    expect(screen.queryByRole("button", { name: "Reset demo" })).toBeNull()
  })
})
