# Install with Docker

This runs the site and its database on one machine. It suits a server you
already have, or a small virtual server from any hosting company.

You need:

- A machine with [Docker](https://docs.docker.com/engine/install/) and its
  Compose plugin. 1 GB of memory is enough for a small site; building the
  site needs about 2 GB.
- A processor from about 2011 or later. On Intel and AMD machines the picture
  library needs the "x86-64-v2" level and refuses to start without it. Real
  hardware has it. A virtual server can be set to imitate an older
  processor, which hides it. To check, run
  `grep -c -m1 sse4_2 /proc/cpuinfo`: `1` is fine. If it prints `0`, ask the
  hosting company, or whoever runs the virtual machines, to change the
  processor type of the server to "host" or to "x86-64-v2" or newer. The
  server has to be restarted for that. ARM machines are not affected.
- A domain name, if the site is to be public.

## 1. Get the code

```sh
git clone https://github.com/solomon2773/openjumpstart.git
cd openjumpstart
cp .env.example .env
```

## 2. Fill in `.env`

Open `.env` in an editor. Four values are needed:

| Setting | What to put |
| --- | --- |
| `SITE_URL` | The public address, for example `https://www.example.org`. No slash at the end. |
| `AUTH_SECRET` | The output of `openssl rand -base64 32` |
| `SETUP_TOKEN` | The output of `openssl rand -hex 24` |
| `POSTGRES_PASSWORD` | The output of `openssl rand -hex 24` |

Keep this file private. Anyone who has `AUTH_SECRET` can sign in as anyone.
Do not change `AUTH_SECRET` once the site is in use: saved payment and AI
keys are encrypted with it and would have to be entered again.

## 3. Start it

Choose one of the two.

**The server is reached directly from the internet, and nothing else on it
handles HTTPS.** Point your domain at the server, add `SITE_DOMAIN` to
`.env` (the domain alone, for example `www.example.org`), and run:

```sh
docker compose -f compose.yaml -f compose.https.yaml up -d --build
```

This adds [Caddy](https://caddyserver.com), which gets a certificate from
Let's Encrypt and renews it by itself. Ports 80 and 443 must be open.

**Something else already handles HTTPS** (nginx, Traefik, Cloudflare Tunnel,
a load balancer). Run the site alone:

```sh
docker compose up -d --build
```

The site listens on port 3000 (change it with `APP_PORT` in `.env`). Send
traffic for your domain to that port, and pass the `Host` and
`X-Forwarded-*` headers along.

The first start takes a few minutes, because the site is built on your
machine. The database tables are created by themselves.

## 4. Create the first account

Open `/setup` on your site, for example `https://www.example.org/setup`.
Enter your name, email address, a password of at least 12 characters and
the `SETUP_TOKEN` from `.env`. That account is the super admin. The setup
page closes for good once one account exists.

Continue with [First steps](first-steps.md).

## Where things are kept

| What | Where | Survives an upgrade |
| --- | --- | --- |
| Pages, people, settings, donation records | The `db-data` volume | Yes |
| Uploaded pictures | The `app-data` volume | Yes |
| HTTPS certificates | The `https-data` volume | Yes |
| Secrets | Your `.env` file | Yes, keep a copy somewhere safe |

See [Looking after the site](upkeep.md) for backups and upgrades.

## A database or picture store somewhere else

- To use a database you already run, set `DATABASE_URL` in `.env` and start
  only the site: `docker compose up -d --build app`. PostgreSQL 18 and 19
  are tested.
- To keep pictures in a storage bucket instead of on the server, set
  `MEDIA_STORAGE=s3` and the `S3_` settings in `.env`. Any service that
  speaks the S3 protocol works.

## Check that it is healthy

`/api/health` answers `{"status":"ok"}` when the site and the database are
both working. Point your uptime monitor at it.
