/**
 * Admin tool (beta without e-mail): sets a new password and logs the user out everywhere.
 * Usage: pnpm --filter @duoverse/server admin:reset-password <email> <newPassword>
 * Uses DATABASE_URL (point it at the production database when needed).
 */
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/crypto";

const [email, password] = process.argv.slice(2);
if (!email || !password || password.length < 8) {
  console.error("Usage: admin:reset-password <email> <newPassword (8+ chars)>");
  process.exit(1);
}
const prisma = new PrismaClient();
const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
if (!user) {
  console.error(`No user with email ${email}`);
  process.exit(1);
}
await prisma.$transaction([
  prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password) } }),
  prisma.authSession.deleteMany({ where: { userId: user.id } }),
]);
console.log(`Password reset for ${email}. All their sessions were revoked.`);
await prisma.$disconnect();
