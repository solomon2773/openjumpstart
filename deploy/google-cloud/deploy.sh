#!/usr/bin/env bash
#
# openjumpstart on Google Cloud: the site on Cloud Run with HTTPS, a
# PostgreSQL database on Cloud SQL, and a Cloud Storage bucket for pictures.
# See docs/install-google-cloud.md.
#
# Run it from the top folder of the openjumpstart code:
#
#   PROJECT_ID=my-project REGION=us-central1 ./deploy/google-cloud/deploy.sh
#
# It is safe to run again. The second time it only updates the site.

set -euo pipefail

PROJECT_ID="${PROJECT_ID:?Set PROJECT_ID to your Google Cloud project}"
REGION="${REGION:-us-central1}"
NAME="${NAME:-openjumpstart}"
# Set SITE_URL to your own address (https://www.example.org) once your
# domain points at the site. Until then the address from Google is used.
SITE_URL="${SITE_URL:-}"
POSTGRES_VERSION="${POSTGRES_VERSION:-POSTGRES_18}"
DATABASE_TIER="${DATABASE_TIER:-db-g1-small}"

if [[ ! -f Dockerfile || ! -f package.json ]]; then
  echo "Run this from the top folder of the openjumpstart code." >&2
  exit 1
fi

gc() { gcloud --project "$PROJECT_ID" --quiet "$@"; }
say() { printf '\n== %s\n' "$*"; }
random() { openssl rand -hex "$1"; }

BUCKET="${PROJECT_ID}-${NAME}-media"
ACCOUNT="${NAME}-site"
ACCOUNT_EMAIL="${ACCOUNT}@${PROJECT_ID}.iam.gserviceaccount.com"
INSTANCE="${NAME}-db"
CONNECTION="${PROJECT_ID}:${REGION}:${INSTANCE}"

say "Turning on the Google Cloud services the site needs"
gc services enable run.googleapis.com sqladmin.googleapis.com secretmanager.googleapis.com \
  cloudbuild.googleapis.com artifactregistry.googleapis.com storage.googleapis.com

say "Creating the account the site runs as"
if ! gc iam service-accounts describe "$ACCOUNT_EMAIL" >/dev/null 2>&1; then
  gc iam service-accounts create "$ACCOUNT" --display-name "openjumpstart site"
fi

# Keeps a secret if it already exists, so running this again changes nothing.
keep_secret() {
  local secret="$1" value="$2"
  if ! gc secrets describe "$secret" >/dev/null 2>&1; then
    printf '%s' "$value" | gc secrets create "$secret" --replication-policy automatic --data-file -
  fi
  gc secrets add-iam-policy-binding "$secret" \
    --member "serviceAccount:${ACCOUNT_EMAIL}" --role roles/secretmanager.secretAccessor >/dev/null
}

say "Creating the database (this takes several minutes the first time)"
if ! gc sql instances describe "$INSTANCE" >/dev/null 2>&1; then
  gc sql instances create "$INSTANCE" \
    --database-version "$POSTGRES_VERSION" --edition enterprise --tier "$DATABASE_TIER" \
    --region "$REGION" --storage-size 10 --storage-auto-increase \
    --backup --backup-start-time 03:00 --deletion-protection
fi
if ! gc sql databases describe openjumpstart --instance "$INSTANCE" >/dev/null 2>&1; then
  gc sql databases create openjumpstart --instance "$INSTANCE"
fi
if ! gc secrets describe "${NAME}-database-url" >/dev/null 2>&1; then
  # The password is made up here and goes straight into the secret store.
  DATABASE_PASSWORD="$(random 24)"
  if grep -qx openjumpstart <<<"$(gc sql users list --instance "$INSTANCE" --format 'value(name)')"; then
    gc sql users set-password openjumpstart --instance "$INSTANCE" --password "$DATABASE_PASSWORD"
  else
    gc sql users create openjumpstart --instance "$INSTANCE" --password "$DATABASE_PASSWORD"
  fi
  # The site reaches the database through a private socket that Cloud Run provides.
  keep_secret "${NAME}-database-url" \
    "postgres://openjumpstart:${DATABASE_PASSWORD}@localhost/openjumpstart?host=/cloudsql/${CONNECTION}"
  unset DATABASE_PASSWORD
else
  keep_secret "${NAME}-database-url" ""
fi
gc projects add-iam-policy-binding "$PROJECT_ID" \
  --member "serviceAccount:${ACCOUNT_EMAIL}" --role roles/cloudsql.client --condition None >/dev/null

say "Creating the other secrets"
# Do not change the auth secret once the site is in use: it signs sessions
# and encrypts saved keys.
keep_secret "${NAME}-auth-secret" "$(random 32)"
keep_secret "${NAME}-setup-token" "$(random 16)"

say "Creating the bucket for pictures"
if ! gc storage buckets describe "gs://${BUCKET}" >/dev/null 2>&1; then
  gc storage buckets create "gs://${BUCKET}" --location "$REGION" \
    --uniform-bucket-level-access --public-access-prevention
fi
gc storage buckets add-iam-policy-binding "gs://${BUCKET}" \
  --member "serviceAccount:${ACCOUNT_EMAIL}" --role roles/storage.objectUser >/dev/null

if [[ -z "$SITE_URL" ]]; then
  PROJECT_NUMBER="$(gc projects describe "$PROJECT_ID" --format 'value(projectNumber)')"
  SITE_URL="https://${NAME}-${PROJECT_NUMBER}.${REGION}.run.app"
fi

say "Building and starting the site at ${SITE_URL}"
# One copy stays running with its processor always on, because scheduled
# publishing and copying a site run inside the site itself.
gc run deploy "$NAME" \
  --source . \
  --region "$REGION" \
  --service-account "$ACCOUNT_EMAIL" \
  --allow-unauthenticated \
  --execution-environment gen2 \
  --port 3000 \
  --cpu 1 --memory 1Gi \
  --min-instances 1 --max-instances 2 \
  --no-cpu-throttling \
  --add-cloudsql-instances "$CONNECTION" \
  --add-volume "name=data,type=cloud-storage,bucket=${BUCKET},mount-options=uid=1000;gid=1000" \
  --add-volume-mount "volume=data,mount-path=/app/data" \
  --set-env-vars "SITE_URL=${SITE_URL},MEDIA_STORAGE=local,MEDIA_DIR=/app/data/media" \
  --set-secrets "DATABASE_URL=${NAME}-database-url:latest,AUTH_SECRET=${NAME}-auth-secret:latest,SETUP_TOKEN=${NAME}-setup-token:latest"

say "Done"
cat <<DONE
The site:        ${SITE_URL}
First account:   ${SITE_URL}/setup
The setup page asks for a code. Read it with:

  gcloud --project ${PROJECT_ID} secrets versions access latest --secret ${NAME}-setup-token

To use your own domain, see docs/install-google-cloud.md.
DONE
