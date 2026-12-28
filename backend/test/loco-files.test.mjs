import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import express from 'express'
import { fileInfo, matchesFile, maxBytes } from '../lib/locoFileTypes.js'
import { storageClient, workspaceStore, fileId } from '../lib/locoBlobStore.js'
import { locoFileRouter } from '../lib/locoFiles.js'

const pdf = Buffer.from('%PDF-1.7\nexample\n%%EOF')
test('strict names and upload signatures', async () => {
  for (const n of ['../../a.pdf', 'bad.exe', 'test.docm', 'a\n.pdf', '.foo.pdf', 'x'.repeat(181)+'.jpg', 'CON.txt.pdf']) {
    assert.equal(fileInfo(n), null)
  }
  assert.equal(fileInfo('2026 report.PDF').type, 'application/pdf')
  for (const ext of ['docx', 'pptx', 'xlsx', 'png', 'jpg', 'jpeg']) {
    assert.equal(await matchesFile(pdf, fileInfo('report.' + ext)), false)
  }
  assert.equal(await matchesFile(pdf, fileInfo('report.pdf')), true)
  assert.equal(await matchesFile(Buffer.alloc(maxBytes+1), fileInfo('report.pdf')), false)
})
test('only dedicated private storage and explicit Loco scopes', async () => {
  assert.equal(storageClient({}), null)
  assert.equal(storageClient({ LOCO_FILES_MODE: 'azurite', NODE_ENV: 'production' }), null)
  assert.equal(storageClient({ LOCO_FILES_MODE: 'azurite', WEBSITE_SITE_NAME: 'test' }), null)
  assert.throws(() => workspaceStore({}, 'harland','northline'))
  assert.throws(() => workspaceStore({}, 'loco','../'))
  assert.notEqual(fileId('northline','x.pdf'),fileId('greenbelt','x.pdf'))
  await assert.rejects(workspaceStore({getProperties: async () => ({blobPublicAccess:'blob'})},'loco','shared').check())
})

async function api(t, container) {
  const app = express()
  const account = { id: 'local-test', slug: 'loco', role: 'ADMIN' }
  function loadAccount(req,res,next) {
    if (!req.headers.authorization) return res.sendStatus(401)
    req.tenantSlug = req.get('X-Tenant-Slug')
    req.account = {...account}
    next()
  }
  app.use('/files', locoFileRouter({loadAccount, container}))
  const server = app.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port + '/files/'
  async function call(path, status, method='GET', { name, bytes, etag, token='test' } = {}) {
    const headers = { 'X-Tenant-Slug':'loco', Authorization:token }
    if (name) headers['X-File-Name'] = encodeURIComponent(name)
    if (bytes) headers['Content-Type'] = 'application/octet-stream'
    if (etag) headers['If-Match'] = etag
    const res = await fetch(url + path, {method,headers,body:bytes})
    const result = method === 'HEAD' || res.status === 204 ? null : res.headers.get('content-type')?.includes('json')
      ? await res.json() : Buffer.from(await res.arrayBuffer())
    assert.equal(res.status,status,method+' '+path+' expected '+status+' got '+res.status+' '+(result?.code || ''))
    return result
  }
  return {call,account}
}

test('authentication and workspace checks run before storage', async t => {
  const {call,account} = await api(t,null)
  await call('shared',401,'GET',{token:''})
  await call('shared',503)
  account.slug='aviora'
  await call('shared',403)
  account.slug='loco'
  account.role='UNKNOWN'
  await call('shared',403)
})

test('only admins can list, preview, download or change files, even with a known ID', async t => {
  const {call,account} = await api(t,null)
  account.role='USER'
  const denied = {ok:false,code:'LOCO_ADMIN_REQUIRED'}
  for (const folder of ['shared','northline','greenbelt','riverport']) {
    const path = folder + '/' + fileId(folder, 'private.pdf')
    assert.deepEqual(await call(folder,403), denied)
    assert.deepEqual(await call(folder + '?cursor=test',403), denied)
    await call(folder,403,'HEAD')
    await call(path,403,'HEAD')
    assert.deepEqual(await call(folder,403,'POST'), denied)
    for (const method of ['GET','PUT','DELETE']) {
      assert.deepEqual(await call(path,403,method), denied)
    }
  }
})

test('Azurite file lifecycle, concurrent changes, isolation and demotion', {
  skip: process.env.LOCO_TEST_AZURITE !== '1',
},async t => {
  const container = storageClient({LOCO_FILES_MODE:'azurite'})
  const {call,account} = await api(t,container)
  const name='Inspection '+randomUUID()+' – ✓.pdf'
  const body={name,bytes:pdf}
  for (const scope of ['shared','greenbelt','riverport','northline']) {
    const { file }=await call(scope,201,'POST',body)
    const path=scope+'/'+file.id
    assert.equal(file.name,name)
    assert.equal(file.scope,scope)
    assert.equal(file.bytes,pdf.length)
    assert.match(file.etag,/^".+"$/)
    await call(scope,409,'POST',body)
    const meta=(await call(scope,200)).files.find(f=>f.id===file.id)
    assert.equal(meta.name,name)
    assert.equal(meta.etag,file.etag)
    assert.equal((await call('shared',200)).files.some(f=>f.id===file.id),scope==='shared')
    await call((scope==='shared'?'northline':'shared')+'/'+file.id,404)
    await call(path,428,'DELETE')
    await call(path,415,'PUT',{...body,etag:file.etag,bytes:Buffer.from('fake')})
    const bytes=Buffer.from('%PDF-1.7\nNEW\n%%EOF')
    const next=(await call(path,200,'PUT',{name,bytes,etag:file.etag})).file
    await call(path,412,'PUT',{...body,etag:file.etag})
    await call(path,412,'DELETE',{etag:file.etag})
    assert.deepEqual(await call(path,200,'GET',{etag:next.etag}),bytes)
    account.role='USER'
    await call(scope,403)
    await call(path,403,'GET',{etag:next.etag})
    await call(path,403,'GET')
    await call(path,403,'PUT',{name,bytes:pdf,etag:next.etag})
    await call(path,403,'DELETE',{etag:next.etag})
    account.role='ADMIN'
    assert.deepEqual(await call(path,200,'GET',{etag:next.etag}),bytes)
    await call(path,204,'DELETE',{etag:next.etag})
    await call(path,404)
  }
  await call('other',404)
  await call('shared',413,'POST',{name,bytes:Buffer.alloc(maxBytes+1)})
})
