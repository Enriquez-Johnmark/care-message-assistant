import { expect, test } from "@playwright/test"

// The live demo (M8) in a browser, against a server in demo mode
// (DEMO_MODE=1, with DEMO_RESET_COOLDOWN_MINUTES=0 so it can reset at once).
const demo = process.env.E2E_DEMO_BASE_URL

test.describe.configure({ mode: "serial" })
test.skip(!demo, "set E2E_DEMO_BASE_URL to a server in demo mode")
test.use({ baseURL: demo })

test("k2 the visitor enters as the clinician in one click, under the demo banner", async ({
  page,
}) => {
  await page.goto("/login")
  await expect(page.getByRole("region", { name: "Demo" })).toContainText(
    "Demo: made-up patients, made-up clinic."
  )
  await expect(page.getByRole("button", { name: "Enter as Maria Delgado" })).toBeVisible()
  await page.getByRole("button", { name: "Enter as Dr. Example Lee" }).click()
  await expect(page.getByRole("heading", { name: "Inbox" })).toBeVisible()
  await expect(page.getByText(/^Try this:/)).toBeVisible()
  await expect(page.getByRole("button", { name: "Reset demo" })).toBeVisible()
})

test("k4 a tried message with chest pain is caught in code, and a routine one is drafted, approved and read in the portal", async ({
  page,
}) => {
  await page.goto("/login")
  await page.getByRole("button", { name: "Enter as Dr. Example Lee" }).click()

  await page.getByRole("button", { name: "Chest pain (a red flag)" }).click()
  await expect(page.getByText(/Red flag caught in code: chest pain/)).toBeVisible()
  await expect(page.getByText(/No model was asked anything/)).toBeVisible()
  await page.getByRole("link", { name: "Open the message" }).click()
  await expect(page.getByText("Red flag: this may be an emergency")).toBeVisible()

  await page.getByRole("link", { name: "Inbox" }).first().click()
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
  const reset = page.waitForResponse((r) => r.url().endsWith("/api/demo/reset"), {
    timeout: 60_000,
  })
  await page.getByRole("button", { name: "Reset demo" }).click()
  expect((await reset).status()).toBe(200)
  await page.waitForURL("**/login")
  await page.getByRole("button", { name: "Enter as Dr. Example Lee" }).click()
  await expect(page.getByRole("row")).toHaveCount(31)
  await expect(page.getByRole("row").filter({ hasText: "Metformin refill" })).toHaveCount(0)
})
