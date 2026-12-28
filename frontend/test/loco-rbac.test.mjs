import test from 'node:test'
import assert from 'node:assert/strict'
import { canEditLoco, mapUserFromApi, needsWorkspaceSetup } from '../src/mapUserFromApi.js'

const profile = { slug: 'loco', email: 'example@example.invalid', company: 'Loco', dashboardPreset: 'loco' }

test('Loco preserves the exact server role across sign-in and profile refresh', () => {
  for (const role of ['ADMIN', 'USER']) {
    const user = mapUserFromApi({ ...profile, role }, 'loco')
    assert.equal(user.role, role)
    assert.equal(canEditLoco(user, true), role === 'ADMIN')
    assert.equal(canEditLoco(user, false), false)
  }
})

test('missing, invalid and ambiguous roles do not open a Loco session', () => {
  for (const role of [undefined, null, true, ['ADMIN'], 'admin', 'ADMIN ', 'OWNER']) {
    assert.equal(mapUserFromApi({ ...profile, role }), null)
  }
  assert.equal(canEditLoco(profile, true), false)
  assert.equal(canEditLoco(null, true), false)
})

test('company, email and dashboard preset cannot grant the Loco role to another workspace', () => {
  for (const slug of ['harland', 'aviora', 'generic', undefined]) {
    const other = { ...profile, email: 'example@locomanufacturing.com', slug, role: 'ADMIN' }
    assert.equal(mapUserFromApi(other, 'loco'), null)
    assert.equal(canEditLoco(other, true), false)
    const ordinary = mapUserFromApi(other)
    assert.equal(Object.hasOwn(ordinary, 'role'), ['aviora','harland'].includes(slug))
    assert.equal(needsWorkspaceSetup(ordinary), true)
  }
})

test('Loco setup accepts incomplete admins only and stops after demotion', () => {
  const admin = mapUserFromApi({ ...profile, role: 'ADMIN' })
  const viewer = mapUserFromApi({ ...profile, role: 'USER' })
  assert.equal(needsWorkspaceSetup(admin), true)
  assert.equal(needsWorkspaceSetup({ ...admin, onboardingComplete: true }), false)
  assert.equal(needsWorkspaceSetup(viewer), false)
  assert.equal(needsWorkspaceSetup(profile), false)
  assert.equal(canEditLoco(viewer, true), false)
})
