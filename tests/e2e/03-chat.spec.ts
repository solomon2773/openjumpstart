import { createHash, randomBytes } from "node:crypto";
import { type Browser, type Page, expect, request, test } from "@playwright/test";
import { OWNER, openAdmin, signIn, visible } from "./helpers";

/**
 * The chat connection, tested the way an AI assistant uses it: discover
 * where to sign in, introduce itself, send the person to the site's own
 * sign-in and consent pages, receive a token, then call tools.
 */
test.describe.configure({ mode: "serial" });

const CONTRIBUTOR = {
  name: "Carla Contributor",
  email: "carla@example.org",
  password: "carla-password-123",
};
const CALLBACK = "http://127.0.0.1:59999/callback";

let ownerPage: Page;
let ownerToken: string;
let contributorToken: string;
let pageId: string;

test.beforeAll(async ({ browser }) => {
  ownerPage = await (await browser.newContext()).newPage();
});
test.afterAll(async () => {
  await ownerPage.context().close();
});

/** Calls one MCP method the way a simple assistant would. */
async function mcp(page: Page, token: string | null, method: string, params: unknown = {}) {
  const response = await page.request.post("/api/mcp", {
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    data: { jsonrpc: "2.0", id: 1, method, params },
  });
  const text = await response.text();
  // The answer comes either as plain JSON or as one event in a stream.
  const json = text.trimStart().startsWith("{")
    ? text
    : (text.split("\n").find((line) => line.startsWith("data:")) ?? "data:null").slice(5);
  return { status: response.status(), headers: response.headers(), body: JSON.parse(json) };
}

async function callTool(page: Page, token: string, name: string, args: unknown = {}) {
  const { body } = await mcp(page, token, "tools/call", { name, arguments: args });
  const result = body.result as { isError?: boolean; content: { text: string }[] };
  const text = result.content[0].text;
  return { isError: result.isError === true, text, json: () => JSON.parse(text) };
}

/** The whole sign-in an assistant goes through, ending with a token. */
async function connectAssistant(
  browser: Browser,
  baseURL: string,
  person: { email: string; password: string },
  answer: "Allow" | "Do not allow" = "Allow",
) {
  const context = await browser.newContext();
  const page = await context.newPage();

  const registered = await page.request.post("/api/auth/oauth2/register", {
    data: {
      client_name: "Test Assistant",
      redirect_uris: [CALLBACK],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    },
  });
  expect(registered.status()).toBeLessThan(300);
  const clientId = (await registered.json()).client_id as string;

  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const authorize = new URL("/api/auth/oauth2/authorize", baseURL);
  authorize.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: CALLBACK,
    scope: "openid profile email offline_access",
    state: "test-state",
    code_challenge: challenge,
    code_challenge_method: "S256",
    resource: `${baseURL}/api/mcp`,
  }).toString();

  // The assistant's own page, which receives the answer.
  let callbackUrl = "";
  await page.route(`${CALLBACK}**`, (route) => {
    callbackUrl = route.request().url();
    return route.fulfill({ body: "The assistant received the answer." });
  });

  await page.goto(authorize.toString());
  await expect(page).toHaveURL(/\/sign-in\?/);
  await visible(page.getByLabel("Email address")).fill(person.email);
  await visible(page.getByLabel("Password")).fill(person.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  await expect(page).toHaveURL(/\/consent\?/);
  await expect(page.getByText("Test Assistant")).toBeVisible();
  await expect(page.getByText(person.email)).toBeVisible();
  await page.getByRole("button", { name: answer, exact: true }).click();
  await expect(page.getByText("The assistant received the answer.")).toBeVisible();

  const answerParams = new URL(callbackUrl).searchParams;
  expect(answerParams.get("state")).toBe("test-state");
  const code = answerParams.get("code");
  let token = "";
  if (code) {
    // The assistant's own server makes this call. It has no browser cookies.
    const assistant = await request.newContext({ baseURL });
    const exchanged = await assistant.post("/api/auth/oauth2/token", {
      form: {
        grant_type: "authorization_code",
        code,
        redirect_uri: CALLBACK,
        client_id: clientId,
        code_verifier: verifier,
        resource: `${baseURL}/api/mcp`,
      },
    });
    expect(exchanged.status(), await exchanged.text()).toBe(200);
    token = (await exchanged.json()).access_token as string;
    await assistant.dispose();
  }
  await context.close();
  return { token, error: answerParams.get("error") };
}

test("an assistant without a token is told where to sign in", async () => {
  const refused = await mcp(ownerPage, null, "tools/list");
  expect(refused.status).toBe(401);
  const challenge = refused.headers["www-authenticate"];
  expect(challenge).toContain("/.well-known/oauth-protected-resource/api/mcp");

  const resource = await (
    await ownerPage.request.get("/.well-known/oauth-protected-resource/api/mcp")
  ).json();
  expect(resource.resource).toMatch(/\/api\/mcp$/);
  const server = await (
    await ownerPage.request.get("/.well-known/oauth-authorization-server/api/auth")
  ).json();
  expect(server.authorization_endpoint).toMatch(/\/api\/auth\/oauth2\/authorize$/);
  expect(server.code_challenge_methods_supported).toContain("S256");
});

