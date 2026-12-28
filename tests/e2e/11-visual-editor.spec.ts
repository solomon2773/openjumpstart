import { type Page, expect, test } from "@playwright/test";
import { OWNER, createDraft, expectNotice, signIn, visible } from "./helpers";

/**
 * Formatted text is written in a visual editor, each section has design
 * choices, and the design view shows a page beside its forms.
 */
test.describe.configure({ mode: "serial" });

let page: Page;
let id = "";

test.beforeAll(async ({ browser }) => {
  page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await signIn(page, OWNER);
});

test.afterAll(async () => {
  await page.context().close();
});

const tool = (name: string) => visible(page.getByRole("button", { name, exact: true }));
const editor = () => visible(page.getByRole("textbox", { name: /^Text/ }));

test("formatted text is written without knowing any code", async () => {
  await createDraft(page, "Pages", "Our work");
  id = page.url().split("/").at(-1)!;
  await visible(page.getByLabel("Add a section")).selectOption({ label: "Text" });
  await page.getByRole("button", { name: "Add section" }).click();

  await editor().click();
  await visible(page.getByLabel("Text style")).selectOption({ label: "Heading" });
  await tool("Align center").click();
  await editor().pressSequentially("What we do");
  await editor().press("Enter");
  await editor().pressSequentially("We ");
  await tool("Underline").click();
  await editor().pressSequentially("teach");
  await tool("Underline").click();
  await editor().pressSequentially(" and ");
  await tool("Highlight").click();
  await editor().pressSequentially("mentor");
  await tool("Highlight").click();
  await editor().pressSequentially(".");
  await editor().press("Enter");
  await tool("Bulleted list").click();
  await editor().pressSequentially("Coding");
  await editor().press("Enter");
  await editor().pressSequentially("Mentoring");

  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expectNotice(page, "Published. This is version 1.");

  await page.goto("/our-work");
  const heading = page.getByRole("heading", { level: 2, name: "What we do" });
  await expect(heading).toHaveCSS("text-align", "center");
  await expect(page.locator("main u")).toHaveText("teach");
  await expect(page.locator("main mark")).toHaveText("mentor");
  await expect(page.locator("main ul li")).toHaveText(["Coding", "Mentoring"]);
});

test("a link and a table are added from the toolbar", async () => {
  await page.goto(`/admin/content/page/${id}`);
  await visible(page.getByRole("button", { name: /^1\. Text/ })).click();
  // The saved text opens in the editor as it was written.
  await expect(editor().locator("h2")).toHaveText("What we do");

  await editor().locator("li", { hasText: "Mentoring" }).click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Give today");
  await page.keyboard.press("Shift+Home");
  await tool("Link").click();
  await visible(page.getByLabel("Link address")).fill("/donate");
  await page.getByRole("button", { name: "Set link" }).click();
  // The cursor now sits behind the link, so the table is added after it.
  await tool("Table").click();
  await page.keyboard.type("Year");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Students");
  await page.keyboard.press("Tab");
  await expect(visible(page.getByRole("toolbar", { name: "Table" }))).toBeVisible();
  await tool("Remove this column").click();
  await tool("Add a row below").click();

  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expectNotice(page, "Published. This is version 2.");
  await page.goto("/our-work");
  await expect(page.locator("main").getByRole("link", { name: "Give today" })).toHaveAttribute("href", "/donate");
  await expect(page.locator("main table th")).toHaveText(["Year", "Students"]);
  await expect(page.locator("main table tr")).toHaveCount(4);
});

test("the HTML can be edited, and unsafe parts never reach visitors", async () => {
  await page.goto(`/admin/content/page/${id}`);
  await visible(page.getByRole("button", { name: /^1\. Text/ })).click();
  await tool("Edit as HTML").click();
  const source = visible(page.getByLabel(/^HTML of/));
  await expect(source).toHaveValue(/<h2 style="text-align: center;?">What we do<\/h2>/);
  await source.fill(
    '<h2>Pasted from the old site</h2><p style="position: fixed; color: red" onclick="window.hacked = 1">A <span style="color: #c8254b">red</span> word.</p><script>window.hacked = 1</script><img src="https://example.org/x.png" onerror="window.hacked = 1" alt="">',
  );
  await page.getByRole("button", { name: "Back to the visual editor" }).click();
  await expect(editor().locator("h2")).toHaveText("Pasted from the old site");

  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expectNotice(page, "Published. This is version 3.");
  await page.goto("/our-work");
  await expect(page.getByRole("heading", { level: 2, name: "Pasted from the old site" })).toBeVisible();
  await expect(page.locator("main span", { hasText: "red" })).toHaveCSS("color", "rgb(200, 37, 75)");
  const html = await (await page.request.get("/our-work")).text();
  expect(html).not.toContain("window.hacked");
  expect(html).not.toContain("position: fixed");
  expect(await page.evaluate(() => (window as unknown as { hacked?: number }).hacked)).toBeUndefined();
});

