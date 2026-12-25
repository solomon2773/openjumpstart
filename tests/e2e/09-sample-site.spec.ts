import { type Page, expect, test } from "@playwright/test";
import { OWNER, expectNotice, openAdmin, signIn } from "./helpers";

/** The sample site offered to a site that has no home page. */
test.describe.configure({ mode: "serial" });

let page: Page;

test.beforeAll(async ({ browser }) => {
  page = await (await browser.newContext()).newPage();
  await signIn(page, OWNER);
});
test.afterAll(async () => {
  await page.context().close();
});

test("a site with a home page is not offered the sample", async () => {
  await expect(page.getByRole("heading", { name: "Write and edit" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your site has no home page yet" })).toHaveCount(0);
});

test("without a home page, the dashboard offers two ways to begin", async () => {
  await openAdmin(page, "Pages");
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await page.getByRole("button", { name: "Take off the live site" }).click();
  await expectNotice(page, "Taken off the live site.");
  await page.getByRole("button", { name: "Move to the trash" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Pages" })).toBeVisible();

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "This website is being set up." })).toBeVisible();
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Your site has no home page yet" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Copy a site", exact: true }).last()).toHaveAttribute("href", "/admin/import");
});

test("the sample site is added and published, and leaves existing content alone", async () => {
  await page.getByRole("button", { name: "Add the sample site" }).click();
  await expectNotice(page, /Added the sample site: \d+ items, all published\./);
  await expect(page.getByRole("heading", { name: "Your site has no home page yet" })).toHaveCount(0);

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Say in one line what your organization does" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "What we do" })).toBeVisible();
  await expect(page.getByRole("link", { name: /After-school club/ }).first()).toBeVisible();
  await expect(page.getByText("My daughter looks forward to the club all day.")).toBeVisible();

  await page.goto("/programs/weekend-workshops");
  await expect(page.getByRole("heading", { level: 1, name: "Weekend workshops" })).toBeVisible();
  await page.goto("/blog/welcome-to-our-new-website");
  await expect(page.getByRole("heading", { level: 1, name: "Welcome to our new website" })).toBeVisible();
  await page.goto("/events/open-house");
  await expect(page.getByRole("heading", { level: 1, name: "Open house" })).toBeVisible();

  // The About page that was already here is still the owner's own.
  await page.goto("/admin");
  await openAdmin(page, "Pages");
  await expect(page.getByRole("link", { name: "About us", exact: true })).toHaveCount(1);
  await openAdmin(page, "Activity");
  await expect(page.getByText(/Added the sample site \(\d+ items\)\./)).toBeVisible();
});