test("a made-up token is refused", async () => {
  expect((await mcp(ownerPage, "not-a-real-token", "tools/list")).status).toBe(401);
});

test("saying no on the consent page gives the assistant nothing", async ({ browser, baseURL }) => {
  const result = await connectAssistant(browser, baseURL!, OWNER, "Do not allow");
  expect(result.token).toBe("");
  expect(result.error).toBe("access_denied");
});

test("a person connects an assistant by signing in and allowing it", async ({ browser, baseURL }) => {
  ownerToken = (await connectAssistant(browser, baseURL!, OWNER)).token;
  expect(ownerToken.length).toBeGreaterThan(20);

  const tools = await mcp(ownerPage, ownerToken, "tools/list");
  const names = (tools.body.result.tools as { name: string }[]).map((tool) => tool.name);
  expect(names).toEqual(expect.arrayContaining(["get_site_overview", "create_content", "publish_content", "rollback_content"]));
  // Things that must never be possible by chat.
  expect(names.join(" ")).not.toMatch(/user|invite|permission|delete_forever|password|secret/);

  const overview = (await callTool(ownerPage, ownerToken, "get_site_overview")).json();
  expect(overview.acting_for.email).toBe(OWNER.email);
  expect(overview.acting_for.level).toBe("Super admin");
  expect(overview.languages.list).toEqual([{ code: "en", name: "English" }]);
  expect(overview.languages.main).toBe("en");
});

test("the assistant creates a draft, and nothing is live until it publishes", async () => {
  const created = await callTool(ownerPage, ownerToken, "create_content", {
    type: "page",
    data: {
      title: "Volunteer",
      description: "Join our volunteers and help run workshops, mentoring and community events.",
      sections: [
        { type: "hero", props: { heading: "Volunteer with us", text: "Give a few hours a month." } },
        { type: "text", props: { body: "Sign up by **email**." } },
      ],
    },
  });
  expect(created.isError).toBe(false);
  const item = created.json();
  pageId = item.id;
  expect(item.status).toBe("Draft");
  expect(item.address).toBe("/volunteer");
  expect(item.preview_url).toContain(`/preview/${pageId}`);
  expect((await ownerPage.request.get("/volunteer")).status()).toBe(404);

  const published = await callTool(ownerPage, ownerToken, "publish_content", { id: pageId });
  expect(published.json().published_as_version).toBe(1);
  await ownerPage.goto("/volunteer");
  await expect(ownerPage.getByRole("heading", { level: 1 })).toHaveText("Volunteer with us");
});

test("the assistant is told plainly what is wrong with bad content", async () => {
  const bad = await callTool(ownerPage, ownerToken, "update_content", {
    id: pageId,
    changes: { sections: [{ type: "hero", props: { primaryHref: "javascript:alert(1)" } }, { type: "nope", props: {} }] },
  });
  expect(bad.isError).toBe(true);
  expect(bad.text).toContain("Main button link must start with");
  expect(bad.text).toContain('unknown type "nope"');
});

test("the assistant can roll a page back", async () => {
  await callTool(ownerPage, ownerToken, "update_content", {
    id: pageId,
    changes: { sections: [{ type: "hero", props: { heading: "A worse headline" } }] },
  });
  await callTool(ownerPage, ownerToken, "publish_content", { id: pageId });
  expect(await (await ownerPage.request.get("/volunteer")).text()).toContain("A worse headline");

  const rolled = await callTool(ownerPage, ownerToken, "rollback_content", { id: pageId, version: 1 });
  expect(rolled.json().restored_as_version).toBe(3);
  expect(await (await ownerPage.request.get("/volunteer")).text()).toContain("Volunteer with us");
});

