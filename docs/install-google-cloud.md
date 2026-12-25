# Install on Google Cloud

One script creates everything: the site on Cloud Run with HTTPS, a
PostgreSQL database on Cloud SQL with daily backups, and a private Cloud
Storage bucket for pictures. Secrets are made up by the script and kept in
Secret Manager, so you never type or see them.

> **Tested so far:** the script passes a shell checker (`shellcheck`). It
> has not yet been run in a real Google Cloud project. If a step fails,
> please open an issue with the error message. The script is safe to run
> again after fixing a problem.

What you pay for each month: one always-on Cloud Run instance (one
processor, 1 GB of memory), a `db-g1-small` database, and a little for
storage and secrets. Price it for your region with the
[Google Cloud calculator](https://cloud.google.com/products/calculator)
before you start.

## Before you start

- A Google Cloud project with billing turned on.
- The [gcloud CLI](https://cloud.google.com/sdk/docs/install), signed in
  with `gcloud auth login`. Cloud Shell in the browser already has it.

## Create it

```sh
git clone https://github.com/solomon2773/openjumpstart.git
cd openjumpstart
PROJECT_ID=my-project REGION=us-central1 ./deploy/google-cloud/deploy.sh
```

The script builds the site from the code in this folder, so it does not
need a published image. The first run takes about 15 minutes, mostly the
database. At the end it prints the address of the site and the command
that shows the setup code.

## Create the first account

Run the command the script printed to read the setup code, open the
address ending in `/setup`, and enter your details and the code. Continue
with [First steps](first-steps.md).

## Use your own domain

1. In the Cloud Run console open the service, choose **Manage custom
   domains** (or put a load balancer in front), and follow the steps.
2. Run the script again with your address, so the site knows its name:

   ```sh
   PROJECT_ID=my-project REGION=us-central1 \
     SITE_URL=https://www.example.org ./deploy/google-cloud/deploy.sh
   ```

## Upgrading

```sh
git pull
PROJECT_ID=my-project REGION=us-central1 ./deploy/google-cloud/deploy.sh
```

Add `SITE_URL=...` if you use your own domain. Existing secrets, the
database and the pictures are left as they are.

## Good to know

- One copy of the site stays running with its processor always on
  (`--min-instances 1 --no-cpu-throttling`). Scheduled publishing and
  copying a site run inside the site itself, and would stall otherwise.
- The site reaches the database through a private socket that Cloud Run
  provides. The database accepts no direct connections from the internet.
- Pictures are files in the bucket, mounted into the site as a folder.
