import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import express from 'express'
import {locoFileRouter} from '../lib/locoFiles.js'
import {storageClient} from '../lib/locoBlobStore.js'
import {sessionMatches} from '../lib/locoAccess.js'
import {workspaceProfile, validScope} from '../lib/workspaceAccess.js'

const tenants=['aviora','harland','loco']
const sites=['skyline','bu125','northline']
async function server(t,connected) {
  const app=express()
  const me={id:'mock',slug:'aviora',role:'USER'}
  function loadAccount(req,res,next){
    req.account={...me}
    req.tenantSlug=req.get('X-Tenant-Slug')
    next()
  }
  for (const slug of tenants) {
    const container=connected ? storageClient({LOCO_FILES_MODE:'azurite'},slug) : null
    app.use('/api/'+slug+'/files',locoFileRouter({loadAccount,slug,container}))
  }
  const http=app.listen(0,'127.0.0.1')
  await once(http,'listening')
  t.after(()=>http.close())
  const call=(slug,path='shared',method='GET',headers={},body)=>fetch(
    'http://127.0.0.1:'+http.address().port+'/api/'+slug+'/files/'+path,
    {method,headers:{'X-Tenant-Slug':slug,...headers},body})
  return {me,call}
}
test('each route requires its own current admin, signed tenant and allowed folder',async t=>{
  const {me,call}=await server(t,false)
  for(const [i,slug] of tenants.entries()){
    me.slug=slug
    for(const other of tenants){
      assert.equal(sessionMatches(me,{userId:me.id,tenantSlug:other},slug),other===slug)
      assert.equal(validScope(other,sites[i]),other===slug)
    }
    assert.equal(sessionMatches(me,{userId:me.id},slug),false)
    me.role='ADMIN'
    assert.deepEqual(workspaceProfile(me),{role:'ADMIN'})
    assert.equal((await call(slug)).status,503)
    for(const other of tenants.filter(x=>x!==slug)){
      assert.equal((await call(other)).status,403)
      assert.equal((await call(other,'shared','GET',{'X-Tenant-Slug':slug})).status,403)
      assert.equal((await call(slug,'shared','GET',{'X-Tenant-Slug':other})).status,403)
    }
    me.role='USER'
    assert.deepEqual(workspaceProfile(me),{role:'USER'})
    for (const method of ['GET','POST','PUT','HEAD','DELETE']) {
      for (const path of ['shared','shared/'+'a'.repeat(64)]) assert.equal((await call(slug,path,method)).status,403)
    }
  }
})
test('separate containers keep same-name PDFs independent and enforce read, replace and delete permissions',
  {skip:process.env.LOCO_TEST_AZURITE!=='1'},async t=>{
    const {me,call}=await server(t,true)
    const name='local-'+randomUUID()+'.pdf'
    const headers={'X-File-Name':name,'Content-Type':'application/octet-stream'}
    const docs=new Map()
    for (const slug of tenants){
      me.slug=slug
      me.role='ADMIN'
      const r=await call(slug,'shared','POST',headers,'%PDF-1.7\n'+slug+'\n%%EOF')
      assert.equal(r.status,201)
      docs.set(slug,(await r.json()).file)
    }
    for(const [slug,file] of docs){
      me.slug=slug
      const path='shared/'+file.id
      const list=await (await call(slug)).json()
      assert.ok(list.files.find(f=>f.name===name))
      assert.equal(await (await call(slug,path)).text(),'%PDF-1.7\n'+slug+'\n%%EOF')
      const update=await call(slug,path,'PUT',{...headers,'If-Match':file.etag},'%PDF-1.7\nupdated\n%%EOF')
      assert.equal(update.status,200)
      const current=(await update.json()).file
      me.role='USER'
      assert.equal((await call(slug,path)).status,403)
      assert.equal((await call(slug,path,'DELETE',{'If-Match':current.etag})).status,403)
      me.role='ADMIN'
      assert.equal((await call(slug,path,'DELETE',{'If-Match':current.etag})).status,204)
    }
  })

test('leaving folders during account verification releases capacity for the next folder', {timeout:8000}, async t => {
  const app = express()
  const container = {
    getProperties: async () => ({}),
    listBlobsFlat: () => ({byPage: () => ({
      next: async () => ({value:{segment:{blobItems:[]}}})
    })})
  }
  const headers = {'X-Tenant-Slug':'aviora'}
  let waiting
  function loadAccount(req, res, next) {
    req.tenantSlug = req.get('X-Tenant-Slug')
    req.account = {id:'test-admin',slug:'aviora',role:'ADMIN'}
    // Simulate an account lookup completing just after the previous tab closed.
    if (!waiting) return next()
    const {ready,done} = waiting
    res.once('close', () => {
      next()
      setImmediate(done)
    })
    ready()
  }
  app.use('/files', locoFileRouter({loadAccount, slug:'aviora', container}))
  const http = app.listen(0,'127.0.0.1')
  await once(http,'listening')
  t.after(() => {http.close(); http.closeAllConnections()})
  const base = 'http://127.0.0.1:' + http.address().port + '/files/'
  for (const path of ['shared','skyline','greenfield','shared']) {
    const started = Promise.withResolvers()
    const ended = Promise.withResolvers()
    waiting = {ready:started.resolve, done:ended.resolve}
    const controller = new AbortController()
    const request = fetch(base+path,{headers,signal:controller.signal})
    await started.promise
    controller.abort()
    await assert.rejects(request, {name:'AbortError'})
    await ended.promise
  }
  waiting = null
  const result = await fetch(base+'riverstone',{headers})
  assert.equal(result.status,200,await result.text())
})
