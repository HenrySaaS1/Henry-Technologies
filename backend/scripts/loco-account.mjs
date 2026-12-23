// Run from backend/. Never expose this script as an HTTP endpoint.
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";

const [target, action, address, role, templateAddress, ...rest] = process.argv.slice(2);
const url = process.env.DATABASE_URL || "";
const email = address?.trim().toLowerCase();
const template = templateAddress?.trim().toLowerCase();
const usage = "Usage: node scripts/loco-account.mjs sqlite|postgres list | set EMAIL ADMIN|USER | create EMAIL ADMIN|USER EXISTING_LOCO_EMAIL";
const publicFields = { email: true, slug: true, role: true };
const db = new PrismaClient();

async function run() {
  const provider = url.startsWith("file:") ? "sqlite" : /^postgres(ql)?:/.test(url) ? "postgres" : null;
  if (provider !== target || !provider) throw new Error("Database target does not match DATABASE_URL.");
  if (rest.length) throw new Error(usage);
  if (action === "list" && !address) {
    console.table(await db.user.findMany({ where: { slug: "loco" }, select: publicFields, orderBy: { email: "asc" } }));
    return;
  }
  if (!email || !/^[^\s@]+@[^\s@]+$/.test(email) || !["ADMIN", "USER"].includes(role)) throw new Error(usage);
  if (action === "set" && !templateAddress) {
    const result = await db.user.updateMany({ where: { email, slug: "loco" }, data: { role } });
    if (result.count !== 1) throw new Error("No matching Loco account. Nothing changed.");
    console.log("Updated Loco account", email, role);
    return;
  }
  if (action !== "create" || !template) throw new Error(usage);
  if (!process.stdout.isTTY) throw new Error("Create needs a private interactive terminal to show the password once.");
  const source = await db.user.findFirst({
    where: { email: template, slug: "loco" },
    select: { company: true, productIds: true, planId: true, dashboardPreset: true }
  });
  if (!source) throw new Error("An existing verified Loco template account is required.");
  // Do not copy profile data, passwords or privileges. Skip the editable setup flow.
  const password = randomBytes(24).toString("base64url");
  const created = await db.user.create({
    data: { ...source, email, slug: "loco", role, passwordHash: await bcrypt.hash(password, 12),
            onboardingCompletedAt: new Date() },
    select: publicFields
  });
  console.log("Created", created.email, created.role);
  console.log("Password (save privately now):", password);
}
run().catch(err => {
  const msg = err.code === "P2002" ? "Email already registered. No changes made."
    : err.code || err.name?.startsWith("Prisma") ? "Database operation failed. Check the target, migration and generated Prisma client."
    : err.message;
  console.error(msg);
  process.exitCode = 1;
}).finally(() => db.$disconnect());
