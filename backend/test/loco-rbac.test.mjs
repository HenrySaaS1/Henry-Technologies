import { test } from "node:test";
import assert from "node:assert/strict";
import { locoProfile, sessionMatches, requireLocoAdmin } from "../lib/locoAccess.js";

const admin = { id: "a", slug: "loco", role: "ADMIN" };
const viewer = { ...admin, role: "USER" };
const session = { userId: "a", tenantSlug: "loco" };
function guard(account) {
  let result;
  const res = { status(n) { result = n; return this; }, json() {} };
  requireLocoAdmin({ account, body: {role:"ADMIN"} }, res, () => { result = 200; });
  return result;
}
test("only current Loco admin passes the write guard", () => {
  assert.equal(guard(admin), 200);
  assert.equal(guard(viewer), 403);
  assert.equal(guard({...admin,role:"unknown"}), 403);
  assert.equal(guard(undefined), 401);
});
test("other tenants never receive the Loco role or admin access", () => {
  for (const slug of ["harland","aviora","generic"]) {
    const other = { ...admin, slug };
    assert.deepEqual(locoProfile(other), {});
    assert.equal(guard(other),403);
    assert.equal(sessionMatches(other, session, null),false);
  }
});
test("validate identity, workspace hint and signed tenant", () => {
  assert.ok(sessionMatches(admin, session, "loco"));
  assert.ok(sessionMatches(viewer, session, null));
  assert.equal(sessionMatches(admin, session, "harland"), false);
  assert.equal(sessionMatches(admin, {userId:"a"}, "loco"), false);
  assert.equal(sessionMatches(admin, {...session,userId:"b"}, "loco"), false);
  assert.equal(sessionMatches(null,session,null),false);
});
test("a demotion affects the same session and fails closed", () => {
  assert.deepEqual(locoProfile(admin), {role:"ADMIN"});
  assert.deepEqual(locoProfile(viewer), {role:"USER"});
  assert.deepEqual(locoProfile({...admin, role: null}), {role:"USER"});
  assert.ok(sessionMatches(viewer, session, "loco"));
  assert.equal(guard(viewer),403);
});
