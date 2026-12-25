import { createHmac } from "node:crypto";
import { type Server, createServer } from "node:http";
import { type Page, expect, test } from "@playwright/test";
import { E2E_FAKE_PAYPAL, E2E_FAKE_STRIPE } from "../../playwright.config";
import { OWNER, createDraft, expectNotice, expectProblem, openAdmin, signIn, visible } from "./helpers";

/**
 * The mailing list and donations. Stripe and PayPal are played by two
 * small stand-in servers, so no real payment account is involved.
 */
test.describe.configure({ mode: "serial" });

const WEBHOOK_SECRET = "whsec_e2e_only_not_a_real_secret";
let page: Page;
let fakeStripe: Server;
let fakePayPal: Server;
const stripeRequests: { path: string; auth: string; body: URLSearchParams }[] = [];
const paypalRequests: { path: string; body: string }[] = [];

function readBody(request: import("node:http").IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => resolve(body));
  });
}

test.beforeAll(async ({ browser }) => {
  page = await (await browser.newContext()).newPage();
  await signIn(page, OWNER);

  fakeStripe = createServer(async (request, response) => {
    const body = await readBody(request);
    if (request.method === "POST" && request.url === "/v1/checkout/sessions") {
      stripeRequests.push({
        path: request.url,
        auth: request.headers.authorization ?? "",
        body: new URLSearchParams(body),
      });
      const id = `cs_test_${stripeRequests.length}`;
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ id, object: "checkout.session", url: `${E2E_FAKE_STRIPE}/pay/${id}` }));
      return;
    }
    response.writeHead(200, { "content-type": "text/html" });
    response.end("<h1>Stand-in card payment page</h1>");
  }).listen(Number(new URL(E2E_FAKE_STRIPE).port), "127.0.0.1");

  fakePayPal = createServer(async (request, response) => {
    const body = await readBody(request);
    paypalRequests.push({ path: request.url ?? "", body });
    const json = (value: unknown) => {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify(value));
    };
    if (request.url === "/v1/oauth2/token") return json({ access_token: "fake-token" });
    if (request.url === "/v2/checkout/orders") {
      return json({ id: "ORDER-E2E-1", links: [{ rel: "payer-action", href: `${E2E_FAKE_PAYPAL}/approve/ORDER-E2E-1` }] });
    }
    if (request.url === "/v2/checkout/orders/ORDER-E2E-1/capture") {
      return json({
        status: "COMPLETED",
        payer: { email_address: "pat@example.org", name: { given_name: "Pat", surname: "PayPal" } },
        purchase_units: [{ payments: { captures: [{ status: "COMPLETED", amount: { value: "25.00", currency_code: "USD" } }] } }],
      });
    }
    response.writeHead(200, { "content-type": "text/html" });
    response.end("<h1>Stand-in PayPal page</h1>");
  }).listen(Number(new URL(E2E_FAKE_PAYPAL).port), "127.0.0.1");
});

test.afterAll(async () => {
  await page.context().close();
  fakeStripe.close();
  fakePayPal.close();
});

async function sendStripeEvent(event: unknown, secret = WEBHOOK_SECRET) {
  const payload = JSON.stringify(event);
  const time = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", secret).update(`${time}.${payload}`).digest("hex");
  return page.request.post("/api/webhooks/stripe", {
    headers: { "stripe-signature": `t=${time},v1=${signature}`, "content-type": "application/json" },
    data: payload,
  });
}

// --- Mailing list ----------------------------------------------------------

test("a visitor joins the mailing list from a page", async ({ browser }) => {
  await createDraft(page, "Pages", "News");
  await visible(page.getByLabel("Add a section")).selectOption({ label: "Mailing list sign-up" });
  await page.getByRole("button", { name: "Add section" }).click();
  await visible(page.getByLabel("Search description")).fill(
    "News from the test organization, with a box to join our mailing list.",
  );
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expectNotice(page, "Published. This is version 1.");

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto("/news");
  await visitor.getByLabel("Your email address").fill("Vera.Visitor@Example.org");
  await visitor.getByRole("button", { name: "Sign up" }).click();
  await expect(visitor.getByRole("status")).toHaveText("Thank you. You are on the list.");

  // An automated form-filler completes the hidden field, and is quietly ignored.
  await visitor.reload();
  await visitor.getByLabel("Your email address").fill("robot@example.org");
  await visitor.locator('input[name="website"]').evaluate((field: HTMLInputElement) => (field.value = "https://spam.example"));
  await visitor.getByRole("button", { name: "Sign up" }).click();
  await expect(visitor.getByRole("status")).toHaveText("Thank you. You are on the list.");
  await visitor.context().close();
});