test("the assistant adds a language and translates a page into it", async () => {
  const refused = await callTool(ownerPage, ownerToken, "translate_content", { id: pageId, language: "es" });
  expect(refused.isError).toBe(true);
  expect(refused.text).toContain('This site has no language "es". Its languages are: en (English).');

  const saved = await callTool(ownerPage, ownerToken, "update_settings", {
    key: "languages",
    value: { languages: [{ code: "en", name: "English" }, { code: "es", name: "Español" }], inAddress: false },
  });
  expect(saved.isError).toBe(false);
  // With two languages, addresses carry the language.
  expect((await callTool(ownerPage, ownerToken, "get_content", { id: pageId })).json().address).toBe("/en/volunteer");

  const started = await callTool(ownerPage, ownerToken, "translate_content", { id: pageId, language: "es" });
  expect(started.isError).toBe(false);
  const translation = started.json();
  expect(translation.language).toBe("es");
  expect(translation.status).toBe("Draft");
  expect(translation.address).toBe("/es/volunteer");
  expect(translation.draft.sections[0].props.heading).toBe("Volunteer with us");
  const again = await callTool(ownerPage, ownerToken, "translate_content", { id: pageId, language: "es" });
  expect(again.text).toContain("It already has a translation in that language");

  await callTool(ownerPage, ownerToken, "update_content", {
    id: translation.id,
    changes: { title: "Voluntariado", sections: [{ type: "hero", props: { heading: "Sé voluntario" } }] },
  });
  await callTool(ownerPage, ownerToken, "publish_content", { id: translation.id });
  await ownerPage.goto("/es/volunteer");
  await expect(ownerPage.getByRole("heading", { level: 1 })).toHaveText("Sé voluntario");
  // On the Spanish page the switcher is named in Spanish.
  await ownerPage.getByRole("navigation", { name: "Idioma" }).getByRole("link", { name: "English", exact: true }).click();
  await expect(ownerPage).toHaveURL(/\/en\/volunteer$/);
  await expect(ownerPage.getByRole("heading", { level: 1 })).toHaveText("Volunteer with us");

  const original = (await callTool(ownerPage, ownerToken, "get_content", { type: "page", address: "volunteer" })).json();
  expect(original.id).toBe(pageId);
  expect(original.translations).toEqual([{ id: translation.id, language: "es", title: "Voluntariado", status: "Published" }]);
  const spanish = (await callTool(ownerPage, ownerToken, "list_content", { type: "page", language: "es" })).json();
  expect(spanish.map((item: { title: string }) => item.title)).toEqual(["Voluntariado"]);

  // The translation goes to the trash and the site returns to one language, as the later tests expect.
  await callTool(ownerPage, ownerToken, "trash_content", { id: translation.id });
  const back = await callTool(ownerPage, ownerToken, "update_settings", {
    key: "languages",
    value: { languages: [{ code: "en", name: "English" }], inAddress: false },
  });
  expect(back.json().languages).toEqual([{ code: "en", name: "English" }]);
  expect((await ownerPage.request.get("/volunteer")).status()).toBe(200);
});

test("changes made by chat are recorded as chat, under the person's name", async () => {
  await signIn(ownerPage, OWNER);
  await openAdmin(ownerPage, "Activity");
  const row = ownerPage.getByRole("row", { name: /Published the page "Volunteer" \(version 1\)/ });
  await expect(row.getByText("Chat")).toBeVisible();
  await expect(row.getByText(OWNER.email)).toBeVisible();
});

test("an assistant has only the level of the person using it", async ({ browser, baseURL }) => {
  await openAdmin(ownerPage, "People");
  await visible(ownerPage.getByLabel("Email address")).fill(CONTRIBUTOR.email);
  await visible(ownerPage.getByLabel("Level", { exact: true })).selectOption("contributor");
  await ownerPage.getByRole("button", { name: "Create invitation" }).click();
  const link = await visible(ownerPage.getByLabel("Invitation link")).inputValue();

  const carla = await (await browser.newContext()).newPage();
  await carla.goto(link);
  await visible(carla.getByLabel("Your name")).fill(CONTRIBUTOR.name);
  await visible(carla.getByLabel("Choose a password")).fill(CONTRIBUTOR.password);
  await carla.getByRole("button", { name: "Create my account" }).click();
  await expect(carla).toHaveURL(/\/admin$/);
  await carla.context().close();

  contributorToken = (await connectAssistant(browser, baseURL!, CONTRIBUTOR)).token;
  const draft = await callTool(ownerPage, contributorToken, "create_content", {
    type: "post",
    data: { title: "Carla's draft", body: "A first draft." },
  });
  expect(draft.isError).toBe(false);

  const publish = await callTool(ownerPage, contributorToken, "publish_content", { id: draft.json().id });
  expect(publish.isError).toBe(true);
  expect(publish.text).toContain("do not have permission");

  // Someone else's page, and the site's menus, are out of reach too.
  const edit = await callTool(ownerPage, contributorToken, "update_content", { id: pageId, changes: { title: "Hacked" } });
  expect(edit.isError).toBe(true);
  const menus = await callTool(ownerPage, contributorToken, "update_settings", { key: "menus", value: { header: [], footer: [] } });
  expect(menus.isError).toBe(true);
});

test("removing a person cuts off their assistant at once", async () => {
  await ownerPage.goto("/admin");
  await openAdmin(ownerPage, "People");
  await ownerPage.getByRole("button", { name: `Remove ${CONTRIBUTOR.email}` }).click();
  await ownerPage.getByRole("button", { name: "Yes, remove" }).click();
  await expect(ownerPage.getByRole("rowheader", { name: CONTRIBUTOR.email })).toHaveCount(0);
  const after = await mcp(ownerPage, contributorToken, "tools/list");
  expect([401, 403]).toContain(after.status);
});
