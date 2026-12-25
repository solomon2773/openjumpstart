import { type Browser, type Locator, type Page, expect, test } from "@playwright/test";
import { E2E_SETUP_TOKEN } from "../../playwright.config";

const OWNER = { name: "Olive Owner", email: "owner@example.org", password: "owner-password-123" };
const EDITOR = { name: "Eddie Editor", email: "editor@example.org", password: "editor-password-123" };

test.describe.configure({ mode: "serial" });

/**
 * Next.js keeps the last few pages in the document, hidden, so going back
 * is instant. Label and text lookups would also find those hidden copies,
 * so every such lookup goes through this.
 */
const visible = (locator: Locator) => locator.filter({ visible: true });

let ownerPage: Page;
let editorPage: Page;
let inviteLink: string;

async function newPage(browser: Browser) {
  const context = await browser.newContext();
  return context.newPage();
}

test.beforeAll(async ({ browser }) => {
  ownerPage = await newPage(browser);
  editorPage = await newPage(browser);
});

test.afterAll(async () => {
  await ownerPage.context().close();
  await editorPage.context().close();
});

test("the home page loads", async () => {
  await ownerPage.goto("/");
  await expect(ownerPage.getByRole("heading", { level: 1 })).toContainText("being set up");
});

test("the admin area sends visitors to sign in", async () => {
  const response = await ownerPage.request.get("/admin", { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  await ownerPage.goto("/admin");
  await expect(ownerPage).toHaveURL(/\/sign-in$/);
});

test("nobody can create an account without an invitation", async ({ baseURL }) => {
  const response = await ownerPage.request.post("/api/auth/sign-up/email", {
    headers: { origin: baseURL! },
    data: { name: "Stranger", email: "stranger@example.org", password: "stranger-password-123" },
  });
  expect(response.status()).toBe(403);
  expect((await response.json()).code).toBe("invitation_required");
});

test("setup refuses a wrong setup code", async () => {
  await ownerPage.goto("/setup");
  await visible(ownerPage.getByLabel("Setup code")).fill("wrong-code");
  await visible(ownerPage.getByLabel("Your name")).fill(OWNER.name);
  await visible(ownerPage.getByLabel("Email address")).fill(OWNER.email);
  await visible(ownerPage.getByLabel("Password")).fill(OWNER.password);
  await ownerPage.getByRole("button", { name: "Create the super admin" }).click();
  await expect(ownerPage.getByRole("alert").filter({ hasText: "setup code is not correct" })).toBeVisible();
  // What was typed is kept, except the code and the password.
  await expect(visible(ownerPage.getByLabel("Your name"))).toHaveValue(OWNER.name);
  await expect(visible(ownerPage.getByLabel("Email address"))).toHaveValue(OWNER.email);
  await expect(visible(ownerPage.getByLabel("Password"))).toHaveValue("");
});

test("setup creates the first super admin", async () => {
  await visible(ownerPage.getByLabel("Setup code")).fill(E2E_SETUP_TOKEN);
  await visible(ownerPage.getByLabel("Password")).fill(OWNER.password);
  await ownerPage.getByRole("button", { name: "Create the super admin" }).click();
  await expect(ownerPage).toHaveURL(/\/admin$/);
  await expect(ownerPage.getByRole("heading", { level: 1 })).toContainText(OWNER.name);
  await expect(visible(ownerPage.getByText("Your level: Super admin"))).toBeVisible();
});

test("setup is closed once the site has an account", async () => {
  await editorPage.goto("/setup");
  await expect(visible(editorPage.getByText("already set up"))).toBeVisible();
  await expect(visible(editorPage.getByLabel("Setup code"))).toHaveCount(0);
});

test("the super admin invites an editor", async () => {
  await ownerPage.getByRole("link", { name: "People" }).click();
  await expect(ownerPage.getByRole("heading", { name: "People", level: 1 })).toBeVisible();
  await visible(ownerPage.getByLabel("Email address")).fill(EDITOR.email);
  await visible(ownerPage.getByLabel("Level", { exact: true })).selectOption("editor");
  await ownerPage.getByRole("button", { name: "Create invitation" }).click();
  await expect(ownerPage.getByRole("status").filter({ hasText: `Invitation created for ${EDITOR.email}` })).toBeVisible();
  inviteLink = await visible(ownerPage.getByLabel("Invitation link")).inputValue();
  expect(inviteLink).toMatch(/\/invite\/[A-Za-z0-9_-]{40,}$/);
  await expect(ownerPage.getByRole("rowheader", { name: EDITOR.email })).toBeVisible();
});

test("knowing an invited address is not enough to sign up", async ({ baseURL }) => {
  const response = await editorPage.request.post("/api/auth/sign-up/email", {
    headers: { origin: baseURL! },
    data: { name: "Impostor", email: EDITOR.email, password: "impostor-password-123" },
  });
  expect(response.status()).toBe(403);
});

test("the invited person creates their account from the link", async () => {
  await editorPage.goto(inviteLink);
  await expect(visible(editorPage.getByText("as Editor"))).toBeVisible();
  await expect(visible(editorPage.getByLabel("Email address"))).toHaveValue(EDITOR.email);
  await visible(editorPage.getByLabel("Your name")).fill(EDITOR.name);
  await visible(editorPage.getByLabel("Choose a password")).fill(EDITOR.password);
  await editorPage.getByRole("button", { name: "Create my account" }).click();
  await expect(editorPage).toHaveURL(/\/admin$/);
  await expect(visible(editorPage.getByText("Your level: Editor"))).toBeVisible();
});

test("an invitation link works only once", async ({ browser }) => {
  const page = await newPage(browser);
  await page.goto(inviteLink);
  await expect(page.getByRole("alert").filter({ hasText: "no longer valid" })).toBeVisible();
  await page.context().close();
});

test("an editor cannot reach people management", async () => {
  await expect(editorPage.getByRole("link", { name: "People" })).toHaveCount(0);
  await editorPage.goto("/admin/users");
  await expect(editorPage.getByRole("heading", { name: "Not available" })).toBeVisible();
  await expect(visible(editorPage.getByText(OWNER.email))).toHaveCount(0);
  await editorPage.goto("/admin/activity");
  await expect(editorPage.getByRole("heading", { name: "Not available" })).toBeVisible();
});

test("an editor can see but not change the permission settings", async () => {
  await editorPage.goto("/admin/permissions");
  await expect(visible(editorPage.getByText("Only a super admin can change these settings."))).toBeVisible();
  await expect(editorPage.getByRole("button", { name: /^Save/ })).toHaveCount(0);
});

test("the super admin changes the editor's level", async () => {
  await ownerPage.reload();
  await visible(ownerPage.getByLabel(`Level for ${EDITOR.email}`)).selectOption("publisher");
  await ownerPage.getByRole("button", { name: `Save level for ${EDITOR.email}` }).click();
  await expect(ownerPage.getByRole("status").filter({ hasText: `${EDITOR.email} is now Publisher.` })).toBeVisible();

  await editorPage.goto("/admin");
  await expect(visible(editorPage.getByText("Your level: Publisher"))).toBeVisible();
});

test("the super admin changes what a level may do", async () => {
  await ownerPage.getByRole("link", { name: "Permission levels" }).click();
  const label = "Lowest level that may: Publish changes to the live site";
  await expect(visible(ownerPage.getByLabel(label))).toHaveValue("publisher");
  await visible(ownerPage.getByLabel(label)).selectOption("editor");
  await ownerPage.getByRole("button", { name: "Save: Publish changes to the live site" }).click();
  await expect(ownerPage.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await ownerPage.reload();
  await expect(visible(ownerPage.getByLabel(label))).toHaveValue("editor");
  // Sensitive actions cannot be opened up at all.
  await expect(visible(ownerPage.getByLabel("Lowest level that may: Change what each level may do"))).toHaveCount(0);
});

test("the activity log records what happened", async () => {
  await ownerPage.getByRole("link", { name: "Activity" }).click();
  await expect(visible(ownerPage.getByText(`Invited ${EDITOR.email} as Editor.`))).toBeVisible();
  await expect(visible(ownerPage.getByText(`Changed ${EDITOR.email} from Editor to Publisher.`))).toBeVisible();
  await expect(visible(ownerPage.getByText(`${EDITOR.email} accepted an invitation and joined.`))).toBeVisible();
});

test("removing a person ends their access at once", async () => {
  await ownerPage.getByRole("link", { name: "People" }).click();
  await ownerPage.getByRole("button", { name: `Remove ${EDITOR.email}` }).click();
  await ownerPage.getByRole("button", { name: "Yes, remove" }).click();
  await expect(ownerPage.getByRole("rowheader", { name: new RegExp(EDITOR.email) })).toHaveCount(0);

  await editorPage.goto("/admin");
  await expect(editorPage).toHaveURL(/\/sign-in$/);
});

test("signing out and back in with a password", async () => {
  await ownerPage.getByRole("button", { name: "Sign out" }).click();
  await expect(ownerPage).toHaveURL(/\/sign-in$/);

  await visible(ownerPage.getByLabel("Email address")).fill(OWNER.email);
  await visible(ownerPage.getByLabel("Password")).fill("not-the-password");
  await ownerPage.getByRole("button", { name: "Sign in" }).click();
  await expect(ownerPage.getByRole("alert").filter({ hasText: "not correct" })).toBeVisible();
  await expect(visible(ownerPage.getByLabel("Email address"))).toHaveValue(OWNER.email);

  await visible(ownerPage.getByLabel("Password")).fill(OWNER.password);
  await ownerPage.getByRole("button", { name: "Sign in" }).click();
  await expect(ownerPage).toHaveURL(/\/admin$/);
});

test("a removed person can no longer sign in", async () => {
  await editorPage.goto("/sign-in");
  await visible(editorPage.getByLabel("Email address")).fill(EDITOR.email);
  await visible(editorPage.getByLabel("Password")).fill(EDITOR.password);
  await editorPage.getByRole("button", { name: "Sign in" }).click();
  await expect(editorPage.getByRole("alert").filter({ hasText: "not correct" })).toBeVisible();
});
