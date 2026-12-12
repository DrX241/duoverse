/**
 * Development seed: two demo accounts already paired as a duo.
 *   alice@duoverse.dev / duoverse123
 *   bob@duoverse.dev   / duoverse123
 * Idempotent: running it twice does nothing the second time.
 * DEVELOPMENT ONLY — refuses to run with NODE_ENV=production.
 */
import { PrismaClient } from "@prisma/client";
import { ACHIEVEMENTS, listGames } from "@duoverse/engine";
import { hashPassword } from "../src/lib/crypto";

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to seed demo data in production.");
  process.exit(1);
}

const prisma = new PrismaClient();

async function user(email: string, displayName: string, glyph: string, color: string) {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return existing;
  return prisma.user.create({
    data: {
      email,
      displayName,
      passwordHash: await hashPassword("duoverse123"),
      profile: { create: { bio: "Compte de démonstration." } },
      avatar: { create: { glyph, color } },
      preferences: { create: {} },
      privacy: { create: {} },
    },
  });
}

async function main() {
  for (const g of listGames())
    await prisma.game.upsert({ where: { id: g.manifest.id }, create: { id: g.manifest.id, version: g.manifest.version, manifest: g.manifest as any }, update: {} });
  for (const a of ACHIEVEMENTS) await prisma.achievement.upsert({ where: { id: a.id }, create: { id: a.id, name: a.name, description: a.description, glyph: a.glyph }, update: {} });

  const alice = await user("alice@duoverse.dev", "Alice", "🦊", "#8b6cff");
  const bob = await user("bob@duoverse.dev", "Bob", "🐙", "#ff7a5c");
  const active = await prisma.duoMembership.findFirst({ where: { userId: alice.id, active: true } });
  if (active) {
    console.log("Demo duo already exists — nothing to do.");
    return;
  }
  const duo = await prisma.duo.create({
    data: {
      name: "Alice & Bob",
      emblem: "🪐",
      xp: 260,
      memberships: { create: [{ userId: alice.id }, { userId: bob.id }] },
      wallet: { create: { coins: 400 } },
      world: { create: { name: "Île des Démos" } },
      inventory: { create: [{ itemId: "arena_token", quantity: 2 }, { itemId: "chrono_shard", quantity: 1 }] },
      placements: { create: [{ itemId: "house", x: 5, y: 3 }, { itemId: "tree", x: 3, y: 4 }, { itemId: "flowers", x: 8, y: 5 }] },
      legacy: { create: { kind: "duo", title: "Naissance du duo", detail: "Duo de démonstration créé par le seed." } },
    },
  });
  await prisma.currencyTransaction.create({ data: { walletId: duo.id, amount: 400, reason: "Seed de développement", idempotencyKey: `seed:${duo.id}` } });
  console.log("Seeded demo duo: alice@duoverse.dev / bob@duoverse.dev (password: duoverse123)");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
