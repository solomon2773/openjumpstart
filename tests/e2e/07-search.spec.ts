import { type Server, createServer } from "node:http";
import { type Page, expect, test } from "@playwright/test";
import { E2E_FAKE_INDEXNOW } from "../../playwright.config";
import { OWNER, createDraft, expectNotice, openAdmin, signIn, visible } from "./helpers";

/** What search engines and AI assistants are given. */
test.describe.configure({ mode: "serial" });

let page: Page;
let fakeIndexNow: Server;
const announced: { host: string; key: string; keyLocation: string; urlList: string[] }[] = [];

test.beforeAll(async ({ browser }) => {
  page = await (await browser.newContext()).newPage();
  await signIn(page, OWNER);
  fakeIndexNow = createServer((request, response) => {
    let raw = "";
    request.on("data", (part) => (raw += part));
    request.on("end", () => {
      announced.push(JSON.parse(raw));
      response.writeHead(200).end();
    });
  }).listen(Number(new URL(E2E_FAKE_INDEXNOW).port), "127.0.0.1");
});
test.afterAll(async () => {
  await page.context().close();
  fakeIndexNow.close();
});

const get = async (path: string) => {
  const response = await page.request.get(path, { maxRedirects: 0 });
  return { status: response.status(), type: response.headers()["content-type"] ?? "", text: await response.text() };
};

test("the sitemap lists what is published, and nothing else", async ({ baseURL }) => {
  const sitemap = await get("/sitemap.xml");
  expect(sitemap.type).toContain("application/xml");
  for (const path of ["/", "/workshops", "/blog/chat-made-post", "/donate/new-laptops", "/blog", "/donate"]) {
    expect(sitemap.text, path).toContain(`<loc>${baseURL}${path}</loc>`);
  }
  expect(sitemap.text).not.toContain("/admin");
  expect(sitemap.text).not.toContain("carlas-draft");
});

test("robots.txt welcomes search engines and names the AI crawlers", async ({ baseURL }) => {
  const robots = await get("/robots.txt");
  expect(robots.type).toContain("text/plain");
  expect(robots.text).toContain(`Sitemap: ${baseURL}/sitemap.xml`);
  expect(robots.text).toContain("Disallow: /admin");
  expect(robots.text).toContain("# AI training: allowed");
  expect(robots.text).toContain("User-agent: GPTBot");
});

test("every page has a plain Markdown version for AI assistants", async ({ baseURL }) => {
  const markdown = await get("/workshops.md");
  expect(markdown.status).toBe(200);
  expect(markdown.type).toContain("text/markdown");
  expect(markdown.text).toContain("# Workshops");
  expect(markdown.text).toContain("## Summer workshops");
  expect(markdown.text).toContain(`Source: ${baseURL}/workshops`);

  expect((await get("/index.md")).text).toContain("## A second headline");
  expect((await get("/blog/chat-made-post.md")).text).toContain("Hello from the built-in chat.");
  expect((await get("/no-such-page.md")).status).toBe(404);
  // The admin area stays closed, whatever the address ends in.
  expect((await page.context().browser()!.newContext().then((context) => context.request.get("/admin/users.md", { maxRedirects: 0 }))).status()).toBe(307);

  const html = (await get("/workshops")).text;
  expect(html).toContain(`type="text/markdown" href="${baseURL}/workshops.md"`);
});

