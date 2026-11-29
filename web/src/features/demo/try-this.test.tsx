import { render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { TryThis } from "@/features/demo/try-this"

const steps = () =>
  within(screen.getByRole("note", { name: "Try this" }))
    .getAllByRole("listitem")
    .map((item) => item.textContent)

describe("TryThis", () => {
  it("k2 gives the clinician three numbered steps, red flag first", () => {
    render(<TryThis role="clinician" />)
    expect(screen.getByRole("note", { name: "Try this" }).querySelector("ol")).not.toBeNull()
    expect(steps()).toEqual([
      expect.stringMatching(/^Open a red-flag message/),
      expect.stringMatching(/^Open one marked “Ready to review”/),
      expect.stringMatching(/^Press “Try a patient message”/),
    ])
  })

  it("k2 gives the front desk and the administrator their own short steps", () => {
    const { unmount } = render(<TryThis role="front-desk" />)
    expect(steps()).toHaveLength(2)
    unmount()
    render(<TryThis role="administrator" />)
    expect(steps()).toEqual([
      expect.stringMatching(/^Open Activity/),
      expect.stringMatching(/^Open Guidance/),
      expect.stringMatching(/^Press “Try a patient message”/),
    ])
  })
})
