# Install on Azure

One template creates everything: the site on Azure Container Apps with
HTTPS, an Azure Database for PostgreSQL flexible server with daily backups,
and an Azure Files share for pictures. The secrets are made up during the
install, so you never type or see them.

> **Tested so far:** the template passes Azure's own checker (`bicep lint`
> and `bicep build`). It has not yet been run in a real Azure subscription.
> If a step fails, please open an issue with the error message.

What you pay for each month: one always-on container (half a processor,
1 GB of memory), a Burstable B1ms database with 32 GB of storage, a small
storage account and logs. Price it for your region with the
[Azure calculator](https://azure.microsoft.com/pricing/calculator/) before
you start.

## Before you start

- The [Azure CLI](https://learn.microsoft.com/cli/azure/install-azure-cli),
  signed in with `az login`.
- **An image to run.** The template uses
  `ghcr.io/solomon2773/openjumpstart:latest`. To run your own build, push
  it to a registry and pass `image=...`.

## Create it

```sh
az group create --name openjumpstart --location eastus

az deployment group create \
  --resource-group openjumpstart \
  --template-file deploy/azure/main.bicep \
  --parameters name=mysite
```

`name` is a short word used in the name of every resource: lower-case
letters and numbers only. It takes about 10 minutes. At the end the command
prints **siteAddress**.

## Create the first account

The setup page asks for a code. Read it with:

```sh
az containerapp secret show \
  --resource-group openjumpstart --name mysite-site \
  --secret-name setup-token --query value --output tsv
```

Open `siteAddress` followed by `/setup` and enter your details and that
code. Continue with [First steps](first-steps.md).

## Use your own domain

1. In the Azure portal open the container app, then **Custom domains**, and
   follow the steps to add your domain with a free managed certificate.
2. Tell the site its new name:

   ```sh
   az containerapp update \
     --resource-group openjumpstart --name mysite-site \
     --set-env-vars SITE_URL=https://www.example.org
   ```

Run `az deployment group create` only once. A second run would make up new
secrets, and saved payment and AI keys could then no longer be read. To
change settings later, use `az containerapp update` as above.

## Upgrading

```sh
az containerapp update \
  --resource-group openjumpstart --name mysite-site \
  --image ghcr.io/solomon2773/openjumpstart:1.2.0
```

## Good to know

- The database accepts connections from services inside Azure, protected
  by its password and an encrypted, verified connection. For a stricter
  setup, place the database and the container app in a virtual network.
- The site runs as one copy, always on. Scheduled publishing and copying a
  site run inside the site itself.