let unsubscribeLink = "";

test("the list is in the admin screen and can be exported", async ({ browser }) => {
  await page.goto("/admin");
  await openAdmin(page, "Mailing list");
  await expect(page.getByRole("rowheader", { name: "vera.visitor@example.org" })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: "robot@example.org" })).toHaveCount(0);
  await expect(page.getByText("/news")).toBeVisible();

  const exported = await page.request.get("/api/admin/subscribers/export");
  expect(exported.headers()["content-disposition"]).toContain("mailing-list-");
  const csv = await exported.text();
  expect(csv).toContain("vera.visitor@example.org");
  unsubscribeLink = /https?:\/\/[^,\s]+\/unsubscribe\/[A-Za-z0-9_-]+/.exec(csv)?.[0] ?? "";
  expect(unsubscribeLink).not.toBe("");

  const stranger = await browser.newContext();
  expect((await stranger.request.get("/api/admin/subscribers/export")).status()).toBe(401);
  await stranger.close();
});

test("a person takes themselves off the list with their link", async ({ browser }) => {
  const visitor = await (await browser.newContext()).newPage();
  // Only opening the link changes nothing, so link checkers cannot unsubscribe people.
  await visitor.goto(new URL(unsubscribeLink).pathname);
  await expect(visitor.getByText(/^ve•+@example\.org$/)).toBeVisible();
  await page.reload();
  await expect(page.getByText("Subscribed", { exact: true })).toBeVisible();

  await visitor.getByRole("button", { name: "Yes, unsubscribe me" }).click();
  await expect(visitor.getByRole("status")).toContainText("You have been taken off the mailing list.");
  await visitor.goto("/unsubscribe/not-a-real-link-0123456789");
  await expect(visitor.getByText("This link is not valid any more.")).toBeVisible();
  await visitor.context().close();

  await page.reload();
  await expect(page.getByText("Unsubscribed", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await page.getByRole("button", { name: "Yes, remove" }).click();
  await expect(page.getByRole("rowheader", { name: "vera.visitor@example.org" })).toHaveCount(0);
});

// --- Donations -------------------------------------------------------------

test("with donations off, the donate page says so", async () => {
  await page.goto("/donate");
  await expect(page.getByText("Online donations are not open yet.")).toBeVisible();
});

test("an existing payment link can be used from day one", async () => {
  await page.goto("/admin");
  await openAdmin(page, "Donation settings");
  await visible(page.getByLabel("How donations work")).selectOption("link");
  await visible(page.getByLabel("Payment link")).fill("https://donate.stripe.com/test_existing_link");
  await page.getByRole("button", { name: "Save donation settings" }).click();
  await expectNotice(page, "Saved. The change is live.");
  await page.goto("/donate");
  await expect(page.getByRole("link", { name: "Donate now" })).toHaveAttribute(
    "href",
    "https://donate.stripe.com/test_existing_link",
  );
});

test("payment keys are saved encrypted and never shown again", async () => {
  await page.goto("/admin");
  await openAdmin(page, "Donation settings");
  await visible(page.getByLabel("How donations work")).selectOption("form");
  await page.getByRole("button", { name: "Save donation settings" }).click();
  await expectNotice(page, "Saved. The change is live.");

  await visible(page.getByLabel("Enter the Stripe secret key")).fill("not-a-stripe-key");
  await page.getByRole("button", { name: "Save key" }).first().click();
  await expectProblem(page, "A stripe secret key starts with sk_ or rk_.");

  const keys: [string, string][] = [
    ["Stripe secret key", "sk_test_e2e_only_not_a_real_key_1234"],
    ["Stripe webhook signing secret", WEBHOOK_SECRET],
    ["PayPal client ID", "paypal-client-id-e2e-only"],
    ["PayPal secret", "paypal-secret-e2e-only-5678"],
  ];
  for (const [label, value] of keys) {
    await visible(page.getByLabel(`Enter the ${label}`)).fill(value);
    await visible(page.getByLabel(`Enter the ${label}`)).press("Enter");
    await expect(page.getByText(`Saved, ending in ${value.slice(-4)}`)).toBeVisible();
  }
  const html = await page.content();
  for (const [, value] of keys) expect(html).not.toContain(value);
  await openAdmin(page, "Activity");
  await expect(page.getByText("Saved a new Stripe secret key.")).toBeVisible();
});

test("a donor is sent to the card payment page, and nothing counts until Stripe confirms", async ({ browser }) => {
  // A project to give to, with a goal.
  await createDraft(page, "Donation projects", "New laptops");
  await visible(page.getByLabel("Goal amount")).fill("1000");
  await visible(page.getByLabel("Already raised outside this site")).fill("200");
  await visible(page.getByLabel("Search description")).fill(
    "Help us buy new laptops for the students in our after-school program.",
  );
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expectNotice(page, "Published. This is version 1.");

  const donor = await (await browser.newContext()).newPage();
  await donor.goto("/donate/new-laptops");
  await expect(donor.getByText("$200 raised of $1,000")).toBeVisible();
  await donor.getByText("$50", { exact: true }).click();
  await donor.getByRole("button", { name: "Donate by card" }).click();
  await expect(donor.getByRole("heading", { name: "Stand-in card payment page" })).toBeVisible();

  const sent = stripeRequests.at(-1)!;
  expect(sent.auth).toBe("Bearer sk_test_e2e_only_not_a_real_key_1234");
  expect(sent.body.get("mode")).toBe("payment");
  expect(sent.body.get("line_items[0][price_data][unit_amount]")).toBe("5000");
  expect(sent.body.get("line_items[0][price_data][currency]")).toBe("usd");
  expect(sent.body.get("submit_type")).toBe("donate");
  expect(sent.body.get("success_url")).toMatch(/\/donate\/thanks$/);

  await page.goto("/admin");
  await openAdmin(page, "Donations");
  await expect(page.getByText("Nothing received yet.")).toBeVisible();
  await donor.context().close();
});

test("a message that Stripe did not sign is refused", async () => {
  const event = {
    id: "evt_fake",
    object: "event",
    type: "checkout.session.completed",
    data: { object: { id: "cs_test_1", payment_status: "paid", amount_total: 5000, currency: "usd" } },
  };
  expect((await sendStripeEvent(event, "whsec_someone_elses_secret")).status()).toBe(400);
  expect((await page.request.post("/api/webhooks/stripe", { data: event })).status()).toBe(400);
  await page.reload();
  await expect(page.getByText("Nothing received yet.")).toBeVisible();
});

test("Stripe's signed confirmation records the donation and moves the project forward", async () => {
  const event = {
    id: "evt_1",
    object: "event",
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_test_1",
        object: "checkout.session",
        payment_status: "paid",
        amount_total: 5000,
        currency: "usd",
        customer_details: { name: "Dana Donor", email: "dana@example.org" },
      },
    },
  };
  expect((await sendStripeEvent(event)).status()).toBe(200);
  // Stripe may deliver the same message twice. It must count once.
  expect((await sendStripeEvent(event)).status()).toBe(200);

  await page.reload();
  await expect(page.getByText("$50.00 from 1 donation")).toBeVisible();
  const row = page.getByRole("row", { name: /Dana Donor/ });
  await expect(row.getByText("New laptops")).toBeVisible();
  await expect(row.getByText("Card (Stripe)")).toBeVisible();
  await expect(row.getByText("Received")).toBeVisible();

  await page.goto("/donate/new-laptops");
  await expect(page.getByText("$250 raised of $1,000")).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "25");
});

