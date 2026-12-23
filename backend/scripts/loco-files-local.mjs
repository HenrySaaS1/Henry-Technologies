import { storageClient } from '../lib/locoBlobStore.js'

if (process.env.NODE_ENV === 'production' || process.env.WEBSITE_SITE_NAME) {
  throw new Error('This setup script is for local Azurite only.')
}
const container = storageClient({ LOCO_FILES_MODE: 'azurite' })
await container.createIfNotExists()
if ((await container.getProperties()).blobPublicAccess) throw new Error('Expected a private local container.')
console.log('PASS | Azurite local container loco-files is ready')
