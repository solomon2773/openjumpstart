import { type Page, expect, test } from "@playwright/test";
import sharp from "sharp";
import { OWNER, createDraft, expectNotice, expectProblem, openAdmin, signIn, visible } from "./helpers";

/** Pictures and the look of the site. */
test.describe.configure({ mode: "serial" });

let page: Page;
let pictureSrc = "";

test.beforeAll(async ({ browser }) => {
  page = await (await browser.newContext()).newPage();
  await signIn(page, OWNER);
});
test.afterAll(async () => {
  await page.context().close();
});

async function photo() {
  // A large photo with hidden details in it, like one straight from a phone.
  return sharp({ create: { width: 3000, height: 2000, channels: 3, background: "#3a7bd5" } })
    .withExif({ IFD0: { Copyright: "hidden-detail-in-the-photo" } })
    .jpeg()
    .toBuffer();
}

test("a photo is added to the library, made smaller and cleaned", async () => {
  await openAdmin(page, "Pictures");
  await page.getByLabel("Upload pictures").setInputFiles({
    name: "Summer Workshop.jpg",
    mimeType: "image/jpeg",
    buffer: await photo(),
  });
  await expectNotice(page, "Added 1 picture.");
  await expect(page.getByText("Summer Workshop", { exact: true })).toBeVisible();
  await expect(page.getByText(/2400 × 1600/)).toBeVisible();

  await visible(page.getByLabel("Description for people who cannot see it")).fill("Students at a summer workshop");
  await page.getByRole("button", { name: "Save description of Summer Workshop" }).click();
  await expectNotice(page, "Saved.");

  const listed = await (await page.request.get("/api/admin/media")).json();
  pictureSrc = listed.items[0].src;
  expect(pictureSrc).toMatch(/^\/media\/[a-f0-9]{16}\/original\.jpg$/);
  const stored = await (await page.request.get(pictureSrc)).body();
  expect(stored.includes("hidden-detail-in-the-photo")).toBe(false);
});

test("files that are not safe pictures are refused", async () => {
  await page.getByLabel("Upload pictures").setInputFiles([
    { name: "notes.png", mimeType: "image/png", buffer: Buffer.from("this is not a picture") },
    {
      name: "logo.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>'),
    },
  ]);
  await expectProblem(page, "2 of 2 could not be added.");
  await expect(page.getByText(/notes\.png: This file is not a picture/)).toBeVisible();
  await expect(page.getByText(/logo\.svg: This SVG contains a script/)).toBeVisible();
});

test("only signed-in people on the site itself can upload", async ({ browser, baseURL }) => {
  const stranger = await browser.newContext();
  const upload = { file: { name: "a.jpg", mimeType: "image/jpeg", buffer: await photo() } };
  const noSession = await stranger.request.post("/api/admin/media", { headers: { origin: baseURL! }, multipart: upload });
  expect(noSession.status()).toBe(401);
  const otherSite = await page.request.post("/api/admin/media", {
    headers: { origin: "https://evil.example" },
    multipart: upload,
  });
  expect(otherSite.status()).toBe(403);
  expect((await stranger.request.get("/api/admin/media")).status()).toBe(401);
  await stranger.close();
});

test("pictures are served in sizes for phones, and locked down", async () => {
  const small = await page.request.get(pictureSrc.replace("original.jpg", "w480.webp"));
  expect(small.status()).toBe(200);
  expect(small.headers()["content-type"]).toBe("image/webp");
  expect(small.headers()["cache-control"]).toContain("immutable");
  expect(small.headers()["content-security-policy"]).toContain("sandbox");
  expect((await sharp(await small.body()).metadata()).width).toBe(480);

  for (const bad of ["w481.webp", "original.png", "../../../etc/passwd", "w480.webp/x"]) {
    const response = await page.request.get(pictureSrc.replace("original.jpg", bad));
    expect(response.status(), bad).toBe(404);
  }
  expect((await page.request.get("/media/0000000000000000/original.jpg")).status()).toBe(404);
});

test("a picture is chosen from the library and shown on a page", async () => {
  await createDraft(page, "Pages", "Workshops");
  await visible(page.getByLabel("Add a section")).selectOption({ label: "Hero" });
  await page.getByRole("button", { name: "Add section" }).click();
  await visible(page.getByLabel(/^Heading/)).fill("Summer workshops");
  const field = visible(page.getByRole("group", { name: "Picture", exact: true }));
  await field.getByRole("button", { name: "Choose from the library" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Summer Workshop/ }).click();
  await expect(field.getByLabel("Picture address")).toHaveValue(pictureSrc);
  await expect(field.getByLabel("Description for people who cannot see it")).toHaveValue(
    "Students at a summer workshop",
  );
  await visible(page.getByLabel("Search description")).fill(
    "Hands-on summer workshops for students, run by volunteers in our community.",
  );
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expectNotice(page, "Published. This is version 1.");

  await page.goto("/workshops");
  const picture = page.getByRole("img", { name: "Students at a summer workshop" });
  await expect(picture).toBeVisible();
  expect(await picture.getAttribute("srcset")).toContain("w960.webp 960w");
});

test("a picture in use cannot be removed", async () => {
  await page.goto("/admin");
  await openAdmin(page, "Pictures");
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await page.getByRole("button", { name: "Yes, remove" }).click();
  await expectProblem(page, /still used by "Workshops"/);
});

test("the look of the whole site changes from the Design page", async () => {
  await openAdmin(page, "Design");
  await page.getByRole("button", { name: /Forest/ }).click();
  await expect(visible(page.getByLabel("Accent color", { exact: true }))).toHaveValue("#1f6b45");
  await page.getByRole("button", { name: "Save design" }).click();
  await expectNotice(page, "Saved. The change is live.");

  await page.goto("/workshops");
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveCSS("font-family", /Lora/);
  const accent = await page.locator(".site-theme").first().evaluate((element) =>
    getComputedStyle(element).getPropertyValue("--color-accent").trim(),
  );
  expect(accent).toBe("#1f6b45");
});

test("a color that is not a color is refused, and hard-to-read choices are flagged", async () => {
  await page.goto("/admin");
  await openAdmin(page, "Design");
  await visible(page.getByLabel("Accent color", { exact: true })).fill("#ffee88");
  await expect(page.getByText("Text on the accent color will be hard to read.")).toBeHidden();
  await expect(page.getByText("The accent color is faint on a white page.")).toBeVisible();
  await visible(page.getByLabel("Accent color", { exact: true })).fill("red; background:url(x)");
  await page.getByRole("button", { name: "Save design" }).click();
  await expectProblem(page, /Accent color must be a color such as/);
});

test("the earlier look can be restored", async () => {
  await page.reload();
  await page.getByRole("button", { name: /Ocean/ }).click();
  await page.getByRole("button", { name: "Save design" }).click();
  await expectNotice(page, "Saved. The change is live.");
  await page.getByRole("button", { name: "Restore version 1" }).click();
  await page.getByRole("button", { name: /Yes, restore version 1/ }).click();
  await expectNotice(page, "Version 1 is in use again.");
  await page.goto("/workshops");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("font-family", /Lora/);
});
