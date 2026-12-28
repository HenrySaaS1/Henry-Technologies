import express from 'express'
import { rateLimit } from 'express-rate-limit'
import { requireWorkspaceAdmin, validScope } from './workspaceAccess.js'
import { fileInfo, matchesFile, maxBytes } from './locoFileTypes.js'
import { fileId, storageClient, validId, workspaceStore } from './locoBlobStore.js'

const fail = (res, status, code) => res.status(status).json({ ok: false, code })
const raw = express.raw({ type: 'application/octet-stream', limit: maxBytes, inflate: false })
const tag = /^"[a-zA-Z0-9._-]{1,100}"$/

function uploadName(req) {
  try {
    return fileInfo(decodeURIComponent(req.get('X-File-Name') || ''))
  } catch {
    return null
  }
}

export function locoFileRouter({ loadAccount, slug = 'loco', container = storageClient(process.env, slug) }) {
  const admin = requireWorkspaceAdmin(slug)
  const router = express.Router()
  let active = 0
  router.use((req, res, next) => {
    res.set('Cache-Control', 'private, no-store')
    next()
  }, loadAccount, (req, res, next) => {
    if (req.account.slug !== slug || req.tenantSlug !== slug || req.get('X-Tenant-Slug') !== slug) {
      return fail(res, 403, slug.toUpperCase() + '_REQUIRED')
    }
    next()
  }, admin)
  router.use(rateLimit({
    windowMs: 60000, limit: 120, keyGenerator: req => req.account.id,
    handler: (_req, res) => fail(res, 429, 'FILE_RATE_LIMIT'),
  }))

  async function openFolder(req, res, next) {
    // Account lookup can finish after a folder change closed the connection.
    // In that case the close event has already fired, so never reserve a slot.
    if (res.destroyed || res.closed || res.writableEnded || req.socket.destroyed) return
    const { scope, id } = req.params
    if (!validScope(slug, scope) || (id !== undefined && !validId.test(id))) {
      return fail(res, 404, 'FILE_NOT_FOUND')
    }
    if (!container) return fail(res, 503, 'FILES_NOT_CONFIGURED')
    if (active >= 4) return fail(res, 429, 'FILE_RATE_LIMIT')
    active++
    let released = false
    const release = () => {
      if (!released) active--
      released = true
    }
    res.once('finish', release)
    res.once('close', release)
    req.files = workspaceStore(container, slug, scope)
    await req.files.check()
    if (released) return
    req.filesChecked = true
    next()
  }

  function version(req, res, next) {
    if (!tag.test(req.get('If-Match') || '')) return fail(res, 428, 'FILE_VERSION_REQUIRED')
    next()
  }

  router.get('/:scope', openFolder, async (req, res) => {
    const cursor = req.query.cursor
    if (cursor !== undefined && (typeof cursor !== 'string' || !/^[\w-]{1,4096}$/.test(cursor))) {
      return fail(res, 400, 'INVALID_CURSOR')
    }
    const page = await req.files.list(cursor)
    res.json({ ok: true, ...page })
  })

  router.get('/:scope/:id', openFolder, async (req, res) => {
    const etag = req.get('If-Match')
    if (etag && !tag.test(etag)) return fail(res, 400, 'INVALID_VERSION')
    const { file, bytes } = await req.files.read(req.params.id, etag)
    res.set({
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': "attachment; filename*=UTF-8''" +
        encodeURIComponent(file.name).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16)),
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      ETag: file.etag,
    })
    res.send(bytes)
  })

  function checkUpload(req, res, next) {
    if (!req.is('application/octet-stream')) return fail(res, 415, 'FILE_FORMAT')
    const info = uploadName(req)
    if (!info) return fail(res, 400, 'FILE_NAME')
    if (req.params.id && fileId(req.params.scope, info.name) !== req.params.id) {
      return fail(res, 400, 'FILE_NAME')
    }
    req.fileInfo = info
    next()
  }

  async function validate(req, res, next) {
    if (!await matchesFile(req.body, req.fileInfo)) return fail(res, 415, 'FILE_FORMAT')
    next()
  }

  async function save(req, res) {
    const replace = req.method === 'PUT'
    const file = await req.files.save(req.fileInfo, req.body, req.account.id, replace ? req.get('If-Match') : null)
    console.info('[' + slug + '-files]', req.method, req.account.id, file.scope, file.id)
    res.status(replace ? 200 : 201).json({ ok: true, file })
  }

  // Authorize before buffering and again after receiving the upload, in case the user was demoted.
  const upload = [checkUpload, raw, validate, loadAccount, admin, save]
  router.post('/:scope', openFolder, ...upload)
  router.put('/:scope/:id', version, openFolder, ...upload)
  router.delete('/:scope/:id', version, openFolder, loadAccount, admin, async (req, res) => {
    await req.files.remove(req.params.id, req.get('If-Match'))
    console.info('[' + slug + '-files]', 'DELETE', req.account.id, req.params.scope, req.params.id)
    res.status(204).end()
  })

  router.use((err, req, res, next) => {
    if (res.headersSent) return next(err)
    if (err.type === 'entity.too.large') return fail(res, 413, 'FILE_TOO_LARGE')
    if (err.type === 'encoding.unsupported') return fail(res, 415, 'FILE_FORMAT')
    if (err instanceof URIError || err.statusCode === 400) return fail(res, 400, 'INVALID_REQUEST')
    if (err.code === 'BlobNotFound' || (err.statusCode === 404 && req.filesChecked)) return fail(res, 404, 'FILE_NOT_FOUND')
    if (err.statusCode === 412 || err.code === 'BlobAlreadyExists') {
      return req.method === 'POST' ? fail(res, 409, 'FILE_EXISTS') : fail(res, 412, 'FILE_CHANGED')
    }
    // Keep provider messages, URLs, filenames and auth headers out of responses and logs.
    console.error('[loco-files] storage unavailable', err.statusCode || 'unknown')
    fail(res, 503, 'FILES_UNAVAILABLE')
  })
  return router
}
