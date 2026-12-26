// openjumpstart on Azure: the site on Container Apps with HTTPS, a
// PostgreSQL flexible server, and an Azure Files share for pictures.
// See docs/install-azure.md.

@description('A short name used for every resource. Lower-case letters and numbers, 3 to 12 characters.')
@minLength(3)
@maxLength(12)
param name string = 'ojs'

@description('Where to create everything.')
param location string = resourceGroup().location

@description('The openjumpstart image to run. Name a version instead of "latest" to control when you upgrade.')
param image string = 'ghcr.io/solomon2773/openjumpstart:latest'

@description('The public address of the site, for example https://www.example.org. Leave empty to use the address Azure gives the site.')
param siteUrl string = ''

@description('PostgreSQL major version. openjumpstart is tested with 18 and 19.')
param postgresVersion string = '18'

@description('Database size. Burstable B1ms is enough for a small site.')
param databaseSku string = 'Standard_B1ms'

// The three secrets are made up here, so nobody has to type or see them.
// Do not change authSecret once the site is in use: it signs sessions and
// encrypts saved keys.
@secure()
param databasePassword string = newGuid()

@secure()
param authSecret string = '${newGuid()}${newGuid()}'

@secure()
@description('The code that the /setup page asks for when the first account is created.')
param setupToken string = newGuid()

var suffix = uniqueString(resourceGroup().id)
var databaseName = 'openjumpstart'
var databaseUser = 'openjumpstart'

resource logs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: '${name}-logs-${suffix}'
  location: location
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: 30
  }
}

resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  // Storage account names allow 24 lower-case letters and numbers.
  name: '${take(name, 8)}st${suffix}'
  location: location
  kind: 'StorageV2'
  sku: { name: 'Standard_LRS' }
  properties: {
    minimumTlsVersion: 'TLS1_2'
    allowBlobPublicAccess: false
    supportsHttpsTrafficOnly: true
  }
}

resource fileService 'Microsoft.Storage/storageAccounts/fileServices@2023-05-01' = {
  parent: storage
  name: 'default'
  properties: {
    // Deleted pictures can be brought back for two weeks.
    shareDeleteRetentionPolicy: { enabled: true, days: 14 }
  }
}

resource share 'Microsoft.Storage/storageAccounts/fileServices/shares@2023-05-01' = {
  parent: fileService
  name: 'data'
  properties: { shareQuota: 100 }
}

resource database 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' = {
  name: '${name}-db-${suffix}'
  location: location
  sku: { name: databaseSku, tier: 'Burstable' }
  properties: {
    version: postgresVersion
    administratorLogin: databaseUser
    administratorLoginPassword: databasePassword
    storage: { storageSizeGB: 32 }
    backup: { backupRetentionDays: 7, geoRedundantBackup: 'Disabled' }
    highAvailability: { mode: 'Disabled' }
  }
}

resource databaseItself 'Microsoft.DBforPostgreSQL/flexibleServers/databases@2024-08-01' = {
  parent: database
  name: databaseName
  properties: { charset: 'UTF8', collation: 'en_US.utf8' }
}

// Lets services inside Azure, such as the site, reach the database. It is
// still protected by its password and an encrypted connection.
resource allowAzure 'Microsoft.DBforPostgreSQL/flexibleServers/firewallRules@2024-08-01' = {
  parent: database
  name: 'AllowAzureServices'
  properties: { startIpAddress: '0.0.0.0', endIpAddress: '0.0.0.0' }
}

resource environment 'Microsoft.App/managedEnvironments@2025-01-01' = {
  name: '${name}-env'
  location: location
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logs.properties.customerId
        sharedKey: logs.listKeys().primarySharedKey
      }
    }
  }
}

resource environmentStorage 'Microsoft.App/managedEnvironments/storages@2025-01-01' = {
  parent: environment
  name: 'data'
  properties: {
    azureFile: {
      accountName: storage.name
      accountKey: storage.listKeys().keys[0].value
      shareName: share.name
      accessMode: 'ReadWrite'
    }
  }
}

var address = empty(siteUrl) ? 'https://${name}-site.${environment.properties.defaultDomain}' : siteUrl

resource site 'Microsoft.App/containerApps@2025-01-01' = {
  name: '${name}-site'
  location: location
  dependsOn: [databaseItself, allowAzure]
  properties: {
    managedEnvironmentId: environment.id
    configuration: {
      activeRevisionsMode: 'Single'
      ingress: {
        external: true
        targetPort: 3000
        transport: 'auto'
        allowInsecure: false
      }
      secrets: [
        {
          name: 'database-url'
          value: 'postgres://${databaseUser}:${databasePassword}@${database.properties.fullyQualifiedDomainName}:5432/${databaseName}?sslmode=verify-full'
        }
        { name: 'auth-secret', value: authSecret }
        { name: 'setup-token', value: setupToken }
      ]
    }
    template: {
      containers: [
        {
          name: 'app'
          image: image
          resources: { cpu: json('0.5'), memory: '1Gi' }
          env: [
            { name: 'SITE_URL', value: address }
            { name: 'DATABASE_URL', secretRef: 'database-url' }
            { name: 'AUTH_SECRET', secretRef: 'auth-secret' }
            { name: 'SETUP_TOKEN', secretRef: 'setup-token' }
            { name: 'MEDIA_STORAGE', value: 'local' }
            { name: 'MEDIA_DIR', value: '/app/data/media' }
          ]
          volumeMounts: [
            { volumeName: 'data', mountPath: '/app/data' }
          ]
          probes: [
            {
              type: 'Startup'
              httpGet: { path: '/api/health', port: 3000 }
              periodSeconds: 5
              failureThreshold: 30
            }
            {
              type: 'Liveness'
              httpGet: { path: '/api/health', port: 3000 }
              periodSeconds: 30
            }
          ]
        }
      ]
      // One copy, always running. Scheduled publishing and copying a site
      // run inside the site itself.
      scale: { minReplicas: 1, maxReplicas: 1 }
      volumes: [
        {
          name: 'data'
          storageName: environmentStorage.name
          storageType: 'AzureFile'
          // The site does not run as the administrator, so the share is
          // handed to its own user.
          mountOptions: 'uid=1000,gid=1000,dir_mode=0750,file_mode=0640'
        }
      ]
    }
  }
}

@description('The site. Add /setup to create the first account.')
output siteAddress string = address

@description('The address Azure gave the site. Point your own domain at this.')
output azureAddress string = 'https://${site.properties.configuration.ingress.fqdn}'
