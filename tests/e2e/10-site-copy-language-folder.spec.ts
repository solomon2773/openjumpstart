import { type Server, createServer } from "node:http";
import { type Page, expect, test } from "@playwright/test";
import pg from "pg";
import sharp from "sharp";
import { E2E_FAKE_SITE_2 } from "../../playwright.config";
import { OWNER, expectNotice, openAdmin, signIn, visible } from "./helpers";

/**
 * Copying a site built the way app builders often build them: every
 * address is sent on to a language folder ("/" leads to "/en"), nothing is
 * marked as a header or a menu, most pages share one title, and the blog
 * keeps its posts under lists. The new site keeps the language folder.
 */
test.describe.configure({ mode: "serial" });

let page: Page;
let oldSite: Server;
const requested: string[] = [];
let proof = "";
const HOST = new URL(E2E_FAKE_SITE_2).host;

/** The way such sites hide email addresses from robots. */
const hide = (email: string) => {
  const key = 0x4e;
  return [key, ...[...email].map((letter) => letter.charCodeAt(0) ^ key)].map((code) => code.toString(16).padStart(2, "0")).join("");
};

const layout = (main: string, title = "Home", description = "HarborKitchen Home") => `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><title>${title}</title><meta name="description" content="${description}"></head><body>
<div class="p-4"><div class="container flex justify-between">
  <a class="flex items-center" href="/"><img src="/uploads/harbor_word_logo.png" alt="logo"><div class="ml-2"><h2>Harbor Kitchen</h2></div></a>
  <div class="hidden"><ul class="space-x-3">
    <li class="flex"><a href="/">Home</a></li><li class="flex"><a href="/blog">Blog</a></li>
    <li class="flex"><a href="/about-harbor">About</a></li><li class="flex"><a href="/giving">Giving</a></li>
    <li class="flex"><a href="/login">Login</a></li>
  </ul></div>
  <button class="p-4"></button>
</div></div>
<main>${main}</main>
<div class="fixed"><p><a href="${E2E_FAKE_SITE_2}/"><strong>Get started</strong> <span>now</span></a></p></div>
<footer><a href="/"><img src="/uploads/harbor_word_logo.png" alt="logo"><h2>Harbor Kitchen</h2></a>
<ul><li><a href="/">Home</a></li><li><a href="/blog">Blog</a></li></ul>
<a href="/Kitchen-Rules">Kitchen rules</a>
<a href="https://www.youtube.com/#"></a><a href="https://twitter.com/#"></a></footer>
</body></html>`;

