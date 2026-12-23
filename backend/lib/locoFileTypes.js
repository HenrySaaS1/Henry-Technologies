import yauzl from 'yauzl'

export const maxBytes = 10 * 1024 * 1024
const office = new Map([
  ['docx', ['word/document.xml', 'wordprocessingml.document']],
  ['xlsx', ['xl/workbook.xml', 'spreadsheetml.sheet']],
  ['pptx', ['ppt/presentation.xml', 'presentationml.presentation']],
])
const formats = new Map([
  ['pdf', 'application/pdf'], ['jpeg', 'image/jpeg'], ['jpg', 'image/jpeg'], ['png', 'image/png'],
  ...Array.from(office, ([ext, [, type]]) => [ext, 'application/vnd.openxmlformats-officedocument.' + type]),
])

export function fileInfo(raw) {
  if (typeof raw !== 'string') return null
  const name = raw.normalize('NFC')
  const dot = name.lastIndexOf('.')
  const ext = name.slice(dot + 1).toLowerCase()
  if (dot < 1 || !formats.has(ext) || name !== name.trim() || name.startsWith('.') ||
      Buffer.byteLength(name) > 180 || /[<>:"/\\|?*\p{Cc}\p{Cf}]/u.test(name) ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])\s*\./i.test(name)) return null
  return { name, ext, type: formats.get(ext) }
}

// Inspect the ZIP directory without extracting files. Only inflate the bounded manifest.
async function officeMatches(bytes, ext) {
  const [main, kind] = office.get(ext)
  let zip
  try {
    zip = await yauzl.fromBufferPromise(bytes, { strictFileNames: true })
    if (zip.entryCount > 3000) return false
    let total = 0
    let validManifest = false
    const entries = new Set()
    for await (const entry of zip.eachEntry()) {
      const path = entry.fileName
      total += entry.uncompressedSize
      if (total > 100 * 1024 * 1024 || entry.isEncrypted() || entries.has(path) ||
          ![0, 8].includes(entry.compressionMethod) || /vbaProject|activeX\/|embeddings\//i.test(path)) return false
      entries.add(path)
      if (path !== '[Content_Types].xml') continue
      if (entry.uncompressedSize > 256 * 1024) return false
      const stream = await zip.openReadStreamPromise(entry)
      const chunks = []
      for await (const chunk of stream) chunks.push(chunk)
      const xml = Buffer.concat(chunks).toString('utf8')
      validManifest = xml.includes(kind + '.main+xml') && !/macroEnabled|vbaProject/i.test(xml)
    }
    return validManifest && entries.has(main) && entries.has('_rels/.rels')
  } catch {
    return false
  } finally {
    zip?.close()
  }
}

export async function matchesFile(bytes, info) {
  if (!info || !Buffer.isBuffer(bytes) || !bytes.length || bytes.length > maxBytes) return false
  if (info.ext === 'pdf') return bytes.subarray(0, 5).toString('latin1') === '%PDF-' &&
    bytes.subarray(-1024).includes('%%EOF')
  if (info.ext === 'png') return bytes.length >= 45 &&
    bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' &&
    bytes.subarray(12, 16).toString('latin1') === 'IHDR' &&
    bytes.subarray(-8).toString('hex') === '49454e44ae426082'
  if (info.type === 'image/jpeg') return bytes.length > 12 &&
    bytes.subarray(0, 3).toString('hex') === 'ffd8ff' && bytes.subarray(-2).toString('hex') === 'ffd9'
  return bytes.subarray(0, 4).toString('hex') === '504b0304' && officeMatches(bytes, info.ext)
}
