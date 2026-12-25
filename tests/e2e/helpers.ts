import { type Locator, type Page, expect } from "@playwright/test";

export const OWNER = {
  name: "Olive Owner",
  email: "owner@example.org",
  password: "owner-password-123",
};

/**
 * Next.js keeps the last few pages in the document, hidden, so going back
 * is instant. Label and text lookups would also find those hidden copies,
 * so every such lookup goes through this.
 */
export const visible = (locator: Locator) => locator.filter({ visible: true });

export async function signIn(page: Page, person: { email: string; password: string }) {
  await page.goto("/sign-in");
  await visible(page.getByLabel("Email address")).fill(person.email);
  await visible(page.getByLabel("Password")).fill(person.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

/** Opens an admin list from the side menu. */
export async function openAdmin(page: Page, name: string) {
  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

export async function createDraft(page: Page, list: string, title: string) {
  await openAdmin(page, list);
  await visible(page.getByLabel(/^Title of the new/)).fill(title);
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(title);
}

export async function expectNotice(page: Page, text: string | RegExp) {
  await expect(page.getByRole("status").filter({ hasText: text })).toBeVisible();
}

/** A message saying something was refused or went wrong. */
export async function expectProblem(page: Page, text: string | RegExp) {
  await expect(page.getByRole("alert").filter({ hasText: text })).toBeVisible();
}
