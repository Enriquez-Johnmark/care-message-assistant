import { expect, test, type Page } from "@playwright/test"

// The live demo (M8) in a browser, against a server in demo mode
// (DEMO_MODE=1, with DEMO_RESET_COOLDOWN_MINUTES=0 so it can reset at once).
const demo = process.env.E2E_DEMO_BASE_URL

test.describe.configure({ mode: "serial" })
test.skip(!demo, "set E2E_DEMO_BASE_URL to a server in demo mode")
test.use({ baseURL: demo })

/** Fills the login form from a demo account's card, then logs in. */
async function logInWith(page: Page, account: string) {
  await page.getByRole("button", { name: account }).click()
  await expect(page.getByLabel("Password")).toHaveValue("made-up-data")
  await expect(page.getByRole("button", { name: "Log in" })).toBeFocused()
  await page.getByRole("button", { name: "Log in" }).click()
}

const CLINICIAN = "Use Dr. Example Lee's account (clinician)"

test("k9 a wrong email and password is refused, saying so", async ({ page }) => {
  await page.goto("/login")
  await page.getByLabel("Email").fill("dr.lee@clinic.example.test")
  await page.getByLabel("Password").fill("not-the-password")
  await page.getByRole("button", { name: "Log in" }).click()
  await expect(page.getByRole("alert")).toHaveText(
    "That email and password don't match a demo account."
  )
})

test("k2 the visitor logs in as the clinician with a demo account, then sees the demo banner", async ({
  page,
}) => {
  await page.goto("/login")
  // The login page leaves the banner to the pages after it.
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible()
  await expect(page.getByRole("region", { name: "Demo", exact: true })).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: "Use Maria Delgado's account (patient)" })
  ).toBeVisible()
  await logInWith(page, CLINICIAN)
  await expect(page.getByRole("heading", { name: "Inbox" })).toBeVisible()
  await expect(page.getByRole("region", { name: "Demo" })).toContainText(
    "Demo: made-up patients, made-up clinic."
  )
  await expect(page.getByRole("note", { name: "Try this" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Reset demo" })).toBeVisible()
})

test("k4 a tried message with chest pain is caught in code, and a routine one is drafted, approved and read in the portal", async ({
  page,
}) => {
  await page.goto("/login")
  await logInWith(page, CLINICIAN)

  // The inbox comes first; trying a message opens from the header.
  await page.getByRole("button", { name: "Try a patient message" }).click()
  await page.getByRole("button", { name: "Chest pain (a red flag)" }).click()
  await expect(page.getByText(/Red flag caught in code: chest pain/)).toBeVisible()
  await expect(page.getByText(/No model was asked anything/)).toBeVisible()
  await page.getByRole("link", { name: "Open the message" }).click()
  await expect(page.getByText("Red flag: this may be an emergency")).toBeVisible()

  await page.getByRole("link", { name: "Inbox" }).first().click()
  await page.getByRole("button", { name: "Try a patient message" }).click()
  await page.getByRole("button", { name: "A refill" }).click()
  await expect(page.getByText(/and it passed every check/)).toBeVisible({ timeout: 60_000 })
  await page.getByRole("link", { name: "Open the message" }).click()
  await expect(page.getByText("Passed every check.")).toBeVisible()
  await page.getByRole("button", { name: "Approve and send" }).click()
  await expect(page.getByText("Sent to the patient’s portal")).toBeVisible()

  await page.getByRole("button", { name: /Open Maria Delgado’s portal/ }).click()
  await expect(page.getByRole("heading", { name: "Your messages" })).toBeVisible()
  // The newest first: the one just approved.
  const refill = page.getByRole("listitem").filter({ hasText: "Metformin refill" }).first()
  await expect(refill).toContainText("Reply from Example Community Clinic")
  await expect(refill).toContainText("Hi Maria,")
})

test("k6 reset demo gives a fresh demo, without the messages the visitor tried", async ({
  page,
}) => {
  await page.goto("/login")
  await logInWith(page, CLINICIAN)
  await expect(page.getByRole("heading", { name: "Inbox" })).toBeVisible()
  const reset = page.waitForResponse((r) => r.url().endsWith("/api/demo/reset"), {
    timeout: 60_000,
  })
  await page.getByRole("button", { name: "Reset demo" }).click()
  expect((await reset).status()).toBe(200)
  await page.waitForURL("**/login")
  await logInWith(page, CLINICIAN)
  await expect(page.getByRole("row").filter({ has: page.getByRole("link") })).toHaveCount(30)
  await expect(page.getByRole("row").filter({ hasText: "Metformin refill" })).toHaveCount(0)
})

test("k2 the patient's demo account opens her portal", async ({ page }) => {
  await page.goto("/login")
  await logInWith(page, "Use Maria Delgado's account (patient)")
  await expect(page.getByRole("heading", { name: "Your messages" })).toBeVisible()
})