test("each section has its own design choices", async () => {
  await page.goto(`/admin/content/page/${id}`);
  await visible(page.getByRole("button", { name: /^1\. Text/ })).click();
  await visible(page.getByLabel("Background", { exact: true })).selectOption({ label: "Dark" });
  await visible(page.getByLabel("Alignment")).selectOption({ label: "Centered" });
  await visible(page.getByLabel("Space above and below")).selectOption({ label: "Roomy" });
  await visible(page.getByLabel(/^Name for links/)).fill("Our Work");
  await page.getByRole("button", { name: "Duplicate Text section 1" }).click();
  await visible(page.getByLabel("Background", { exact: true })).selectOption({ label: "Own color" });
  await visible(page.getByRole("textbox", { name: "Own background color", exact: true })).fill("#ffe9a8");
  await visible(page.getByLabel(/^Name for links/)).fill("");

  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expectNotice(page, "Published. This is version 4.");
  await page.goto("/our-work#our-work");

  const dark = page.locator('.sec[data-bg="dark"] > section');
  await expect(dark).toHaveCSS("background-color", "rgb(20, 21, 28)");
  await expect(dark.getByRole("heading", { level: 2 })).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(dark.locator("> div")).toHaveCSS("padding-top", "128px");
  await expect(page.locator("#our-work")).toBeInViewport();
  const own = page.locator('.sec[data-bg="custom"] > section');
  await expect(own).toHaveCSS("background-color", "rgb(255, 233, 168)");
  // On a light color of one's own, the text stays dark.
  await expect(own.getByRole("heading", { level: 2 })).not.toHaveCSS("color", "rgb(255, 255, 255)");
});

test("the design view shows changes before they are saved", async () => {
  await page.goto(`/admin/content/page/${id}`);
  await page.getByRole("button", { name: "Design view" }).click();
  const view = page.getByRole("dialog", { name: "Design view" });
  const preview = view.frameLocator('iframe[title="Preview of this page"]');
  await expect(preview.getByRole("heading", { level: 1, name: "Our work" })).toBeVisible();
  await expect(preview.getByText("Visitors cannot see this")).toHaveCount(0);

  // Selecting a section in the preview opens its form.
  await preview.locator(".sec").nth(1).click();
  await expect(view.getByRole("button", { name: /^2\. Text/ })).toHaveAttribute("aria-expanded", "true");
  await view.getByLabel(/^Heading/).fill("Typed a moment ago");
  await expect(preview.getByRole("heading", { level: 2, name: "Typed a moment ago" })).toBeVisible();
  await view.getByLabel("Background", { exact: true }).selectOption({ label: "Brand color" });
  await expect(preview.locator('.sec[data-bg="accent"]')).toHaveCount(1);

  // A link in the preview does not leave the page being designed.
  await preview.getByRole("contentinfo").getByRole("link", { name: "openjumpstart" }).click();
  await expect(preview.getByRole("heading", { level: 1, name: "Our work" })).toBeVisible();
  await expect(view).toBeVisible();

  await view.getByRole("button", { name: "Phone" }).click();
  await expect(view.locator("iframe")).toHaveCSS("width", "390px");

  // Nothing was saved yet, so visitors and the saved draft are unchanged.
  expect(await (await page.request.get("/our-work")).text()).not.toContain("Typed a moment ago");
  expect(await (await page.request.get(`/preview/${id}`)).text()).not.toContain("Typed a moment ago");

  await view.getByRole("button", { name: "Save draft" }).click();
  await expect(view.getByRole("status").filter({ hasText: "Draft saved." })).toBeVisible();
  expect(await (await page.request.get(`/preview/${id}`)).text()).toContain("Typed a moment ago");
  await view.getByRole("button", { name: "Close the design view" }).click();
  await expect(view).toHaveCount(0);
});

test("only the site itself may show a preview inside a page", async () => {
  expect((await page.request.get(`/preview/${id}`)).headers()["x-frame-options"]).toBe("SAMEORIGIN");
  expect((await page.request.get("/our-work")).headers()["x-frame-options"]).toBe("DENY");
  expect((await page.request.get("/admin")).headers()["x-frame-options"]).toBe("DENY");
});