test("a monthly donation is set up as a subscription, by card only", async ({ browser }) => {
  const donor = await (await browser.newContext()).newPage();
  await donor.goto("/donate");
  await donor.getByText("Monthly", { exact: true }).click();
  await expect(donor.getByRole("button", { name: "Donate with PayPal" })).toHaveCount(0);
  await donor.getByLabel(/Or another amount/).fill("12.50");
  await donor.getByRole("button", { name: "Give monthly by card" }).click();
  await expect(donor.getByRole("heading", { name: "Stand-in card payment page" })).toBeVisible();
  const sent = stripeRequests.at(-1)!;
  expect(sent.body.get("mode")).toBe("subscription");
  expect(sent.body.get("line_items[0][price_data][unit_amount]")).toBe("1250");
  expect(sent.body.get("line_items[0][price_data][recurring][interval]")).toBe("month");
  await donor.context().close();
});

test("amounts that make no sense are refused before any payment page", async ({ browser }) => {
  const donor = await (await browser.newContext()).newPage();
  await donor.goto("/donate");
  const before = stripeRequests.length;
  for (const [typed, message] of [
    ["0.50", "The smallest donation is 1.00."],
    ["-20", "Enter an amount in numbers"],
    ["99999999", "For a gift this large"],
  ]) {
    await donor.getByLabel(/Or another amount/).fill(typed);
    await donor.getByRole("button", { name: "Donate by card" }).click();
    await expectProblem(donor, message);
  }
  expect(stripeRequests.length).toBe(before);
  await donor.context().close();
});