test("llms.txt and the blog feed list the site's content", async ({ baseURL }) => {
  const llms = await get("/llms.txt");
  expect(llms.text).toMatch(/^# /);
  expect(llms.text).toContain(`(${baseURL}/workshops.md)`);
  expect(llms.text).toContain("## Blog posts");

  const feed = await get("/feed.xml");
  expect(feed.type).toContain("application/atom+xml");
  expect(feed.text).toContain("<title>Chat-made post</title>");
  expect(feed.text).toContain(`<link href="${baseURL}/blog/chat-made-post"/>`);
});

test("pages carry structured data about the organization and the article", async () => {
  await openAdmin(page, "Site details");
  await visible(page.getByLabel("Organization name")).fill("Test Org </script><script>alert(1)</script>");
  await page.getByRole("button", { name: "Save site details" }).click();
  await expectNotice(page, "Saved. The change is live.");

  await page.goto("/");
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  const data = blocks.map((block) => JSON.parse(block));
  const organization = data.find((entry) => entry["@type"] === "NGO");
  // A name with markup in it stays text: it neither breaks the page nor runs.
  expect(organization.name).toBe("Test Org </script><script>alert(1)</script>");
  expect(data.some((entry) => entry["@type"] === "WebSite")).toBe(true);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("A second headline");

  await page.goto("/blog/chat-made-post");
  const post = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((block) => JSON.parse(block));
  expect(post.find((entry) => entry["@type"] === "BlogPosting").headline).toBe("Chat-made post");
  expect(post.some((entry) => entry["@type"] === "BreadcrumbList")).toBe(true);

  await page.goto("/admin");
  await openAdmin(page, "Site details");
  await visible(page.getByLabel("Organization name")).fill("Test Org");
  await page.getByRole("button", { name: "Save site details" }).click();
  await expectNotice(page, "Saved. The change is live.");
});

test("AI training can be blocked while AI search stays allowed", async () => {
  await openAdmin(page, "Search engines and AI");
  await visible(page.getByLabel("AI training")).selectOption("block");
  await visible(page.getByLabel("Google Search Console code")).fill("google-code-123");
  await visible(page.getByLabel("Tell search engines at once when something is published")).check();
  await page.getByRole("button", { name: "Save search engines and ai" }).click();
  await expectNotice(page, "Saved. The change is live.");

  const robots = (await get("/robots.txt")).text;
  const training = robots.slice(robots.indexOf("# AI training: blocked"));
  expect(training).toMatch(/User-agent: GPTBot[\s\S]*?\nDisallow: \/\n/);
  expect(robots).toContain("# AI search and assistants: allowed");
  expect((await get("/")).text).toContain('name="google-site-verification" content="google-code-123"');
});

test("search engines are told at once when a page is published", async ({ baseURL }) => {
  await page.goto("/admin");
  await createDraft(page, "Pages", "Fresh news");
  await visible(page.getByLabel("Search description")).fill(
    "A fresh page published to check that search engines are told right away.",
  );
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expectNotice(page, "Published. This is version 1.");

  await expect.poll(() => announced.length).toBeGreaterThan(0);
  const message = announced.at(-1)!;
  expect(message.urlList).toEqual([`${baseURL}/fresh-news`]);
  expect(message.keyLocation).toBe(`${baseURL}/indexnow-key.txt`);
  expect((await get("/indexnow-key.txt")).text).toBe(message.key);
  expect(message.key).toMatch(/^[a-f0-9]{32}$/);
});

test("a site being built can ask not to be listed at all", async () => {
  await page.goto("/admin");
  await openAdmin(page, "Search engines and AI");
  await visible(page.getByLabel("Let search engines list this site")).uncheck();
  await page.getByRole("button", { name: "Save search engines and ai" }).click();
  await expectNotice(page, "Saved. The change is live.");

  expect((await get("/robots.txt")).text).toMatch(/User-agent: \*\nDisallow: \/\n/);
  expect((await get("/workshops")).text).toMatch(/<meta name="robots" content="noindex, ?nofollow"/);
  expect((await get("/sitemap.xml")).text).not.toContain("<url>");
  expect((await get("/workshops.md")).status).toBe(404);

  await visible(page.getByLabel("Let search engines list this site")).check();
  await page.getByRole("button", { name: "Save search engines and ai" }).click();
  // The message from the first save is still on screen, so wait for the result itself.
  await expect.poll(async () => (await get("/workshops")).text.includes('content="noindex')).toBe(false);
});
