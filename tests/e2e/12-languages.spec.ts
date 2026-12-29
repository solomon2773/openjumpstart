import { type Page, expect, test } from "@playwright/test";
import { OWNER, createDraft, expectNotice, expectProblem, openAdmin, signIn, visible } from "./helpers";

/**
 * A site in more than one language: the language code leads every
 * address, each item is written in one language and can be translated,
 * and visitors switch between the versions.
 */
test.describe.configure({ mode: "serial" });

let page: Page;
let english = "";
let spanish = "";

test.beforeAll(async ({ browser }) => {
  page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await signIn(page, OWNER);
});

test.afterAll(async () => {
  await page.context().close();
});

const redirectOf = async (from: string, baseURL: string | undefined) => {
  const answer = await page.request.get(from, { maxRedirects: 0 });
  return { status: answer.status(), to: answer.headers().location ? new URL(answer.headers().location, baseURL).pathname : "" };
};

test("a post is written in the site's one language first", async () => {
  await createDraft(page, "Blog posts", "Harvest day");
  english = page.url().split("/").at(-1)!;
  await visible(page.getByRole("button", { name: "Edit as HTML", exact: true })).click();
  await visible(page.getByLabel(/^HTML of/)).fill('<p>We picked apples all morning. Read about <a href="/giving">giving</a>.</p>');
  await page.getByRole("button", { name: "Back to the visual editor" }).click();
  await visible(page.getByLabel("Date shown on the post")).fill("2027-03-14T10:00");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expectNotice(page, "Published. This is version 1.");
  // With one language there is nothing to translate into, and nothing to choose.
  await expect(page.getByRole("heading", { level: 2, name: "Languages" })).toHaveCount(0);
  await page.goto("/blog/harvest-day");
  await expect(page.getByRole("heading", { level: 1, name: "Harvest day" })).toBeVisible();
  await expect(page.getByText("March 14, 2027")).toBeVisible();
});

test("a second language puts the language code in every address", async ({ baseURL }) => {
  await page.goto("/admin");
  await openAdmin(page, "Languages");
  await page.getByRole("button", { name: "Add language" }).click();
  await visible(page.getByRole("textbox", { name: /^Code/ })).nth(1).fill("ES");
  await visible(page.getByRole("textbox", { name: /^Name, as visitors see it/ })).nth(1).fill("Español");
  await page.getByRole("button", { name: "Save languages" }).click();
  await expectNotice(page, "Saved. The change is live.");
  // The code is kept the way it shows in addresses.
  await page.reload();
  await expect(visible(page.getByRole("textbox", { name: /^Code/ })).nth(1)).toHaveValue("es");

  // The address without a language leads on to the main language. That can change, so it is not a lasting redirect.
  expect(await redirectOf("/", baseURL)).toEqual({ status: 307, to: "/en" });
  expect(await redirectOf("/blog/harvest-day", baseURL)).toEqual({ status: 307, to: "/en/blog/harvest-day" });
  expect(await redirectOf("/blog", baseURL)).toEqual({ status: 307, to: "/en/blog" });

  await page.goto("/en/blog/harvest-day");
  await expect(page.getByRole("heading", { level: 1, name: "Harvest day" })).toBeVisible();
  await expect(page.locator(".site-theme").first()).toHaveAttribute("lang", "en");
  // Links in the menu and in the text stay in the page's language.
  await expect(page.getByRole("banner").getByRole("link", { name: "Giving", exact: true })).toHaveAttribute("href", "/en/giving");
  await expect(page.getByRole("main").getByRole("link", { name: "giving", exact: true })).toHaveAttribute("href", "/en/giving");
  // Nothing is written in Spanish yet, so no link leads there.
  await expect(page.getByRole("navigation", { name: "Language" })).toHaveCount(0);
  expect((await page.request.get("/es/blog/harvest-day")).status()).toBe(404);
});

