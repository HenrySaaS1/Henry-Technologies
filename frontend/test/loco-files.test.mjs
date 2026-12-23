import test from 'node:test'
import assert from 'node:assert/strict'
import { canPreview, validateSelection } from '../src/dashboard/locoFileTypes.js'

test('uploads accept only the agreed document and image formats up to 10 MiB', () => {
  for (const ext of ['pdf','DOCX','pptx','xlsx','png','jpg','jpeg']) {
    assert.equal(validateSelection({name:'Test.' + ext, size:10*1024*1024}), '')
  }
  for (const ext of ['exe','htm','svg','docm','xlsm','pptm','zip']) {
    assert.ok(validateSelection({name:'Example.' + ext, size:50}))
  }
  assert.ok(validateSelection({name:'report.pdf',size:0}))
  assert.ok(validateSelection({name:'report.pdf',size:10*1024*1024+1}))
})
test('a replacement keeps the existing format', () => {
  const old = {name:'report.docx'}
  assert.ok(validateSelection({name:'draft.pdf',size:25},old))
  assert.equal(validateSelection({name:'final.DOCX',size:25},old),'')
})
test('preview is limited to PDF, JPG and PNG', () => {
  for (const type of ['application/pdf','image/jpeg','image/png']) assert.equal(canPreview({type}), true)
  for (const type of ['image/svg+xml','text/html','application/octet-stream']) assert.equal(canPreview({type}), false)
})
