export const accept = '.pdf,.docx,.xlsx,.pptx,.png,.jpg,.jpeg'
const types = new Set(['application/pdf','image/png','image/jpeg'])

export function validateSelection(file, previous) {
  if (!file?.size) return 'Choose a non-empty file.'
  if (file.size > 10 * 1024 * 1024) return 'Choose a file up to 10 MiB.'
  const suffix = name => name.slice(name.lastIndexOf('.')).toLowerCase()
  if (!accept.split(',').includes(suffix(file.name))) return 'Choose a supported document or image.'
  if (previous && suffix(previous.name) !== suffix(file.name)) return 'Choose a file with the same extension.'
  return ''
}

export function canPreview(file) {
  return types.has(file.type)
}