test("an item is translated from its editing page", async () => {
  await page.goto(`/admin/content/post/${english}`);
  await expect(page.getByText("This blog post is written in English.")).toBeVisible();
  await page.getByRole("button", { name: "Translate into Español" }).click();
  await expect(page).not.toHaveURL(new RegExp(`${english}$`));
  await expect(page.getByText("This blog post is written in Español.")).toBeVisible();
  spanish = page.url().split("/").at(-1)!;
  // It starts as a copy at the same address, and links back to the original.
  await expect(visible(page.getByLabel("Address", { exact: true }))).toHaveValue("harvest-day");
  await expect(page.getByRole("link", { name: "English: Harvest day" })).toHaveAttribute("href", `/admin/content/post/${english}`);
  await expect(page.getByRole("button", { name: /^Translate into/ })).toHaveCount(0);

  await visible(page.getByRole("textbox", { name: /^Title/ })).fill("Día de cosecha");
  await visible(page.getByRole("button", { name: "Edit as HTML", exact: true })).click();
  await visible(page.getByLabel(/^HTML of/)).fill('<p>Recogimos manzanas toda la mañana. Lee sobre <a href="/giving">cómo donar</a>.</p>');
  await page.getByRole("button", { name: "Back to the visual editor" }).click();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expectNotice(page, "Draft saved.");

  // The preview already shows it the way Spanish pages look.
  await page.goto(`/preview/${spanish}`);
  await expect(page.getByRole("heading", { level: 1, name: "Día de cosecha" })).toBeVisible();
  await expect(page.getByText("14 de marzo de 2027")).toBeVisible();
  // Visitors see nothing of it until it is published.
  expect((await page.request.get("/es/blog/harvest-day")).status()).toBe(404);
  await page.goto("/en/blog/harvest-day");
  await expect(page.getByRole("navigation", { name: "Language" })).toHaveCount(0);

  await page.goto(`/admin/content/post/${spanish}`);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expectNotice(page, "Published. This is version 1.");
  await expect(page.getByRole("link", { name: "See the live page" })).toHaveAttribute("href", "/es/blog/harvest-day");
});