const PAGES: Record<string, string> = {
  // The home page is built the way such sites build it: boxes inside boxes, with nothing saying what they are.
  "/en": layout(
    `<section class="dark"><div class="container flex lg:flex-row"><div class="flex flex-col p-6"><div><h1 class="text-5xl">Harbor Kitchen </h1></div>
       <div><p class="mb-8">We cook a hot lunch for anyone who needs one, six days a week, in the old ferry terminal.</p></div>
       <div class="flex"><a class="px-8 border" href="${E2E_FAKE_SITE_2}/en/calendar">Events</a><a class="px-8 bg-violet" href="${E2E_FAKE_SITE_2}/en/giving">Giving</a></div></div>
       <div class="flex p-6"><img alt="none provided" width="600" height="600" src="/uploads/ferry_terminal.png"></div></div></section>
     <section class="dark"><div class="container text-center"><h2>What we cook</h2><p>Everything is made fresh each morning.</p></div>
       <div class="container grid lg:grid-cols-2">
         <div class="flex flex-col p-4"><svg viewBox="0 0 20 20"><path d="M9 4"></path></svg><h3>Fish stew</h3><div><p>The stew that started it all.</p></div><div><a class="btn" href="${E2E_FAKE_SITE_2}/en/blog/recipes/Fish-Stew">Learn more</a></div></div>
         <div class="flex flex-col p-4"><svg viewBox="0 0 20 20"><path d="M9 4"></path></svg><h3>Harbor bread</h3><div><p>Forty loaves before eight o'clock.</p></div><div><a class="btn" href="${E2E_FAKE_SITE_2}/en/about-harbor">Learn more</a></div></div>
       </div></section>
     <section><div class="container flex"><div class="flex flex-col"><h1>Join our crew.</h1><p>Volunteers peel, stir and serve. No experience is needed, only an apron.</p></div>
       <div class="flex"><div class="flex"><input type="email" placeholder="Enter your email" value=""><button type="button">Join</button></div></div></div></section>
     <section><div class="container text-center"><h1>Testimonials</h1><p> </p></div>
       <div class="container grid lg:grid-cols-2">
         <div class="flex flex-col"><div><img alt="none provided" width="200" height="200" src="/uploads/ferry_terminal.png"></div><div class="relative"><p class="italic">The lunch here got me through a hard winter, and the cooks know my name.</p></div><span class="w-12"></span><p>Mirela D., neighbour</p></div>
         <div class="flex flex-col"><div class="relative"><p class="italic">I came to peel potatoes once and have stayed for three years.</p></div><span class="w-12"></span><p>Otto, volunteer</p></div>
       </div></section>`,
  ),
  "/en/about-harbor": layout(
    `<h1>About us</h1><p>Harbor Kitchen began in 2015 with one stove and four volunteers.
     Write to <a href="/cdn-cgi/l/email-protection#${hide("cook@harborkitchen.example")}">[email&#160;protected]</a> to lend a hand.</p>`,
    "About the kitchen",
    "How Harbor Kitchen began and who runs it.",
  ),
  "/en/giving": layout(`<h1>Give a meal</h1><p>Five dollars buys a hot lunch for one neighbour. Fifty feeds a whole table for a day.</p>`),
  "/en/Kitchen-Rules": layout(`<p>Wash your hands, tie back long hair, and label everything that goes into the cold room with the date.</p>`),
  "/en/blog": layout("Loading..."),
  "/en/calendar": layout(`<h1>June 2026</h1><button>Previous month</button><button>Today</button>`),
  "/en/blog/recipes": layout(`<h2>recipes</h2><a href="/blog/recipes/Fish-Stew"><h3>Fish stew</h3><p>The stew that started it all.</p></a>`),
  "/en/blog/recipes/Fish-Stew": layout(
    `<article><h1>Fish stew</h1><p>Our first recipe feeds forty people from one pot: white fish, potatoes, leeks and a great deal of patience.</p></article>
     <a href="/blog/recipes">#recipes</a> <a href="/blog">#all</a>`,
    "Fish stew for forty",
    "The stew that started it all.",
  ),
  // Addresses that do not exist still answer with an empty page, as on many such sites.
  "/en/sitemap.xml": layout(""),
  "/en/login": layout("<h1>Login</h1>"),
};

test.beforeAll(async ({ browser }) => {
  page = await (await browser.newContext()).newPage();
  await signIn(page, OWNER);
  const picture = await sharp({ create: { width: 320, height: 120, channels: 3, background: "#1f4e79" } }).png().toBuffer();
  oldSite = createServer((request, response) => {
    const path = new URL(request.url ?? "/", E2E_FAKE_SITE_2).pathname;
    requested.push(path);
    if (path === "/uploads/harbor_word_logo.png" || path === "/uploads/ferry_terminal.png") {
      response.writeHead(200, { "content-type": "image/png" }).end(picture);
    } else if (path !== "/en" && !path.startsWith("/en/")) {
      // Everything is sent on to the language folder.
      response.writeHead(307, { location: `/en${path === "/" ? "" : path}` }).end();
    } else if (path === "/en/openjumpstart-verify.txt" && proof) {
      response.writeHead(200, { "content-type": "text/plain" }).end(proof);
    } else if (PAGES[path]) {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(PAGES[path]);
    } else {
      response.writeHead(404, { "content-type": "text/html" }).end("<h1>Not found</h1>");
    }
  }).listen(Number(new URL(E2E_FAKE_SITE_2).port), "127.0.0.1");
});
test.afterAll(async () => {
  await page.context().close();
  oldSite.close();
});

