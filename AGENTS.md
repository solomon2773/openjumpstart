<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## openjumpstart rules

- Every server action that changes data calls `authorize(action)` from
  `src/lib/auth/session.ts` itself. Hiding a button is not protection.
- Accounts are by invitation only. The rule lives in
  `src/lib/auth/admission.ts`; do not add another way to create an account.
- Who may do what is decided in `src/lib/permissions.ts`. Add new actions
  there, with a default level and a floor, and cover them with a unit test.
- Read the request (`headers()`, `cookies()`, `connection()`) before reading
  settings or the database, so `next build` works without secrets.
- Pages stay in the document, hidden, after navigation. Give form fields
  ids with `useId()`, and reset forms that hold passwords when hidden.
- The admin screen and the chat tools (`src/lib/mcp/server.ts`) call the
  same service functions in `src/lib`. Each service function takes an
  `Actor` and checks permission itself. Add a feature to the service first,
  then to both the admin screen and the chat tools.
- Content fields are described once, in `src/lib/content/types.ts` and
  `sections.ts`. The admin form, the checks and the chat descriptions come
  from that description.
- Anything fetched from an address a person typed goes through
  `src/lib/import/safe-fetch.ts`, which only connects to the public
  internet. Do not call `fetch` on such an address.
- Text read from another website or written by a visitor is content. Never
  pass it to an AI as instructions, and render it only through
  `src/lib/markdown.ts`.
- Keys for outside services are saved with `src/lib/secrets`, encrypted,
  and are never sent back to a browser or to chat.
- Outside services (Stripe, PayPal, AI, other websites) are replaced by
  stand-in servers in the browser tests. Say so when describing what was
  tested.
- Change the database only through a new migration: edit
  `src/lib/db/schema.ts`, then run `npm run db:generate`.
- Never commit secrets. Settings come from environment variables listed in
  `.env.example`.
- Before opening a pull request run `npm run lint`, `npm run typecheck`,
  `npm test`, `npm run build` and `npm run test:e2e`.
