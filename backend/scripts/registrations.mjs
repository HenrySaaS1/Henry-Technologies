import "dotenv/config";
import { prisma } from "../lib/prisma.js";
import { mailTransport } from "../lib/mail.js";
import { approve, notify } from "../lib/registrations.js";

const [command, id, address, workspace] = process.argv.slice(2);
const email = address?.trim().toLowerCase();
async function deliver() {
  try {
    await notify(prisma, mailTransport, id);
    console.log("Notification complete.");
  } catch {
    console.error("Mail pending. Check SMTP and use the notify command with this ID.");
    process.exitCode = 1;
  }
}
try {
  if (command === "list") {
    console.table(await prisma.registration.findMany({
      where: { OR: [{ approvedAt: null }, { activatedEmailAt: null }] },
      orderBy: { createdAt: "desc" },
      select: { id:true, email:true, fullName:true, company:true, website:true, phone:true, interests:true,
        createdAt:true, notifiedAt:true, confirmationDueAt:true, approvedAt:true, workspace:true },
    }));
  } else if (command === "approve" && id && email && workspace) {
    await approve(prisma, id, email, workspace);
    console.log("Approved as USER in", workspace);
    await deliver();
  } else if (command === "notify" && id) {
    await deliver();
  } else if (command === "decline" && id && email) {
    await prisma.registration.delete({ where: { id, email, approvedAt:null } });
    console.log("Removed pending request.");
  } else {
    console.error("Use list | approve ID EMAIL loco|harland|aviora | notify ID | decline ID EMAIL");
    process.exitCode = 1;
  }
} catch (err) {
  console.error("Operation failed. Check database, request, email and workspace.", err.code || "");
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
