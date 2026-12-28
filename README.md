# openjumpstart

An open source website platform for nonprofits. Owners and coworkers manage
the site either from a normal admin screen or by chat, from their own AI
assistant, through the Model Context Protocol (MCP).

openjumpstart is built by [Global Jump Start](https://globaljumpstart.org), a
501(c)(3) nonprofit, and is free for any organization to use under the
Apache 2.0 license.

## What it does

- **Pages built from sections**, a blog with categories, events, programs,
  testimonials and donation projects. Everything is a draft until it is
  published, every published version is kept, and any version can be
  restored.
- **A visual editor and a design view.** Text is written the way it will
  look, with an HTML view for people who want it. Each section of a page
  has its own background, alignment, width and spacing, and the design
  view shows the page beside its forms as you type.
- **More than one language.** Add languages in the admin screen, and every
  address starts with the language code, as in `/en/about` and `/es/about`.
  Each page, post and event is written in one language and translated from
  its editing page or by chat. Visitors switch between the versions, menus
  can differ by language, and search engines are told which is which. The
  site's own words come in English, Spanish, French and Chinese, and a new
  language is one small file (`src/lib/site/words`).
- **Editing by chat.** People connect their own assistant (Claude, ChatGPT
  or any other that supports MCP) and ask it to make changes. There is also
  a built-in chat that works with OpenAI, Anthropic, Google, Amazon Bedrock,
  Azure OpenAI, NVIDIA or any OpenAI-compatible service. Chat follows the
  same permission levels as the admin screen.
- **Permission levels.** Contributor, editor, publisher, admin and super
  admin. A super admin sets the lowest level allowed for each kind of task.
  Accounts are by invitation only.
- **Copy a site from its address.** Type the address of an existing
  website and get its public pages, posts, pictures and logo as drafts in
  the new design, with a side-by-side report.
- **Donations** through Stripe and PayPal on their own payment pages, or a
  payment link you already have. Donation projects show a goal and
  progress.
- **A design that is easy to change**: logo, colors, fonts and corners,
  with presets.
- **A mailing list** sign-up, with the list, search and export in the admin
  screen.
- **Ready for search engines and AI search**: sitemap, structured data,
  feeds, a Markdown version of every page, and a choice of which AI
  crawlers may read the site.
- An activity log of who changed what, in the admin screen or by chat.

## Status

Not yet released. The features above are built and covered by automated
tests, but the project has not had its first public release, and the
install templates for AWS, Azure and Google Cloud have not yet been run in
real accounts. Payments, AI services and search engine notices have so far
been tested against stand-ins, not the real services.

## Guides

| | |
| --- | --- |
| Install | [Docker](docs/install-docker.md), [AWS](docs/install-aws.md), [Azure](docs/install-azure.md), [Google Cloud](docs/install-google-cloud.md) |
| Use | [First steps](docs/first-steps.md), [Coworker guide](docs/coworker-guide.md), [Looking after the site](docs/upkeep.md) |

## Run it with Docker

You need Docker with the Compose plugin.

```sh
cp .env.example .env
```

Open `.env` and fill in `SITE_URL`, `AUTH_SECRET`, `SETUP_TOKEN` and
`POSTGRES_PASSWORD`. The file says how to create each value. Then:

```sh
docker compose up -d --build
```

The site is now on port 3000, with its own PostgreSQL database. The
database tables are created and updated automatically when the site starts.

For a live site with HTTPS, see the [Docker guide](docs/install-docker.md).

### Create the first account

1. Open `/setup` on your site.
2. Enter your name, email, a password of at least 12 characters, and the
   `SETUP_TOKEN` from your `.env` file.

That account is the super admin. The setup page closes for good as soon as
one account exists, and you can then remove `SETUP_TOKEN` from `.env`.

Everyone else joins by invitation: in the admin area open **People**,
invite them by email address and level, and send them the link it shows.
A link works once and for seven days. (Sending the invitation email
automatically is not built yet.)

### Sign-in with Google or GitHub (optional)

Create an OAuth app with the provider and put its client id and secret in
`.env`. Use these callback addresses, with your own `SITE_URL`:

- Google: `SITE_URL/api/auth/callback/google`
- GitHub: `SITE_URL/api/auth/callback/github`

A provider's button appears on the sign-in page only when both of its
values are set. Invitations still apply: a person can use Google or GitHub
only if the email address on that account was invited and is verified by
the provider.

## Develop

You need Node.js 22.13 or newer (the Docker image uses Node.js 26) and a
PostgreSQL database (versions 18 and 19 are tested).

```sh
npm install
cp .env.example .env     # then fill it in
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the site for development |
| `npm run build` then `npm start` | Build and run the production version |
| `npm run lint` | Check code style |
| `npm run typecheck` | Check types |
| `npm test` | Run the unit tests |
| `npm run test:e2e` | Run the browser tests (see below) |
| `npm run db:generate` | Create a migration after changing the database schema |
| `npm run db:migrate` | Apply migrations by hand |

The browser tests walk through the whole product in a real browser against
a real database, and they **empty that database first**. Stripe, PayPal, AI
services and other websites are replaced by small stand-ins that the tests
start themselves.
Point `E2E_DATABASE_URL` at a database whose name ends in `_test`, run
`npm run build`, then `npm run test:e2e`.

## How it is built

- [Next.js](https://nextjs.org) and React, in TypeScript
- PostgreSQL with [Drizzle](https://orm.drizzle.team)
- [Better Auth](https://better-auth.com) for sign-in and for the chat
  connection's sign-in
- The [Model Context Protocol](https://modelcontextprotocol.io) for chat
  tools, and the [AI SDK](https://ai-sdk.dev) for the built-in chat
- [Tailwind CSS](https://tailwindcss.com) for styling

| Folder | What is in it |
| --- | --- |
| `src/app` | Pages and server actions |
| `src/components` | Shared interface pieces |
| `src/lib` | The rules: content, permissions, chat tools, donations, site copy, settings |
| `drizzle` | Database migrations |
| `deploy` | Install templates for AWS, Azure and Google Cloud |
| `docs` | Guides |
| `tests` | Unit tests and browser tests |

The admin screen and the chat tools both call the same functions in
`src/lib`, and each of those functions checks the person's permission
level itself. That is how the two ways of editing stay in step.

## Security

Please do not open a public issue for a security problem. Use GitHub's
"Report a vulnerability" button on the repository's Security tab instead.

## License

[Apache License 2.0](LICENSE)
