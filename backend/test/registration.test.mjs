import test from "node:test";
import assert from "node:assert/strict";
import { verifyCaptcha } from "../lib/turnstile.js";
import { parseRegistration, approve, notify, registrationHandler } from "../lib/registrations.js";

const data = { fullName:"Sample User", company:"Example", email:"USER@example.org",
  website:"example.org", phone:"+1 (202) 555-0123", password:"example only", interests:["Safety", "Security"] };
function response() {
  return { status(n) { this.code = n; return this; }, json(body) { this.body = body; } };
}

test("Only accept the two interests and never accept a workspace assignment", () => {
  const clean = parseRegistration({ ...data, role:"ADMIN", slug:"loco", productIds:["core"] });
  assert.deepEqual(clean, { fullName:"Sample User", company:"Example", email:"user@example.org", website:"https://example.org/", phone:data.phone, interests:"Safety, Security" });
  for (const patch of [{ interests:[] }, { interests:["Other"] }, { fullName:" " },
    { company:"fake\nHeader" }, { email:"a@b.co,c@d.co" }, { password:"a".repeat(73) }]) {
    assert.ok(parseRegistration({ ...data, ...patch }).error);
  }
});

test("Phone is required and website accepts domains or HTTP(S) URLs", () => {
  for (const phone of ["", undefined, "123", "abc1234567", "1234567890123456", "12345678\r\ncc:"]) {
    assert.ok(parseRegistration({ ...data, phone }).error);
  }
  for (const website of ["javascript:alert(1)", "ftp://example.org", "example", "https://a:b@example.org", "bad url"]) {
    assert.ok(parseRegistration({ ...data, website }).error);
  }
  assert.equal(parseRegistration({ ...data, website:" " }).website, null);
  assert.equal(parseRegistration({ ...data, website:"https://example.org/team" }).website, "https://example.org/team");
  assert.equal(parseRegistration({ ...data, phone:"+91 98765 43210" }).phone, "+91 98765 43210");
});

test("Require successful verification for this action and hostname", async () => {
  const env = { TURNSTILE_SITE_KEY:"widget", TURNSTILE_SECRET_KEY:"secret", TURNSTILE_HOSTNAMES:"example.org" };
  const valid = { success:true, action:"login", hostname:"example.org" };
  async function run(result, config = env, captchaToken = "example") {
    const res = response();
    const middleware = verifyCaptcha("login", config, async () => {
      if (result === null) throw new Error();
      return { ok:true, json:async () => result };
    });
    await middleware({ body:{ captchaToken } }, res, () => res.status(200));
    return res.code;
  }
  assert.equal(await run(valid), 200);
  assert.equal(await run(valid, env, ""), 400);
  assert.equal(await run(null), 503);
  assert.equal(await run(valid, {}), 503);
  assert.equal(await run({ ...valid, success:false }), 400);
  assert.equal(await run({ ...valid, action:"register" }), 400);
  assert.equal(await run({ ...valid, hostname:"other.example.org" }), 400);
});

test("Managed tenants cannot self-register", async () => {
  for (const tenantSlug of ["harland","loco","aviora"]) {
    const res = response();
    await registrationHandler({})({ tenantSlug, body:data }, res);
    assert.equal(res.code, 403);
  }
});

test("Only operator approval creates a USER, in the explicitly chosen workspace", async () => {
  const r = { ...data, passwordHash:"hash", id:"req" };
  let saved, updated;
  const db = { $transaction:cb => cb({
    registration: { findUniqueOrThrow:async()=>r, update:async q=>{ updated=q.data; } },
    user:{ create:async q=>{ saved=q.data; } },
  }) };
  await assert.rejects(approve(db,r.id,r.email,"invalid"));
  await assert.rejects(approve(db,r.id,"other@example.org","harland"));
  assert.equal(saved,undefined);
  await approve(db,r.id,r.email,"harland");
  assert.equal(saved.role,"USER");
  assert.equal(saved.slug,"harland");
  assert.equal(saved.productIds,"[]");
  assert.equal(updated.passwordHash,null);
});

