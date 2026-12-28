import {test} from 'node:test'
import assert from 'node:assert/strict'
import {canEditWorkspace, mapUserFromApi, needsWorkspaceSetup} from '../src/mapUserFromApi.js'
import {companyFolders} from '../src/dashboard/companyFolders.js'
for (const slug of ['harland','aviora','loco']) test(slug+' checks profiles, access and folders',()=>{
  const admin={slug,email:'example@example.invalid',role:'ADMIN'}
  const user=mapUserFromApi({...admin,role:'USER'},slug)
  assert.equal(user.role,'USER')
  assert.equal(canEditWorkspace(user,true),false)
  assert.equal(needsWorkspaceSetup(user),false)
  assert.equal(canEditWorkspace(mapUserFromApi(admin,slug),true),true)
  assert.equal(canEditWorkspace(admin,false),false)
  assert.equal(mapUserFromApi({...admin,role:undefined},slug),null)
  assert.equal(mapUserFromApi({...admin,slug:'generic'},slug),null)
  const ids=companyFolders(slug).map(f=>f.id)
  assert.ok(ids.includes('shared'))
  assert.equal(ids.includes('skyline'),slug==='aviora')
  assert.equal(ids.includes('bu120'),slug==='harland')
  assert.equal(ids.includes('northline'),slug==='loco')
})
