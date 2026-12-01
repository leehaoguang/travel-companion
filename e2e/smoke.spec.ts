import { expect, test } from "@playwright/test";

test("landing page explains the product and links to the planner", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Plan the trip");
  await page.getByRole("link", { name: "Start planning" }).click();
  await expect(page).toHaveURL(/\/plan$/);
});

test("planner shows a map and streams an AI reply", async ({ page }) => {
  await page.goto("/plan");
  await expect(page.getByTestId("trip-map").locator("canvas")).toBeVisible({ timeout: 20_000 });

  await page.getByRole("textbox", { name: "Message" }).fill("Hi! In one short sentence, what can you help me with?");
  await page.getByRole("button", { name: "Send" }).click();

  const reply = page.locator('li[data-role="assistant"]').first();
  await expect(reply).toBeVisible({ timeout: 30_000 });
  await expect(reply).not.toBeEmpty();
});

test("sign-in page offers Google and email", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Email" })).toBeVisible();
});

test("the AI plans a trip and draws it on the map", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "one live AI run is enough (saves free quota)");
  test.setTimeout(150_000);
  await page.goto("/plan");
  await page.getByRole("textbox", { name: "Message" }).fill("2 days in Kyoto, gardens and street food");
  await page.getByRole("button", { name: "Send" }).click();

  await expect(page.getByTestId("itinerary-card")).toBeVisible({ timeout: 120_000 });
  const panel = page.getByTestId("itinerary-panel");
  await expect(panel.getByRole("tab", { name: "Day 2" })).toBeVisible();
  expect(await page.getByTestId("stop-marker").count()).toBeGreaterThanOrEqual(4);

  // Filtering to one day shows only that day's stops.
  const all = await page.getByTestId("stop-marker").count();
  await panel.getByRole("tab", { name: "Day 1" }).click();
  await expect.poll(() => page.getByTestId("stop-marker").count()).toBeLessThan(all);

  // Guests are invited to sign in to save.
  await expect(panel.getByRole("link", { name: "Sign in to save" })).toBeVisible();
});

test("my trips requires sign-in", async ({ page }) => {
  await page.goto("/trips");
  await expect(page).toHaveURL(/\/login$/);
});