test("the new site starts without a home page", async () => {
  await openAdmin(page, "Pages");
  const home = page.getByRole("row").filter({ has: page.getByRole("cell", { name: "/", exact: true }) });
  await home.getByRole("link").first().click();
  await page.getByRole("button", { name: "Take off the live site" }).click();
  await expectNotice(page, "Taken off the live site.");
  await page.getByRole("button", { name: "Move to the trash" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Pages" })).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "This website is being set up." })).toBeVisible();
});

test("an earlier copy, from before addresses carried a language, left its redirects behind", async () => {
  // That copy dropped the language folder, so it sent "/en/…" on to the address without it.
  const database = new pg.Client({ connectionString: process.env.E2E_DATABASE_URL });
  await database.connect();
  try {
    await database.query(
      "insert into redirects (from_path, to_path) values ($1, $2), ($3, $4), ($5, $6)",
      ["/en/blog/recipes", "/blog/recipes", "/en/old-menu", "/old-menu", "/en/giving", "/giving"],
    );
  } finally {
    await database.end();
  }
});

test("the page that the address leads to is copied as the home page", async () => {
  await page.goto("/admin");
  await openAdmin(page, "Copy a site");
  await visible(page.getByLabel("Address of the website")).fill(E2E_FAKE_SITE_2);
  await visible(page.getByLabel(/This website is mine/)).check();
  await page.getByRole("button", { name: "Copy this site" }).click();
  await expect(page.getByRole("heading", { level: 1, name: `Copy of ${HOST}` })).toBeVisible();
  await expectNotice(page, /Copied 5 pages as drafts\./);

  // The pages keep the language folder of the old site in their addresses.
  await expect(page.getByText("Language: the old site's addresses start with /en.")).toBeVisible();
  for (const address of ["/en", "/en/about-harbor", "/en/giving", "/en/kitchen-rules", "/en/blog/fish-stew"]) {
    await expect(page.getByRole("link", { name: `Preview ${address}`, exact: true })).toBeVisible();
  }
  // Pages that only repeat the site's shared title "Home" get their own.
  const table = page.getByRole("table");
  for (const title of ["Harbor Kitchen", "About the kitchen", "Give a meal", "Kitchen Rules", "Fish stew for forty"]) {
    await expect(table.getByRole("rowheader", { name: title })).toBeVisible();
  }
  await expect(table.getByRole("rowheader", { name: "Home", exact: true })).toHaveCount(0);
  await expect(table.getByRole("rowheader", { name: "Fish stew for forty" })).toContainText("Blog post");

  const skipped = page.getByRole("listitem");
  await expect(skipped.filter({ hasText: "/en/blog/recipes" }).filter({ hasText: 'It is a list of posts. The blog category "Recipes" takes its place.' })).toBeVisible();
  await expect(skipped.filter({ hasText: "The new site builds its own page at /blog." })).toBeVisible();
  await expect(skipped.filter({ hasText: "/en/calendar" })).toContainText("Almost no text was found.");
  await expect(skipped.filter({ hasText: "/en/calendar" })).toContainText("Links to it now lead to the new site's Events page.");

  await expect(page.getByText("Name: Harbor Kitchen")).toBeVisible();
  await expect(page.getByText("Menu: Home, Blog, About, Giving")).toBeVisible();
  await expect(page.getByText("Blog categories: Recipes")).toBeVisible();
  await expect(page.getByText("Testimonials: 2 people quoted on the old site, saved under Testimonials.")).toBeVisible();
});

test("each page was read once, and the sign-in page was left alone", async () => {
  for (const path of ["/en", "/en/about-harbor", "/en/giving", "/en/blog/recipes/Fish-Stew"]) {
    expect(requested.filter((entry) => entry === path), path).toHaveLength(1);
  }
  expect(requested).not.toContain("/login");
  expect(requested).not.toContain("/en/login");
});

test("the menu is not copied into the page text", async () => {
  const id = (await page.getByRole("link", { name: "Preview /en/kitchen-rules", exact: true }).getAttribute("href"))!.split("/").at(-1)!;
  await page.goto(`/preview/${id}`);
  await expect(page.getByRole("heading", { level: 1, name: "Kitchen Rules" })).toBeVisible();
  const main = page.getByRole("main");
  await expect(main.getByText("Wash your hands")).toBeVisible();
  await expect(main.getByText("Login")).toHaveCount(0);
  await expect(main.getByText("Giving")).toHaveCount(0);
  // The category does not show on the blog while its only post is a draft.
  await page.goto("/blog");
  await expect(page.getByRole("link", { name: "Recipes", exact: true })).toHaveCount(0);
});

test("after publishing, the front page of the site is the copied home page", async ({ baseURL }) => {
  await page.goto("/admin");
  await openAdmin(page, "Copy a site");
  await page.getByRole("link", { name: HOST }).click();
  const line = await page.getByText(/^openjumpstart-verify=[a-f0-9]{32}$/).textContent();
  proof = line!.split("=")[1];
  await page.getByRole("button", { name: "Check now" }).click();
  await expect(page.getByText("Confirmed", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Publish everything that was copied" }).click();
  await expectNotice(page, "Published 5 pages and 2 testimonials. They are live now.");

  // The main address leads on to the language, as it did on the old site.
  await page.goto("/");
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.getByRole("heading", { level: 1, name: "Harbor Kitchen" })).toBeVisible();
  await expect(page.getByText("We cook a hot lunch for anyone who needs one")).toBeVisible();
  // The shared description "HarborKitchen Home" is not shown as if it were a tagline.
  await expect(page.getByText("HarborKitchen Home")).toHaveCount(0);

  const header = page.getByRole("banner");
  await expect(header.getByAltText("Harbor Kitchen logo")).toHaveAttribute("src", /\/media\/[a-f0-9]{16}\//);
  await expect(header.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("href", "/en");
  await expect(header.getByRole("link", { name: "Blog", exact: true })).toHaveAttribute("href", "/en/blog");
  await expect(header.getByRole("link", { name: "About", exact: true })).toHaveAttribute("href", "/en/about-harbor");
  await expect(header.getByRole("link", { name: "Giving", exact: true })).toHaveAttribute("href", "/en/giving");
  // One language, so there is nothing to switch between.
  await expect(page.getByRole("navigation", { name: "Language" })).toHaveCount(0);
  await expect(header.getByRole("link", { name: "Login" })).toHaveCount(0);

  // The page keeps how the old one was arranged. Its opening block has the picture beside the words, and the two buttons.
  const main = page.getByRole("main");
  const opening = main.locator("section").first();
  await expect(opening.getByRole("img")).toHaveAttribute("src", /\/media\/[a-f0-9]{16}\//);
  await expect(opening.getByRole("link", { name: "Giving", exact: true })).toHaveAttribute("href", "/en/giving");
  // The old calendar was drawn by scripts and could not be copied, so its button leads to the new list of events.
  await expect(opening.getByRole("link", { name: "Events", exact: true })).toHaveAttribute("href", "/en/events");
  // The row of cards, each with its own button, which follows the page to its new address.
  const cards = main.locator("section").filter({ has: page.getByRole("heading", { level: 2, name: "What we cook" }) });
  await expect(cards.getByText("Everything is made fresh each morning.")).toBeVisible();
  await expect(cards.getByRole("heading", { level: 3 })).toHaveText(["Fish stew", "Harbor bread"]);
  await expect(cards.getByRole("link", { name: "Learn more" }).first()).toHaveAttribute("href", "/en/blog/fish-stew");
  await expect(cards.getByRole("link", { name: "Learn more" }).nth(1)).toHaveAttribute("href", "/en/about-harbor");
  // The sign-up box works on the new site.
  const join = main.locator("section").filter({ has: page.getByRole("heading", { level: 2, name: "Join our crew." }) });
  await expect(join.getByText("Volunteers peel, stir and serve.")).toBeVisible();
  await expect(join.getByLabel("Your email address")).toBeVisible();
  // The people quoted on the old site are testimonials now.
  const quotes = main.locator("section").filter({ has: page.getByRole("heading", { level: 2, name: "Testimonials" }) });
  await expect(quotes.getByText("The lunch here got me through a hard winter, and the cooks know my name.")).toBeVisible();
  await expect(quotes.getByText("Mirela D.")).toBeVisible();
  await expect(quotes.getByText("neighbour")).toBeVisible();
  await expect(quotes.locator("figure")).toHaveCount(2);
  await page.goto("/admin/content/testimonial");
  await expect(page.getByRole("link", { name: "Otto", exact: true })).toBeVisible();
  await page.goto("/");
  await expect(main.locator("section")).toHaveCount(4);
  await page.goto("/about-harbor");
  await expect(page.getByRole("link", { name: "cook@harborkitchen.example" })).toHaveAttribute("href", "mailto:cook@harborkitchen.example");

  // The post kept its category, which now shows on the blog.
  await page.goto("/blog/category/recipes");
  await expect(page.getByRole("heading", { level: 1, name: "Recipes" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Fish stew for forty/ })).toBeVisible();

  // Pages that kept their address answer at it, exactly as on the old site.
  for (const kept of ["/en", "/en/about-harbor", "/en/giving", "/en/blog"]) {
    expect((await page.request.get(kept, { maxRedirects: 0 })).status(), kept).toBe(200);
  }
  // Every other address of the old site still leads somewhere.
  const moves: [string, string][] = [
    ["/", "/en"],
    ["/about-harbor", "/en/about-harbor"],
    ["/en/Kitchen-Rules", "/en/kitchen-rules"],
    ["/kitchen-rules", "/en/kitchen-rules"],
    ["/blog", "/en/blog"],
    ["/en/blog/recipes", "/en/blog/category/recipes"],
    ["/blog/recipes", "/en/blog/category/recipes"],
    ["/en/blog/recipes/Fish-Stew", "/en/blog/fish-stew"],
    ["/blog/recipes/Fish-Stew", "/en/blog/fish-stew"],
    ["/en/calendar", "/en/events"],
  ];
  for (const [from, to] of moves) {
    const answer = await page.request.get(from, { maxRedirects: 0 });
    expect([301, 307, 308], from).toContain(answer.status());
    expect(new URL(answer.headers().location, baseURL).pathname, from).toBe(to);
  }
  // A redirect left by the earlier copy never sends an address to itself. Where nothing
  // lives there any more, the answer is "not found" rather than a loop.
  const old = await page.request.get("/en/old-menu", { maxRedirects: 0 });
  expect(old.status()).toBe(404);
  // Search engines are given the addresses with the language.
  const sitemap = await (await page.request.get("/sitemap.xml")).text();
  expect(sitemap).toContain(`${baseURL}/en/about-harbor</loc>`);
  expect(sitemap).not.toContain(`${baseURL}/about-harbor</loc>`);
});

test("the language code can be taken out of the addresses again", async ({ baseURL }) => {
  await page.goto("/admin");
  await openAdmin(page, "Languages");
  await expect(visible(page.getByRole("textbox", { name: /^Code/ }))).toHaveValue("en");
  const inAddress = visible(page.getByLabel(/^Start every address with the language code/));
  await expect(inAddress).toBeChecked();
  await inAddress.uncheck();
  await page.getByRole("button", { name: "Save languages" }).click();
  await expectNotice(page, /Saved/);

  await page.goto("/about-harbor");
  await expect(page.getByRole("heading", { level: 1, name: "About the kitchen" })).toBeVisible();
  await expect(page.getByRole("banner").getByRole("link", { name: "Giving", exact: true })).toHaveAttribute("href", "/giving");
  // The addresses with the language still lead to the pages.
  for (const [from, to] of [
    ["/en", "/"],
    ["/en/about-harbor", "/about-harbor"],
    ["/en/blog/recipes/Fish-Stew", "/en/blog/fish-stew"],
    ["/en/blog/fish-stew", "/blog/fish-stew"],
  ]) {
    const answer = await page.request.get(from, { maxRedirects: 0 });
    expect([301, 307, 308], from).toContain(answer.status());
    expect(new URL(answer.headers().location, baseURL).pathname, from).toBe(to);
  }
});