test("visitors switch between the two languages", async ({ baseURL }) => {
  await page.goto("/en/blog/harvest-day");
  const languages = page.getByRole("navigation", { name: "Language" });
  await expect(languages.getByRole("link", { name: "English", exact: true })).toHaveAttribute("aria-current", "page");
  await languages.getByRole("link", { name: "Español", exact: true }).click();
  await expect(page).toHaveURL(/\/es\/blog\/harvest-day$/);
  await expect(page.getByRole("heading", { level: 1, name: "Día de cosecha" })).toBeVisible();
  await expect(page.getByText("Recogimos manzanas toda la mañana.")).toBeVisible();
  await expect(page.getByText("14 de marzo de 2027")).toBeVisible();
  await expect(page.locator(".site-theme").first()).toHaveAttribute("lang", "es");
  await expect(page.getByRole("main").getByRole("link", { name: "cómo donar" })).toHaveAttribute("href", "/es/giving");
  // On the Spanish page the switcher itself is named in Spanish.
  await expect(page.getByRole("navigation", { name: "Idioma" }).getByRole("link", { name: "English", exact: true })).toHaveAttribute(
    "href",
    "/en/blog/harvest-day",
  );

  // Search engines are told about both versions, and which one is the default.
  const html = await (await page.request.get("/es/blog/harvest-day")).text();
  expect(html).toContain(`hrefLang="en" href="${baseURL}/en/blog/harvest-day"`);
  expect(html).toContain(`hrefLang="es" href="${baseURL}/es/blog/harvest-day"`);
  expect(html).toContain(`hrefLang="x-default" href="${baseURL}/en/blog/harvest-day"`);
  expect(html).toContain(`<link rel="canonical" href="${baseURL}/es/blog/harvest-day"`);
  // The plain Markdown version for AI assistants exists in each language too.
  expect(html).toContain(`type="text/markdown" href="${baseURL}/es/blog/harvest-day.md"`);
  const markdown = await (await page.request.get("/es/blog/harvest-day.md")).text();
  expect(markdown).toContain("# Día de cosecha");
  expect(markdown).toContain("Recogimos manzanas toda la mañana.");
  const sitemap = await (await page.request.get("/sitemap.xml")).text();
  expect(sitemap).toContain(`${baseURL}/en/blog/harvest-day</loc>`);
  expect(sitemap).toContain(`${baseURL}/es/blog/harvest-day</loc>`);

  // The site's own words are in the page's language too.
  await expect(page.getByRole("link", { name: "Saltar al contenido" })).toBeAttached();
  await page.goto("/es/events");
  await expect(page).toHaveTitle(/^Eventos · /);
  await expect(page.getByRole("heading", { level: 1, name: "Eventos" })).toBeVisible();
  await expect(page.getByText("No hay eventos próximos por ahora. Vuelve a consultar pronto.")).toBeVisible();
  const missing = await page.goto("/es/no-such-page");
  expect(missing?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "Página no encontrada" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ir a la página de inicio" })).toHaveAttribute("href", "/es");
  await page.goto("/en/no-such-page");
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();

  // Each language lists only what is written in it.
  await page.goto("/es/blog");
  await expect(page.getByRole("link", { name: /Día de cosecha/ })).toHaveAttribute("href", "/es/blog/harvest-day");
  await expect(page.getByRole("link", { name: /Harvest day/ })).toHaveCount(0);
  await page.goto("/en/blog");
  await expect(page.getByRole("link", { name: /Harvest day/ })).toHaveAttribute("href", "/en/blog/harvest-day");
  await expect(page.getByRole("link", { name: /Día de cosecha/ })).toHaveCount(0);
});

test("the lists in the backend can show one language at a time", async () => {
  await page.goto("/admin");
  await openAdmin(page, "Blog posts");
  const table = page.getByRole("table");
  await expect(table.getByRole("columnheader", { name: "Language" })).toBeVisible();
  const row = (title: string) => table.getByRole("row").filter({ has: page.getByRole("link", { name: title, exact: true }) });
  await expect(row("Harvest day")).toContainText("/en/blog/harvest-day");
  await expect(row("Día de cosecha")).toContainText("/es/blog/harvest-day");
  await page.getByRole("navigation", { name: "Show one language" }).getByRole("link", { name: "Español", exact: true }).click();
  await expect(row("Día de cosecha")).toBeVisible();
  await expect(row("Harvest day")).toHaveCount(0);
  // A new item starts in the language being looked at.
  await expect(visible(page.getByRole("combobox", { name: "Language", exact: true }))).toHaveValue("es");
});

test("the menu can be written once for each language", async () => {
  await page.goto("/admin");
  await openAdmin(page, "Menus");
  await page.getByRole("navigation", { name: "Language" }).getByRole("link", { name: "Español", exact: true }).click();
  await expect(page.getByText("Pages in Español use the English version until one is saved here.")).toBeVisible();
  const label = visible(page.getByRole("textbox", { name: /^Text/ }));
  await expect(label.first()).toHaveValue("Home");
  await label.first().fill("Inicio");
  await page.getByRole("button", { name: "Save menus" }).click();
  await expectNotice(page, "Saved. The change is live.");
  await expect(page.getByText("Pages in Español use the English version until one is saved here.")).toHaveCount(0);

  await page.goto("/es/blog/harvest-day");
  await expect(page.getByRole("banner").getByRole("link", { name: "Inicio", exact: true })).toHaveAttribute("href", "/es");
  await page.goto("/en/blog/harvest-day");
  await expect(page.getByRole("banner").getByRole("link", { name: "Home", exact: true })).toHaveAttribute("href", "/en");
  await expect(page.getByRole("banner").getByRole("link", { name: "Inicio", exact: true })).toHaveCount(0);
});

test("a page cannot take the address of a language", async () => {
  await page.goto("/admin");
  await createDraft(page, "Pages", "Spanish corner");
  await visible(page.getByLabel("Address", { exact: true })).fill("es/corner");
  await page.getByRole("button", { name: "Change address" }).click();
  await expectProblem(page, 'The address cannot start with "es", because that is the code of one of this site\'s languages.');
  await page.getByRole("button", { name: "Move to the trash" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Pages" })).toBeVisible();
});

test("taking a language away keeps what was written in it", async ({ baseURL }) => {
  await page.goto("/admin");
  await openAdmin(page, "Languages");
  await page.getByRole("button", { name: "Remove Language 2" }).click();
  await page.getByRole("button", { name: "Save languages" }).click();
  await expectNotice(page, "Saved. The change is live.");

  // One language again, and its code was never asked to stay in the addresses.
  await page.goto("/blog/harvest-day");
  await expect(page.getByRole("heading", { level: 1, name: "Harvest day" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Language" })).toHaveCount(0);
  expect(await redirectOf("/en/blog/harvest-day", baseURL)).toEqual({ status: 307, to: "/blog/harvest-day" });
  // Visitors no longer see the Spanish post. It is still in the backend, ready for when the language comes back.
  await page.goto("/blog");
  await expect(page.getByRole("link", { name: /Harvest day/ })).toHaveAttribute("href", "/blog/harvest-day");
  await expect(page.getByRole("link", { name: /Día de cosecha/ })).toHaveCount(0);
  expect((await page.request.get("/es/blog/harvest-day")).status()).toBe(404);
  await page.goto(`/admin/content/post/${spanish}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Día de cosecha");
});

test("what is written follows a language whose code changes", async ({ baseURL }) => {
  await page.goto("/admin");
  await openAdmin(page, "Languages");
  await visible(page.getByRole("textbox", { name: /^Code/ })).fill("en-us");
  await visible(page.getByLabel(/^Start every address with the language code/)).check();
  await page.getByRole("button", { name: "Save languages" }).click();
  await expectNotice(page, "Saved. The change is live.");
  await page.goto("/en-us/blog/harvest-day");
  await expect(page.getByRole("heading", { level: 1, name: "Harvest day" })).toBeVisible();
  expect(await redirectOf("/blog/harvest-day", baseURL)).toEqual({ status: 307, to: "/en-us/blog/harvest-day" });

  // Restoring the earlier settings brings the old code and addresses back.
  await page.goto("/admin/settings/languages");
  const earlier = page.getByRole("button", { name: /^Restore version \d+$/ }).first();
  const label = (await earlier.textContent())!;
  await earlier.click();
  await page.getByRole("button", { name: `Yes, ${label.toLowerCase()}` }).click();
  await expectNotice(page, /is in use again\./);
  await page.goto("/blog/harvest-day");
  await expect(page.getByRole("heading", { level: 1, name: "Harvest day" })).toBeVisible();
});
