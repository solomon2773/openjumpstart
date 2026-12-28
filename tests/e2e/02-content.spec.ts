import { type Page, expect, test } from "@playwright/test";
import { OWNER, createDraft, expectNotice, openAdmin, signIn, visible } from "./helpers";

test.describe.configure({ mode: "serial" });

let page: Page;

test.beforeAll(async ({ browser }) => {
  page = await (await browser.newContext()).newPage();
  await signIn(page, OWNER);
});

test.afterAll(async () => {
  await page.context().close();
});

async function addSection(label: string) {
  await visible(page.getByLabel("Add a section")).selectOption({ label });
  await page.getByRole("button", { name: "Add section" }).click();
}

test("a new page is a draft that visitors cannot see", async () => {
  await createDraft(page, "Pages", "Home");
  await visible(page.getByLabel("Address", { exact: true })).fill("");
  await page.getByRole("button", { name: "Change address" }).click();
  await expectNotice(page, "The address is now /.");

  await addSection("Hero");
  await visible(page.getByLabel(/^Heading/)).fill("Welcome to the test site");
  await visible(page.getByLabel("Main button text")).fill("About us");
  await visible(page.getByLabel("Main button link")).fill("/about");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expectNotice(page, "Draft saved.");

  const visitor = await page.request.get("/");
  expect(await visitor.text()).not.toContain("Welcome to the test site");
});

test("the preview shows the draft to signed-in people only", async ({ browser }) => {
  const id = page.url().split("/").at(-1);
  await page.goto(`/preview/${id}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Welcome to the test site");
  await expect(page.getByText("Visitors cannot see this.")).toBeVisible();

  const stranger = await (await browser.newContext()).newPage();
  await stranger.goto(`/preview/${id}`);
  await expect(stranger).toHaveURL(/\/sign-in$/);
  await stranger.context().close();
  await page.goBack();
});

test("publishing makes the page live", async () => {
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expectNotice(page, "Published. This is version 1.");
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Welcome to the test site");
  // Visitors without scripts, such as most AI crawlers, get the text too.
  expect(await (await page.request.get("/")).text()).toContain("Welcome to the test site");
});

test("an earlier version can be restored, and the restore undone", async () => {
  await page.goto("/admin");
  await openAdmin(page, "Pages");
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await page.getByRole("button", { name: /^1\. Hero/ }).click();
  await visible(page.getByLabel(/^Heading/)).fill("A second headline");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expectNotice(page, "Published. This is version 2.");
  expect(await (await page.request.get("/")).text()).toContain("A second headline");

  await page.getByRole("link", { name: "History" }).click();
  await page.getByRole("button", { name: "Restore version 1" }).click();
  await page.getByRole("button", { name: "Yes, restore version 1" }).click();
  await expectNotice(page, "Version 1 is live again, saved as version 3.");
  expect(await (await page.request.get("/")).text()).toContain("Welcome to the test site");

  await page.getByRole("button", { name: "Restore version 2" }).click();
  await page.getByRole("button", { name: "Yes, restore version 2" }).click();
  await expectNotice(page, "Version 2 is live again, saved as version 4.");
  expect(await (await page.request.get("/")).text()).toContain("A second headline");
});

test("a page that is not finished cannot be published", async () => {
  await createDraft(page, "Pages", "About us");
  await addSection("Text");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Text is needed." })).toBeVisible();
  expect((await page.request.get("/about-us")).status()).toBe(404);

  // The text is written in the visual editor: bold comes from its toolbar.
  const text = visible(page.getByRole("textbox", { name: /^Text/ }));
  await text.click();
  await text.pressSequentially("We are a ");
  await visible(page.getByRole("button", { name: "Bold" })).click();
  await text.pressSequentially("test");
  await visible(page.getByRole("button", { name: "Bold" })).click();
  await text.pressSequentially(" organization.");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expectNotice(page, "Published. This is version 1.");
  await page.goto("/about-us");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("About us");
  await expect(page.locator("strong", { hasText: "test" })).toBeVisible();
});

test("changing a live address redirects the old one", async () => {
  await page.goto("/admin");
  await openAdmin(page, "Pages");
  await page.getByRole("link", { name: "About us", exact: true }).click();
  await visible(page.getByLabel("Address", { exact: true })).fill("About");
  await page.getByRole("button", { name: "Change address" }).click();
  await expectNotice(page, "The address is now /about.");
  await page.goto("/about-us");
  await expect(page).toHaveURL(/\/about$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("About us");
});

test("the menu is edited in one place and shows on every page", async () => {
  await page.goto("/admin");
  await openAdmin(page, "Menus");
  await page.getByRole("button", { name: "Add link" }).first().click();
  await visible(page.getByLabel(/^Text/)).fill("About");
  await visible(page.getByLabel(/^Link/)).fill("/about");
  await page.getByRole("button", { name: "Save menus" }).click();
  await expectNotice(page, "Saved. The change is live.");
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "About" }).click();
  await expect(page).toHaveURL(/\/about$/);
});

test("blog posts are grouped by categories that editors create", async () => {
  await page.goto("/admin");
  await openAdmin(page, "Blog categories");
  await visible(page.getByLabel("Name")).first().fill("News");
  await page.getByRole("button", { name: "Add category" }).click();
  await expectNotice(page, 'Created "News".');

  await createDraft(page, "Blog posts", "Our first post");
  await page.getByLabel("News").check();
  await visible(page.getByRole("textbox", { name: /^Text/ })).fill("Hello from the blog.");
  await visible(page.getByLabel("Search description")).fill(
    "The first post on the test site, written by the automatic tests.",
  );
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expectNotice(page, "Published. This is version 1.");

  await page.goto("/blog");
  await page.getByRole("link", { name: "News", exact: true }).click();
  await expect(page).toHaveURL(/\/blog\/category\/news$/);
  await page.getByRole("link", { name: "Our first post" }).click();
  await expect(page).toHaveURL(/\/blog\/our-first-post$/);
  await expect(page.getByText("Hello from the blog.")).toBeVisible();
});

test("the list shows what search engines still need", async () => {
  await page.goto("/admin");
  await openAdmin(page, "Pages");
  const row = page.getByRole("row", { name: /About us/ });
  await expect(row.getByText("Needs description")).toBeVisible();
});

test("a page in the trash is off the site and can come back as a draft", async () => {
  await page.getByRole("link", { name: "About us", exact: true }).click();
  await page.getByRole("button", { name: "Move to the trash" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Pages" })).toBeVisible();
  expect((await page.request.get("/about")).status()).toBe(404);

  await page.getByRole("link", { name: "Open the trash" }).click();
  await page.getByRole("button", { name: "Take out of the trash" }).click();
  await expect(page.getByText("The trash is empty.")).toBeVisible();
  await page.getByRole("link", { name: "Back to pages" }).click();
  await expect(page.getByRole("row", { name: /About us/ }).getByText("Draft")).toBeVisible();
  expect((await page.request.get("/about")).status()).toBe(404);
});

test("the app's private clock address is closed to everyone else", async () => {
  expect((await page.request.post("/api/internal/clock")).status()).toBe(404);
  expect(
    (await page.request.post("/api/internal/clock", { headers: { authorization: "Bearer guess" } })).status(),
  ).toBe(404);
});
