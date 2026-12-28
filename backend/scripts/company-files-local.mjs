import {storageClient} from '../lib/locoBlobStore.js'
if (!['development','test'].includes(process.env.NODE_ENV) ||
    process.env.LOCO_FILES_MODE !== 'azurite' || process.env.WEBSITE_SITE_NAME) {
  throw new Error('Select local development and Azurite first.')
}
for (const slug of ['aviora','harland']) {
  const container = storageClient({LOCO_FILES_MODE:'azurite'}, slug)
  await container.createIfNotExists()
  if ((await container.getProperties()).blobPublicAccess) throw new Error('Expected private storage')
  console.log('PASS | Local ' + slug + '-files ready')
}
