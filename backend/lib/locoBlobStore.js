import { BlobServiceClient } from '@azure/storage-blob'
import { ManagedIdentityCredential } from '@azure/identity'
import { createHash } from 'node:crypto'
import { fileInfo, maxBytes } from './locoFileTypes.js'

import { managed, validScope } from './workspaceAccess.js'
export const validId = /^[0-9a-f]{64}$/
export const fileId = (scope, name) => createHash('sha256')
  .update(scope + '/' + name.toLowerCase().normalize('NFC')).digest('hex')
const encode = text => Buffer.from(text).toString('base64url')
const decode = text => Buffer.from(text, 'base64url').toString('utf8')

export function storageClient(env = process.env, slug = 'loco') {
  if (!managed(slug)) throw new Error('Invalid file workspace')
  const containerName = slug + '-files'
  // Never select an emulator implicitly or reuse CV credentials.
  if (env.LOCO_FILES_MODE === 'azurite' && ['development','test',undefined].includes(env.NODE_ENV) && !env.WEBSITE_SITE_NAME) {
    return BlobServiceClient.fromConnectionString('UseDevelopmentStorage=true', {
      retryOptions: { maxTries: 1 },
    }).getContainerClient(containerName)
  }
  const account = env.LOCO_FILES_ACCOUNT
  if (env.LOCO_FILES_MODE !== 'azure' || !/^[a-z0-9]{3,24}$/.test(account || '')) return null
  const service = new BlobServiceClient('https://' + account + '.blob.core.windows.net',
    new ManagedIdentityCredential(), { retryOptions: { maxTries: 1, tryTimeoutInMs: 30000 } })
  return service.getContainerClient(containerName)
}

function describe(scope, id, props) {
  const info = fileInfo(decode(props.metadata?.filename || ''))
  if (!info || fileId(scope, info.name) !== id || !props.etag || !props.lastModified ||
      !Number.isSafeInteger(props.contentLength) || props.contentLength <= 0 || props.contentLength > maxBytes) {
    throw new Error('Invalid file metadata')
  }
  return { id, scope, name: info.name, type: info.type, bytes: props.contentLength,
    updatedAt: props.lastModified.toISOString(),
    // Listing may omit the HTTP quotes returned by upload and download.
    etag: '"' + props.etag.replace(/^"|"$/g, '') + '"' }
}

export function workspaceStore(container, slug, scope) {
  if (!validScope(slug, scope)) throw new Error('Unknown file workspace')
  const prefix = slug + '/v1/' + scope + '/'
  function blob(id) {
    if (!validId.test(id)) throw new Error('Invalid file ID')
    return container.getBlockBlobClient(prefix + id)
  }
  return {
    async check() {
      const props = await container.getProperties()
      if (props.blobPublicAccess) throw new Error('Public container')
    },
    async list(cursor) {
      const pages = container.listBlobsFlat({ prefix, includeMetadata: true })
        .byPage({ maxPageSize: 100, continuationToken: cursor ? decode(cursor) : undefined })
      const { value } = await pages.next()
      const files = []
      for (const item of value.segment.blobItems) {
        const id = item.name.slice(prefix.length)
        if (item.name.startsWith(prefix) && validId.test(id)) {
          files.push(describe(scope, id, { ...item.properties, metadata: item.metadata }))
        }
      }
      return { files, next: value.continuationToken ? encode(value.continuationToken) : null }
    },
    async read(id, etag) {
      const client = blob(id)
      const options = etag ? { conditions: { ifMatch: etag } } : {}
      const props = await client.getProperties(options)
      const file = describe(scope, id, props)
      const bytes = await client.downloadToBuffer(0, file.bytes, { conditions: { ifMatch: file.etag } })
      if (bytes.length !== file.bytes) throw new Error('Incomplete download')
      return { file, bytes }
    },
    async save(info, bytes, actorId, etag) {
      const id = fileId(scope, info.name)
      const result = await blob(id).upload(bytes, bytes.length, {
        conditions: etag ? { ifMatch: etag } : { ifNoneMatch: '*' },
        metadata: { filename: encode(info.name), writer: encode(actorId) },
        blobHTTPHeaders: { blobContentType: 'application/octet-stream',
          blobContentDisposition: 'attachment', blobCacheControl: 'private, no-store' },
      })
      return describe(scope, id, { ...result, metadata: { filename: encode(info.name) }, contentLength: bytes.length })
    },
    async remove(id, etag) {
      await blob(id).delete({ conditions: { ifMatch: etag } })
    },
  }
}