test("Registration and approval messages omit credentials, target different recipients and support retries", async () => {
  const r = { ...data, createdAt:new Date(), id:"req", passwordHash:"fakehash" };
  const db = { registration:{ findUniqueOrThrow:async()=>r, update:async q=>Object.assign(r,q.data) } };
  const env = { SMTP_FROM:"sender@example.org", REGISTRATION_NOTIFICATION_TO:"a@example.org,b@example.org" };
  const messages = [];
  const send = () => notify(db,{sendMail:async m=>{messages.push(m)}},r.id,env);
  await assert.rejects(notify(db,null,r.id,env));
  assert.equal(r.notifiedAt,undefined);
  await send();
  await send();
  r.approvedAt = new Date();
  await send();
  assert.equal(messages.length,2);
  assert.deepEqual(messages[0].to,env.REGISTRATION_NOTIFICATION_TO.split(","));
  assert.ok(messages[0].text.includes(data.website) && messages[0].text.includes(data.phone));
  assert.ok(!messages[1].text.includes(data.phone));
  assert.equal(messages[1].to,r.email);
  assert.doesNotMatch(JSON.stringify(messages),/fakehash|example only/);
});

function confirmationFixture() {
  const row = { ...data, createdAt:new Date(), id:"request-1", website:"https://acme.example.org", passwordHash:"fakehash",
    approvedAt:null, confirmationDueAt:new Date(0) };
  const db = { registration:{
    findUniqueOrThrow:async () => ({ ...row }),
    update:async ({data}) => Object.assign(row,data),
    updateMany:async ({where,data}) => {
      if (where.id !== row.id) return { count:0 };
      const due = where.confirmationDueAt;
      if (due.lte ? (row.approvedAt || !row.confirmationDueAt || row.confirmationDueAt > due.lte)
        : row.confirmationDueAt !== due) return { count:0 };
      Object.assign(row,data);
      return { count:1 };
    },
  } };
  const env = { SMTP_FROM:"sender@example.org", REGISTRATION_NOTIFICATION_TO:"staff@example.org" };
  const sent = [];
  const send = target => notify(db,{ sendMail:async m => {
    if (target === (Array.isArray(m.to) ? "staff" : "applicant")) throw new Error("SMTP offline");
    sent.push(m);
  } },row.id,env);
  return { row, sent, send };
}

test("Pending confirmation is separate, contains no application details and is only sent once", async () => {
  const {row,sent,send} = confirmationFixture();
  await send();
  await send();
  assert.equal(sent.length,2);
  const confirmation = sent.find(m => m.to === row.email);
  assert.match(confirmation.subject,/pending approval/i);
  assert.match(confirmation.text,/another email/i);
  for (const value of [row.id,row.password,row.passwordHash,row.phone,row.website,"staff@example.org"]) {
    assert.ok(!JSON.stringify(confirmation).includes(value));
  }
  assert.equal(row.confirmationDueAt,null);
});

test("An SMTP failure on either message only retries that message", async () => {
  for (const target of ["staff","applicant"]) {
    const {row,sent,send} = confirmationFixture();
    await assert.rejects(send(target),/SMTP offline/);
    assert.equal(sent.length,1);
    assert.equal(Boolean(row.confirmationDueAt),target === "applicant");
    await send();
    assert.equal(sent.length,2);
    assert.equal(sent.filter(m => m.to === row.email).length,1);
    assert.equal(row.confirmationDueAt,null);
    assert.ok(row.notifiedAt);
  }
});

test("Concurrent confirmation retries claim the email once and approval supersedes pending mail", async () => {
  const {row,sent,send} = confirmationFixture();
  row.notifiedAt = new Date();
  await Promise.all([send(),send()]);
  assert.equal(sent.length,1);
  row.approvedAt = new Date();
  row.confirmationDueAt = new Date(0);
  await send();
  assert.equal(sent.length,2);
  assert.match(sent[1].subject,/is ready/);
});
