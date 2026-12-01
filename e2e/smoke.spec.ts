import { expect, test } from "@playwright/test";
import { DEMO_ITINERARY } from "../src/app/preview/trip/demo-data";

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

// ---------------- Phase 2: plan together ----------------

test("shared trip: vote on stops, see who owes whom, manage people", async ({ page }, testInfo) => {
  await page.goto("/preview/trip");
  const panel = page.getByTestId("itinerary-panel");
  // On phones the plan starts collapsed so the map stays visible; open it.
  if (testInfo.project.name === "mobile") await panel.getByRole("button", { name: /Kyoto with friends/ }).click();
  await expect(panel.getByText("Kyoto with friends")).toBeVisible();
  await expect(page.getByTestId("presence")).toContainText("3 travellers");

  // Votes: Kinkaku-ji has 2 👍 from friends; my vote makes it 3, clicking again removes it.
  const up = panel.getByRole("button", { name: "Vote for Kinkaku-ji" });
  await expect(up).toHaveText("2");
  await up.click();
  await expect(up).toHaveText("3");
  await expect(up).toHaveAttribute("aria-pressed", "true");
  await up.click();
  await expect(up).toHaveText("2");

  // Money: totals, settle-up and the add form.
  await panel.getByRole("button", { name: "Money" }).click();
  await expect(page.getByTestId("expenses-view")).toContainText("Menya Itto Ramen");
  await expect(page.getByTestId("settle-up").getByRole("listitem")).toHaveCount(2);
  await page.getByRole("button", { name: "Add" }).click();
  await expect(page.getByTestId("expense-form").getByRole("button", { name: "Scan a receipt" })).toBeVisible();
  await expect(page.getByTestId("expense-form").getByRole("button", { name: "Mei" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // People: members and (for the owner) the invite section.
  await panel.getByRole("button", { name: /People/ }).click();
  await expect(panel.getByText("Arjun")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Create invite link" })).toBeVisible();
});

test("a bad invite link says so", async ({ page }) => {
  await page.goto("/join/00000000-0000-4000-8000-000000000000");
  await expect(page.getByRole("heading", { name: "This invite has expired" })).toBeVisible();
});

test("a trip page sends signed-out visitors to sign in, then back", async ({ page }) => {
  await page.goto("/trips/00000000-0000-4000-8000-000000000000");
  await expect(page).toHaveURL(/\/login\?next=%2Ftrips%2F/);
});

test("receipt scanning requires sign-in", async ({ request }) => {
  const res = await request.post("/api/receipt", { multipart: { image: "x" } });
  expect(res.status()).toBe(401);
});

test("a reply cut off mid-plan offers Try again instead of spinning forever", async ({ page }) => {
  // Simulate the server hitting its time limit: the stream starts a plan, then just ends.
  await page.route("**/api/chat", (route) =>
    route.fulfill({
      status: 200,
      headers: { "Content-Type": "text/event-stream", "x-vercel-ai-ui-message-stream": "v1" },
      body:
        'data: {"type":"start"}\n\n' +
        'data: {"type":"start-step"}\n\n' +
        'data: {"type":"tool-input-start","toolCallId":"t1","toolName":"planItinerary"}\n\n',
    }),
  );
  await page.goto("/plan");
  await page.getByRole("textbox", { name: "Message" }).fill("taipei, 12 may-19may");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByTestId("interrupted")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});

// ---------------- Phase 3: reality-checked plans ----------------

test("trip check shows problems and 'Fix this day' asks the AI to fix exactly those", async ({ page }) => {
  const place = (name: string, time: string, lng: number, lat: number) => ({
    name,
    category: "culture",
    time,
    durationMinutes: 90,
    estCost: 0,
    note: "",
    approxLat: lat,
    approxLng: lng,
    coords: [lng, lat],
    coordsSource: "osm",
    osmId: null,
  });
  const itinerary = {
    title: "Taipei test",
    destination: "Taipei, Taiwan",
    currency: "TWD",
    budgetTotal: null,
    startDate: "2027-05-17",
    countryCode: "TW",
    tips: [],
    center: [121.56, 25.03],
    stats: { places: 2, located: 2, approximate: 0, estTotal: 0 },
    days: [
      {
        day: 1,
        title: "Museums",
        places: [
          place("National Palace Museum", "10:00", 121.548, 25.102),
          place("Longshan Temple", "12:00", 121.4999, 25.0372),
        ],
      },
    ],
  };
  const report = {
    days: [
      {
        day: 1,
        date: "2027-05-17",
        weekday: "Monday",
        holiday: null,
        weather: { source: "typical", rainChance: 70, tempMin: 22, tempMax: 31 },
        stops: [
          { hours: "closed", hoursText: "closed all day", travel: null, lateBy: 0 },
          {
            hours: "open",
            hoursText: "06:00–22:00",
            travel: { minutes: 25, km: 9.4, mode: "ride", estimated: true },
            lateBy: 0,
          },
        ],
        issues: [
          { level: "error", kind: "closed", stopIndex: 0, message: "National Palace Museum is closed on Mondays." },
        ],
        ok: false,
      },
    ],
    summary: { days: 1, okDays: 0, errors: 1, warnings: 0, hoursKnown: 2, stops: 2 },
    notes: [],
  };
  await page.route("**/api/check", (r) => r.fulfill({ json: report }));
  let sentToAi = "";
  await page.route("**/api/chat", async (r) => {
    sentToAi = JSON.stringify(r.request().postDataJSON());
    await r.fulfill({
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
      body: 'data: {"type":"start"}\n\ndata: [DONE]\n\n',
    });
  });
  await page.addInitScript((it) => sessionStorage.setItem("tc:draft-itinerary", JSON.stringify(it)), itinerary);
  await page.goto("/plan");

  const panel = page.getByTestId("itinerary-panel");
  await expect(panel.getByTestId("health-summary")).toContainText("Trip check: 0 of 1 day looks good");
  await expect(panel.getByTestId("day-health-1")).toContainText("Mon 17 May");
  await expect(panel.getByTestId("day-health-1")).toContainText("rain 70% (typical)");
  await expect(panel.getByTestId("day-health-1")).toContainText("National Palace Museum is closed on Mondays.");
  await expect(panel.getByText("~25 min by taxi/transit")).toBeVisible();

  await panel.getByTestId("fix-day-1").click();
  await expect.poll(() => sentToAi).toContain("Please fix Day 1 (Monday 2027-05-17)");
  expect(sentToAi).toContain("National Palace Museum is closed on Mondays.");
  expect(sentToAi).toContain("keep every other day exactly the same");
});

test("group planning: quiz, fairness, re-plan suggestion, preview and apply", async ({ page }, testInfo) => {
  const fair = {
    ...DEMO_ITINERARY,
    title: "Kyoto for everyone",
    groupNote: "Day 1 has Mei's Nishiki Market; Day 2 has Arjun's bamboo grove.",
    days: DEMO_ITINERARY.days.map((d) => ({
      ...d,
      places: d.places.map((p, i) => ({ ...p, id: undefined, forWhom: i === 0 ? ["Arjun"] : ["Mei"] })),
    })),
  };
  let sent: { tripId?: string; instruction?: string } = {};
  await page.route("**/api/replan", async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({
      json: {
        proposal: {
          id: "99999999-9999-4999-8999-999999999999",
          created_by: "11111111-1111-4111-8111-111111111111",
          instruction: sent.instruction,
          itinerary: fair,
          fairness_before: 41,
          fairness_after: 78,
          status: "pending",
          created_at: new Date().toISOString(),
        },
      },
    });
  });

  await page.goto("/preview/trip");
  const panel = page.getByTestId("itinerary-panel");
  if (testInfo.project.name === "mobile") await panel.getByRole("button", { name: /Kyoto with friends/ }).click();
  await panel.getByRole("button", { name: "Group" }).click();

  // Mei and Arjun answered; I haven't, so my quiz is open.
  const fairness = page.getByTestId("fairness");
  await expect(fairness).toContainText("2/3 answered the quiz");
  await expect(fairness).toContainText("hasn't done the quiz yet");
  await expect(fairness).toContainText("Mei");

  // Answer the quiz: packed pace, love nature, no hiking.
  const quiz = page.getByTestId("quiz");
  await quiz.getByRole("button", { name: "packed" }).click();
  await quiz.getByRole("button", { name: "Nature: Love it" }).click();
  await quiz.getByRole("button", { name: "No hiking" }).click();
  await quiz.getByTestId("save-quiz").click();
  await expect(fairness).toContainText("3/3 answered the quiz");
  await expect(page.getByText(/packed pace · loves nature · No hiking/)).toBeVisible();

  // Ask for a group re-plan → it opens as a preview with the fairness change.
  await page.getByLabel("Anything else for the re-plan").fill("more street food");
  await page.getByTestId("replan").click();
  await expect(page.getByTestId("preview-banner")).toContainText("fairness 41 → 78");
  expect(sent.instruction).toBe("more street food");
  await expect(panel.getByText("Kyoto for everyone")).toBeVisible();
  await expect(page.getByTestId("group-note")).toContainText("Arjun's bamboo grove");
  await expect(panel.getByTestId("stop-for").first()).toContainText("for Arjun");
  // No voting on a plan that isn't applied yet.
  await expect(panel.getByRole("button", { name: "Vote for Kinkaku-ji" })).toHaveCount(0);

  // Back to the current plan, then apply from the Group tab.
  await page.getByRole("button", { name: "Back to current plan" }).click();
  await expect(panel.getByText("Kyoto with friends")).toBeVisible();
  await panel.getByRole("button", { name: "Group" }).click();
  await expect(page.getByTestId("proposals")).toContainText("You asked for a group re-plan");
  await page.getByTestId("proposals").getByRole("button", { name: "Apply" }).click();
  await expect(panel.getByText("Kyoto for everyone")).toBeVisible();
  await expect(page.getByTestId("preview-banner")).toHaveCount(0);
});
