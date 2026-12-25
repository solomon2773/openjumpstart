# openjumpstart

An open source website platform for nonprofits. Owners and coworkers manage
the site either from a normal admin screen or by chat, from their own AI
assistant, through the Model Context Protocol (MCP).

openjumpstart is built by [Global Jump Start](https://globaljumpstart.org), a
501(c)(3) nonprofit, and is free for any organization to use under the
Apache 2.0 license.

## Status

Early development. Nothing here is ready for a live site yet.

What works today is the foundation:

- Sign-in with email and password, Google or GitHub.
- Accounts by invitation only. Nobody can sign themselves up.
- Five permission levels (contributor, editor, publisher, admin, super
  admin), and a screen where a super admin sets the lowest level allowed
  to do each kind of task.
- An activity log of who changed what.
- A Docker setup and automatic checks.

Still to come: pages, blog and categories, media, the design system,
donations, the mailing list, the MCP connection for chat, the built-in
chat, and the importer that copies an existing website.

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

For a live site, put a reverse proxy that handles HTTPS in front of it and
set `SITE_URL` to the public `https://` address.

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
PostgreSQL database (version 19 is what we test with).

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

The browser tests walk through setup, invitations and permissions in a real
browser against a real database, and they **empty that database first**.
Point `E2E_DATABASE_URL` at a database whose name ends in `_test`, run
`npm run build`, then `npm run test:e2e`.

## How it is built

- [Next.js](https://nextjs.org) and React, in TypeScript
- PostgreSQL with [Drizzle](https://orm.drizzle.team)
- [Better Auth](https://better-auth.com) for sign-in
- [Tailwind CSS](https://tailwindcss.com) for styling

| Folder | What is in it |
| --- | --- |
| `src/app` | Pages and server actions |
| `src/components` | Shared interface pieces |
| `src/lib` | Sign-in, permissions, database and settings |
| `drizzle` | Database migrations |
| `tests` | Unit tests and browser tests |

## Security

Please do not open a public issue for a security problem. Use GitHub's
"Report a vulnerability" button on the repository's Security tab instead.

## License

[Apache License 2.0](LICENSE)