test("a PayPal donation is collected only after the donor approves it", async ({ browser }) => {
  const donor = await (await browser.newContext()).newPage();
  await donor.goto("/donate");
  await donor.getByText("$25", { exact: true }).click();
  await donor.getByRole("button", { name: "Donate with PayPal" }).click();
  await expect(donor.getByRole("heading", { name: "Stand-in PayPal page" })).toBeVisible();
  const order = JSON.parse(paypalRequests.find((entry) => entry.path === "/v2/checkout/orders")!.body);
  expect(order.intent).toBe("CAPTURE");
  expect(order.purchase_units[0].amount).toEqual({ currency_code: "USD", value: "25.00" });
  expect(paypalRequests.some((entry) => entry.path.endsWith("/capture"))).toBe(false);

  // Someone guessing at the return address gets nothing recorded.
  await donor.goto("/donate/paypal-return?token=ORDER-SOMEONE-ELSE");
  await expect(donor).toHaveURL(/\/donate\?problem=2$/);
  await expectProblem(donor, "nothing was charged");

  await donor.goto("/donate/paypal-return?token=ORDER-E2E-1");
  await expect(donor).toHaveURL(/\/donate\/thanks$/);
  await expect(donor.getByRole("heading", { name: "Thank you" })).toBeVisible();
  await donor.context().close();

  await page.goto("/admin");
  await openAdmin(page, "Donations");
  await expect(page.getByText("$75.00 from 2 donations")).toBeVisible();
  await expect(page.getByRole("row", { name: /Pat PayPal/ }).getByText("PayPal", { exact: true })).toBeVisible();
});

test("a refund in Stripe is marked on the record, and the export has everything", async () => {
  const [first] = await (async () => {
    const csv = await (await page.request.get("/api/admin/donations/export")).text();
    return [csv];
  })();
  expect(first).toContain("Dana Donor");
  expect(first).toContain("50.00,USD");

  // The record's own id travels with the payment, and comes back on a refund.
  const donationId = stripeRequests[0].body.get("metadata[donation_id]");
  const refund = {
    id: "evt_2",
    object: "event",
    type: "charge.refunded",
    data: { object: { id: "ch_1", object: "charge", refunded: true, metadata: { donation_id: donationId } } },
  };
  expect((await sendStripeEvent(refund)).status()).toBe(200);
  await page.reload();
  await expect(page.getByRole("row", { name: /Dana Donor/ }).getByText("Refunded")).toBeVisible();
  await expect(page.getByText("$25.00 from 1 donation")).toBeVisible();
});
