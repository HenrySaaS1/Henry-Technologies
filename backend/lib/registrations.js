import bcrypt from "bcryptjs";
import { managed } from "./workspaceAccess.js";

const select = { id: true, email: true, fullName: true, company: true, website: true, phone: true, interests: true,
  createdAt: true, notifiedAt: true, confirmationDueAt: true, approvedAt: true, workspace: true, activatedEmailAt: true };
const field = (v, max) => typeof v === "string" && v.length <= max && !/[\p{Cc}\u2028\u2029]/u.test(v) ? v.trim() : "";

function companyWebsite(value) {
  const input = field(value, 512);
  if (!input || /[\\\s]/.test(input)) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(input) ? input : "https://" + input);
    if (url.username || url.password || !url.hostname.includes(".") ||
        url.hostname.split(".").some(part => !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(part))) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function parseRegistration(body = {}) {
  const fullName = field(body.fullName, 120);
  const company = field(body.company, 180);
  const email = field(body.email, 254).toLowerCase();
  const { password, interests } = body;
  if (!fullName || !company) return { error: "Enter your full name and company name." };
  const phone = field(body.phone, 32);
  const digits = phone.replace(/\D/g, "");
  if (!/^\+?[0-9(). -]+$/.test(phone) || digits.length < 7 || digits.length > 15) {
    return { error: "Enter a phone number with 7 to 15 digits." };
  }
  const website = companyWebsite(body.website);
  if (body.website != null && (typeof body.website !== "string" || (body.website.trim() && !website))) {
    return { error: "Enter a company website such as example.com, or leave it blank." };
  }
  // Only accept a single plain address, never a list or display-name syntax.
  if (!/^[a-z0-9_+.'%-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email)) {
    return { error: "Enter a valid work email address." };
  }
  if (typeof password !== "string" || password.length < 8 || Buffer.byteLength(password) > 72) {
    return { error: "Use at least 8 characters and at most 72 bytes for your password." };
  }
  if (!Array.isArray(interests) || !interests.length || interests.length > 2 ||
      !interests.every(item => ["Safety", "Security"].includes(item))) {
    return { error: "Select Safety, Security or both." };
  }
  return { fullName, company, email, website, phone, interests: [...new Set(interests)].join(", ") };
}

export async function pendingPasswordMatches(db, email, password) {
  const item = await db.registration.findUnique({ where: { email },
    select: { passwordHash: true, approvedAt: true } });
  return Boolean(item?.passwordHash && !item.approvedAt && await bcrypt.compare(password, item.passwordHash));
}

export async function notify(db, transport, id, env = process.env) {
  const r = await db.registration.findUniqueOrThrow({ where: { id }, select });
  // Keep the internal alert and the applicant email independent on SMTP failures.
  const jobs = [sendStatus(db, transport, r, env)];
  if (!r.approvedAt && r.confirmationDueAt) jobs.push(sendConfirmation(db, transport, r, env));
  const results = await Promise.allSettled(jobs);
  const failure = results.find(result => result.status === "rejected");
  if (failure) throw failure.reason;
}

async function sendConfirmation(db, transport, r, env) {
  const from = env.SMTP_FROM || env.SMTP_USER;
  if (!transport || !from) throw new Error("Mail settings missing");
  // Claim a due message before sending. A concurrent manual retry cannot send it twice.
  const now = new Date();
  const lease = new Date(now.getTime() + 10 * 60_000);
  const claimed = await db.registration.updateMany({
    where: { id: r.id, approvedAt: null, confirmationDueAt: { lte: now } },
    data: { confirmationDueAt: lease },
  });
  if (!claimed.count) return;
  const where = { id: r.id, confirmationDueAt: lease };
  try {
    // Use fixed copy so unverified signups cannot put arbitrary text or URLs in customer mail.
    const result = await transport.sendMail({
      from, to: r.email,
      subject: "Your HENRY account is pending approval",
      text: [
        "Thank you for registering with HENRY Technologies.", "",
        "We’ve received your registration. Your account is pending approval.",
        "We’ll send you another email when your account is active and you can sign in.", "",
        "No action is needed right now. If you didn’t register, you can ignore this email.", "",
        "HENRY Technologies",
      ].join("\n"),
    });
    if (result?.rejected?.length) throw new Error("Confirmation not accepted");
  } catch (error) {
    await db.registration.updateMany({ where, data: { confirmationDueAt: new Date() } });
    throw error;
  }
  await db.registration.updateMany({ where, data: { confirmationDueAt: null } });
}

async function sendStatus(db, transport, r, env) {
  const id = r.id;
  const active = Boolean(r.approvedAt);
  const sentField = active ? "activatedEmailAt" : "notifiedAt";
  if (r[sentField]) return;
  const from = env.SMTP_FROM || env.SMTP_USER;
  const recipients = (env.REGISTRATION_NOTIFICATION_TO || "").split(",").map(s => s.trim()).filter(Boolean);
  if (!transport || !from || (!active && !recipients.length)) throw new Error("Mail settings missing");
  const message = active ? {
    to: r.email,
    subject: "Your HENRY account is ready",
    text: "Your HENRY account is active. Sign in at https://goaskhenry.com/?auth=signin with your work email and the password you created. If you did not register, contact info@goaskhenry.com.",
  } : {
    to: recipients,
    subject: "New HENRY registration | " + r.company,
    text: [
      "A new registration is pending approval.", "",
      "Name: " + r.fullName, "Company: " + r.company, "Work email: " + r.email,
      "Website: " + (r.website || "Not provided"), "Phone: " + (r.phone || "Not provided"),
      "Interest: " + r.interests, "Submitted (UTC): " + r.createdAt.toISOString(),
      "Request ID: " + r.id, "", "Verify the requester and workspace before granting access.",
    ].join("\n"),
  };
  const result = await transport.sendMail({ from, ...message });
  if (result?.rejected?.length) throw new Error("Mail not accepted for all recipients");
  await db.registration.update({ where: { id }, data: { [sentField]: new Date() } });
}

export function registrationHandler({ prisma, mailTransport, logAuthEvent }) {
  return async (req, res) => {
    if (managed(req.tenantSlug)) {
      return res.status(403).json({ ok:false, code:"MANAGED_ACCOUNTS", message:"Contact HENRY for a company account." });
    }
    const values = parseRegistration(req.body || {});
    if (values.error) return res.status(400).json({ ok:false, message: values.error });
    const { email } = values;
    const duplicate = () => res.status(409).json({ ok:false, message:"This email is already registered or awaiting approval. Try signing in." });
    try {
      if (await prisma.user.findUnique({ where: { email }, select: { id:true } })) return duplicate();
      const passwordHash = await bcrypt.hash(req.body.password, 12);
      const row = await prisma.registration.create({ data: { ...values, passwordHash, confirmationDueAt: new Date() }, select: { id:true } });
      await logAuthEvent(req, { eventType:"register", email, success:true, message:"pending_approval" });
      // Persist first. SMTP outages must neither lose the request nor create a second registration.
      void notify(prisma, mailTransport, row.id).catch(() => {
        console.error("[registration] Email delivery pending for request", row.id);
      });
      return res.status(201).json({ ok:true, status:"PENDING_APPROVAL" });
    } catch (e) {
      if (e.code === "P2002") return duplicate();
      console.error("[registration] save failed", e.code);
      return res.status(503).json({ ok:false, message:"Registration is temporarily unavailable. Please try again." });
    }
  };
}

// Operator only. Never derive a workspace, role or subscription from form fields.
export async function approve(db, id, email, workspace) {
  if (!managed(workspace)) throw new Error("Select an existing managed workspace");
  return db.$transaction(async tx => {
    const r = await tx.registration.findUniqueOrThrow({ where: { id } });
    if (!r.passwordHash || r.approvedAt || r.email !== email) throw new Error("Check request and email");
    const now = new Date();
    await tx.registration.update({ where: { id, approvedAt: null },
      data: { approvedAt: now, passwordHash: null, workspace, confirmationDueAt: null } });
    return tx.user.create({ data: {
      email: r.email, passwordHash: r.passwordHash, company: r.company, role: "USER",
      slug: workspace, dashboardPreset: workspace, productIds: "[]", onboardingCompletedAt: now,
      onboardingData: { organization: { displayName: r.company, siteManager: r.fullName } },
    }, select: { id:true, slug:true, role:true } });
  });
}
