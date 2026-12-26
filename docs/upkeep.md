# Looking after the site

## Backups

Two things hold everything: the **database** (pages, people, settings,
donation records) and the **pictures**. Back up both, and keep a private
copy of your secrets, above all `AUTH_SECRET`.

**Docker.** Run these on a schedule, and copy the files off the server:

```sh
docker compose exec -T db pg_dump -U openjumpstart -Fc openjumpstart > backup-$(date +%F).dump
docker run --rm -v openjumpstart_app-data:/data:ro -v "$PWD":/out alpine \
  tar czf /out/pictures-$(date +%F).tar.gz -C /data .
```

To restore the database into an empty one:

```sh
docker compose exec -T db pg_restore -U openjumpstart -d openjumpstart --clean --if-exists < backup-2027-01-31.dump
```

**AWS, Azure and Google Cloud.** The install templates turn on daily
database backups kept for seven days. Pictures are in a bucket or file
share: AWS keeps old versions of each picture, and Azure keeps a deleted
share for 14 days.

Try a restore once, before you need it.

## Upgrades

Read the release notes first. Database changes are applied by the site
itself when the new version starts.

- **Docker:** `git pull`, then the same `docker compose ... up -d --build`
  command you installed with.
- **AWS, Azure, Google Cloud:** see the Upgrading section of that install
  guide.

Back up before an upgrade. To go back to an older version, restore the
backup you took before upgrading, because an older version may not
understand a newer database.

## Keeping it safe

- Keep `AUTH_SECRET` private and do not change it. Saved payment and AI
  keys are encrypted with it.
- Remove `SETUP_TOKEN` from the server settings once the first account
  exists.
- Give each person the lowest level that lets them do their work, and
  remove people who leave. Removing someone also disconnects their AI
  assistant.
- Look at **Activity** now and then.
- Install upgrades. Watch the repository's releases on GitHub to hear
  about them.

## When something is wrong

| What you see | What to check |
| --- | --- |
| The site does not start | The server's log. A missing or too short setting is named there. |
| `/api/health` says the database is unreachable | `DATABASE_URL`, and that the database is running |
| "Connect an assistant" shows no address | `SITE_URL` must start with `https://` |
| A donation stays "started" | The Stripe webhook address, events and signing secret in Donation settings |
| Pictures are missing after an upgrade | The picture folder was not on a volume or bucket |
| A scheduled page did not publish | **Activity** says why. The draft was probably missing something |

To report a security problem, use "Report a vulnerability" on the
repository's Security tab, not a public issue.
