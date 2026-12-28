import { ApiError, getApiBase, getToken, isDemoDashboardToken } from '../apiClient.js'
import { canPreview } from './locoFileTypes.js'

const errors = {
  FILE_EXISTS: 'That name already exists in this folder. Choose Replace or rename the file.',
  FILE_CHANGED: 'Someone changed this file. Refresh the folder before trying again.',
  FILE_NOT_FOUND: 'File no longer available. Refresh this folder.',
  FILE_FORMAT: 'The file format does not match the extension, or the file is unsupported.',
  FILE_NAME: 'Choose a shorter filename without special characters.',
  FILE_TOO_LARGE: 'The maximum file size is 10 MiB.',
  FILE_RATE_LIMIT: 'File service is busy. Please try again shortly.',
  FILES_NOT_CONFIGURED: 'Storage has not been connected. Contact HENRY.',
  FILES_UNAVAILABLE: 'Storage is unavailable. Try refreshing this folder in a moment.',
  AVIORA_ADMIN_REQUIRED: 'Only Aviora admins can access files.',
  HARLAND_ADMIN_REQUIRED: 'Only Harland admins can access files.',
  LOCO_ADMIN_REQUIRED: 'Only Loco admins can access files.',
}

// Send binary bodies exactly once. Never retry a mutation against a fallback host.
export async function fileRequest(scope, { method='GET', file, upload, cursor, signal, token, slug }) {
  if (!['loco','harland','aviora'].includes(slug)) throw new Error('Invalid workspace')
  if (!token || isDemoDashboardToken(token) || token !== getToken()) {
    throw new ApiError('Sign in again to access files.', {status:401})
  }
  const path = '/api/' + slug + '/files/' + encodeURIComponent(scope) +
    (file ? '/' + encodeURIComponent(file.id) : '') + (cursor ? '?cursor=' + encodeURIComponent(cursor) : '')
  const headers = { Authorization: 'Bearer ' + token, 'X-Tenant-Slug':slug }
  if (file) headers['If-Match'] = file.etag
  if (upload) {
    headers['Content-Type'] = 'application/octet-stream'
    headers['X-File-Name'] = encodeURIComponent(file?.name || upload.name)
  }
  const result = await fetch(getApiBase() + path, {
    method, signal, headers, body:upload, cache:'no-store', redirect:'error', credentials:'omit',
  })
  if (!result.ok) {
    const {code} = await result.json().catch(() => ({}))
    const fallback = result.status === 413 ? errors.FILE_TOO_LARGE : 'Request failed. Refresh to check the latest files.'
    throw new ApiError(errors[code] || fallback, {status:result.status, code})
  }
  if (method === 'DELETE' && result.status === 204) return
  if (method === 'GET' && file) {
    if (result.headers.get('Content-Type') !== 'application/octet-stream') throw new Error('Unexpected format')
    const bytes = await result.blob()
    if (bytes.size !== file.bytes) throw new Error('Incomplete download')
    return bytes.slice(0, bytes.size, canPreview(file) ? file.type : 'application/octet-stream')
  }
  const data = await result.json()
  if (!data.ok || (method === 'GET' && !Array.isArray(data.files))) throw new Error('Unexpected response')
  return data
}
