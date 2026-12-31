import { useEffect, useState, useRef, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { ApiError, getToken } from '../apiClient.js'
import { companyFolders } from './companyFolders.js'
import { fileRequest } from './locoFileClient.js'
import { accept, canPreview, validateSelection } from './locoFileTypes.js'
import './LocoFiles.css'

const size = n => n < 1024 ? n + ' B' : n < 1048576 ? Math.ceil(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB'
const date = new Intl.DateTimeFormat(undefined, {dateStyle:'medium', timeStyle:'short'})

function FolderIcon() {
  return <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
    <path d="M3 7V5a1 1 0 0 1 1-1h5l3 3h8a1 1 0 0 1 1 1v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm0 3h18"/>
  </svg>
}

function FileDialog({ action, folder, close, confirm, busy, canEdit }) {
  const ref = useRef(null)
  const [selection, setSelection] = useState(null)
  const previewRef = useRef(null)
  const downloadRef = useRef(null)
  const { mode, file, blob } = action
  const preview = mode === 'Preview'
  const removing = mode === 'Delete'
  const error = selection ? validateSelection(selection, file) : ''
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  useEffect(() => {
    const media = previewRef.current
    const download = downloadRef.current
    if (!blob || !media || !download) return
    const source = URL.createObjectURL(blob)
    media.src = source
    download.href = source
    return () => URL.revokeObjectURL(source)
  }, [blob, file?.type, preview])
  return (
    <dialog className={'lf-dialog' + (preview ? ' lf-preview' : '')} ref={ref} aria-labelledby="lf-dialog-title"
      onCancel={event => { event.preventDefault(); if (!busy) close() }}>
      <h2 id="lf-dialog-title">{preview ? file.name : mode + ' file'}</h2>
      <p>{folder.name}</p>
      {preview ? (
        blob && (file.type === 'application/pdf'
          ? <iframe title={file.name} ref={previewRef} />
          : <img alt={file.name} ref={previewRef} />)
      ) : removing ? (
        <p>Delete <strong>{file.name}</strong> for everyone in this folder? You can’t undo this in the dashboard.</p>
      ) : (
        <>
          {file && <p>Replace <strong>{file.name}</strong> for everyone. The original name will stay the same.</p>}
          <label>Choose file
            <input type="file" accept={file ? '.' + file.name.split('.').pop() : accept}
              onChange={event => setSelection(event.target.files[0] || null)} disabled={busy} />
          </label>
          <small>PDF, DOCX, XLSX, PPTX, JPG or PNG · Up to 10 MiB</small>
          {error && <p role="alert">{error}</p>}
        </>
      )}
      <div className="lf-actions">
        <button type="button" disabled={busy} onClick={close}>{preview ? 'Close' : 'Cancel'}</button>
        {preview ? <a ref={downloadRef} download={file.name}>Download</a> : (
          <button type="button" className={removing ? 'lf-danger' : 'lf-primary'}
            disabled={!canEdit || busy || (!removing && (!selection || !!error))}
            onClick={() => confirm(selection)}>{busy ? 'Working…' : mode}</button>
        )}
      </div>
    </dialog>
  )
}

export default function LocoFiles({ scope, user, canEdit, refreshAccess, onSignOut }) {
  const folders = companyFolders(user.slug)
  const folder = folders.find(f => f.id === scope)
  const [token] = useState(getToken)
  const [files, setFiles] = useState([])
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState('Loading files…')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [action, setAction] = useState(null)
  const job = useRef(null)
  const admin = user.role === 'ADMIN'
  const request = useCallback(async (work, label) => {
    if (job.current) return
    const ctrl = new AbortController()
    job.current = ctrl
    setBusy(label)
    setError('')
    setNotice('')
    const call = async options => {
      const result = await fileRequest(scope, {...options, token, slug:user.slug, signal:ctrl.signal})
      if (ctrl.signal.aborted || token !== getToken()) throw new Error('Session changed')
      return result
    }
    try {
      await work(call)
    } catch (err) {
      if (ctrl.signal.aborted || token !== getToken()) return
      setAction(null)
      if (err.status === 401) return onSignOut()
      if (err.status === 403) {
        setFiles([])
        await refreshAccess()
      }
      setError(err instanceof ApiError ? err.message : 'Could not confirm the result. Refresh this folder before trying again.')
    } finally {
      if (job.current === ctrl) {
        job.current = null
        setBusy('')
      }
    }
  }, [scope, token, onSignOut, refreshAccess, user.slug])

  const load = useCallback(() => request(async call => {
    const items = []
    let cursor
    do {
      const page = await call({cursor})
      items.push(...page.files)
      cursor = page.next
    } while (cursor)
    setFiles(items)
  }, 'Loading files…'), [request])

  useEffect(() => {
    load()
    return () => {
      job.current?.abort()
      job.current = null
    }
  }, [load])

  function change(upload) {
    if (!canEdit || !admin) return
    const {mode, file} = action
    const method = {Upload:'POST', Replace:'PUT', Delete:'DELETE'}[mode]
    request(async call => {
      const data = await call({ method, file, upload })
      setFiles(old => {
        const next = old.filter(row => row.id !== file?.id)
        return data?.file ? [data.file, ...next.filter(row => row.id !== data.file.id)] : next
      })
      setAction(null)
      setSearch('')
      setNotice({Upload:'File uploaded.',Replace:'File replaced.',Delete:'File deleted.'}[mode])
    }, 'Saving changes…')
  }

  function read(file, preview) {
    request(async call => {
      const blob = await call({file})
      if (preview) return setAction({mode:'Preview', file, blob})
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = file.name
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 30000)
    }, 'Opening file…')
  }

  const visible = files.filter(f => f.name.toLowerCase().includes(search.toLowerCase().trim()))
    .sort((a,b) => b.updatedAt.localeCompare(a.updatedAt) || a.name.localeCompare(b.name))
  return (
    <section className="loco-files" aria-label={user.slug === 'loco' ? 'Loco files' : 'Company files'}>
      <div className="lf-head">
        <div><h1>Files</h1><p>{user.slug === 'loco' ? 'Only Loco admins can access shared files and plant folders.' : `Only admins at ${user.company} can access these files.`}</p></div>
        {admin && <button className="lf-primary" disabled={!canEdit || !!busy} onClick={() => setAction({mode:'Upload'})}>+ Upload file</button>}
      </div>
      <nav aria-label="File folders" className="lf-folders">
        {folders.map(f => <Link key={f.id} to={'/files/' + f.id} aria-current={f.id === scope ? 'page' : undefined}>
          <FolderIcon />{f.name}</Link>)}
      </nav>
      <div className="lf-panel">
        <div className="lf-tools">
          <h2>{folder.name} <span>{files.length}</span></h2>
          <input type="search" aria-label="Search this folder" placeholder="Search this folder" value={search} onChange={e=>setSearch(e.target.value)} />
          <button disabled={!!busy} onClick={load}>Refresh</button>
        </div>
        {error && <p className="lf-message" role="alert">{error}</p>}
        {(notice || busy) && <p className="lf-message" role="status">{busy || notice}</p>}
        {!visible.length && !busy && !error && <div className="lf-empty">
          <FolderIcon />
          <h3>{search ? 'No matching files' : 'No files yet'}</h3>
          <p>{search ? 'Try another filename.' : admin ? 'Upload a document or image to this folder.' : 'Files will appear here when an admin uploads them.'}</p>
        </div>}
        <ul className="lf-list">
          {visible.map(file => (
            <li key={file.id}>
              <span className="lf-ext" aria-hidden="true">{file.name.split('.').pop().toUpperCase()}</span>
              <div className="lf-info"><strong>{file.name}</strong><small>{size(file.bytes)} · Updated {date.format(new Date(file.updatedAt))}</small></div>
              <div className="lf-actions">
                {canPreview(file) && <button disabled={!!busy} onClick={()=>read(file,true)}>Preview</button>}
                <button disabled={!!busy} onClick={()=>read(file,false)}>Download</button>
                {admin && <>
                  <button disabled={!canEdit || !!busy} onClick={()=>setAction({mode:'Replace', file})}>Replace</button>
                  <button className="lf-remove" disabled={!canEdit || !!busy} onClick={()=>setAction({mode:'Delete', file})}>Delete</button>
                </>}
              </div>
            </li>
          ))}
        </ul>
      </div>
      {action && (admin || action.mode === 'Preview') && <FileDialog action={action} folder={folder}
        busy={!!busy} close={()=>setAction(null)} confirm={change} canEdit={canEdit} />}
    </section>
  )
}
