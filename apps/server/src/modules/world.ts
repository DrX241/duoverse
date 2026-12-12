import type { FastifyInstance } from "fastify";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { canPlace, getCatalogItem, levelFromXp, ServerEvents, WORLD_CATALOG, WORLD_SIZE, type WorldCatalogItem } from "@duoverse/engine";
import { rooms, type AppContext } from "../context";
import { badRequest, conflict, notFound } from "../lib/errors";
import { parse } from "../lib/validate";
import { requireUser } from "./auth";
import { addLegacy, partnerOf, requireDuo } from "./duo";
import { unlockAchievements } from "../games/rewards";

const placeSchema = z.object({ itemId: z.string(), x: z.number().int().min(0).max(50), y: z.number().int().min(0).max(50) });
const moveSchema = z.object({ x: z.number().int().min(0).max(50), y: z.number().int().min(0).max(50) });
const REFUND_RATE = 0.5;

type Tx = Prisma.TransactionClient;

async function loadWorld(ctx: AppContext, duoId: string) {
  const [world, placements, projects, wallet, inventory, duo] = await Promise.all([
    ctx.prisma.duoWorld.findUniqueOrThrow({ where: { duoId } }),
    ctx.prisma.worldPlacement.findMany({ where: { duoId }, orderBy: { createdAt: "asc" } }),
    ctx.prisma.worldProject.findMany({ where: { duoId } }),
    ctx.prisma.wallet.findUnique({ where: { duoId } }),
    ctx.prisma.inventoryItem.findMany({ where: { duoId } }),
    ctx.prisma.duo.findUniqueOrThrow({ where: { id: duoId } }),
  ]);
  return {
    world: { name: world.name, style: world.style, version: world.version, size: WORLD_SIZE },
    placements: placements.map((p) => ({ id: p.id, itemId: p.itemId, x: p.x, y: p.y, placedById: p.placedById })),
    projects: projects.map((p) => ({ id: p.id, itemId: p.itemId, x: p.x, y: p.y, contributors: p.contributors })),
    coins: wallet?.coins ?? 0,
    inventory: Object.fromEntries(inventory.map((i) => [i.itemId, i.quantity])),
    duoLevel: levelFromXp(duo.xp).level,
    catalog: WORLD_CATALOG,
  };
}

/** Debits coins & materials atomically. Conditional updates make concurrent spending safe. */
async function pay(tx: Tx, duoId: string, item: WorldCatalogItem, userId: string, key: string) {
  if (item.cost.coins > 0) {
    const r = await tx.wallet.updateMany({ where: { duoId, coins: { gte: item.cost.coins } }, data: { coins: { decrement: item.cost.coins } } });
    if (r.count !== 1) throw conflict("Pas assez d’étincelles.", "INSUFFICIENT_FUNDS");
    await tx.currencyTransaction.create({ data: { walletId: duoId, amount: -item.cost.coins, reason: `Construction : ${item.name}`, userId, idempotencyKey: key } });
  }
  for (const [mat, qty] of Object.entries(item.cost.materials ?? {})) {
    if (!qty) continue;
    const r = await tx.inventoryItem.updateMany({ where: { duoId, itemId: mat, quantity: { gte: qty } }, data: { quantity: { decrement: qty } } });
    if (r.count !== 1) throw conflict("Matériaux insuffisants.", "INSUFFICIENT_MATERIALS");
  }
}

async function bumpVersion(tx: Tx, duoId: string) {
  return tx.duoWorld.update({ where: { duoId }, data: { version: { increment: 1 } } });
}

export function worldRoutes(app: FastifyInstance, ctx: AppContext) {
  const emit = (duoId: string, by: string, change: string) => ctx.io.to(rooms.duo(duoId)).emit(ServerEvents.worldUpdated, { by, change });

  app.get("/api/world", async (req) => {
    const userId = requireUser(req);
    const duo = await requireDuo(ctx, userId);
    return loadWorld(ctx, duo.id);
  });

  /** Buy + place an item. Validation is entirely server-side. */
  app.post("/api/world/placements", async (req) => {
    const userId = requireUser(req);
    const duo = await requireDuo(ctx, userId);
    const input = parse(placeSchema, req.body);
    const item = getCatalogItem(input.itemId);
    if (!item) throw notFound("Objet inconnu.");
    if (item.project) throw badRequest("Ce bâtiment est un projet commun : utilisez la contribution à deux.");
    if (levelFromXp(duo.xp).level < item.minDuoLevel) throw badRequest(`Niveau de duo ${item.minDuoLevel} requis.`);

    await ctx.prisma.$transaction(async (tx) => {
      // Serialize world mutations of this duo (row lock on the world).
      await tx.$queryRaw`SELECT 1 FROM "DuoWorld" WHERE "duoId" = ${duo.id} FOR UPDATE`;
      const existing = await tx.worldPlacement.findMany({ where: { duoId: duo.id } });
      const projects = await tx.worldProject.findMany({ where: { duoId: duo.id } });
      if (item.unique && existing.some((p) => p.itemId === item.id)) throw conflict("Vous possédez déjà ce bâtiment.");
      const fit = canPlace([...existing, ...projects], item, input.x, input.y);
      if (!fit.ok) throw badRequest(fit.error);
      const placement = await tx.worldPlacement.create({ data: { duoId: duo.id, itemId: item.id, x: input.x, y: input.y, placedById: userId } });
      await pay(tx, duo.id, item, userId, `place:${placement.id}`);
      await bumpVersion(tx, duo.id);
    });
    if (item.kind === "building") {
      await addLegacy(ctx, duo.id, "world", `Construction : ${item.name}`, "Un nouveau bâtiment sur votre île.");
      await unlockAchievements(ctx, duo.id);
      const partner = partnerOf(duo, userId);
      const me = duo.memberships.find((m) => m.userId === userId)?.user.displayName;
      if (partner) await ctx.notifier.notify(partner, "world", "Nouveau sur votre île", `${me} a construit : ${item.name}.`, "/world");
    }
    emit(duo.id, userId, "place");
    return loadWorld(ctx, duo.id);
  });

  app.patch<{ Params: { id: string } }>("/api/world/placements/:id", async (req) => {
    const userId = requireUser(req);
    const duo = await requireDuo(ctx, userId);
    const input = parse(moveSchema, req.body);
    await ctx.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "DuoWorld" WHERE "duoId" = ${duo.id} FOR UPDATE`;
      const p = await tx.worldPlacement.findFirst({ where: { id: req.params.id, duoId: duo.id } });
      if (!p) throw notFound("Objet introuvable.");
      const item = getCatalogItem(p.itemId)!;
      const others = await tx.worldPlacement.findMany({ where: { duoId: duo.id } });
      const projects = await tx.worldProject.findMany({ where: { duoId: duo.id } });
      const fit = canPlace([...others, ...projects], item, input.x, input.y, p.id);
      if (!fit.ok) throw badRequest(fit.error);
      await tx.worldPlacement.update({ where: { id: p.id }, data: { x: input.x, y: input.y } });
      await bumpVersion(tx, duo.id);
    });
    emit(duo.id, userId, "move");
    return loadWorld(ctx, duo.id);
  });

  /** Store an item: partial refund (50% of the coins). */
  app.delete<{ Params: { id: string } }>("/api/world/placements/:id", async (req) => {
    const userId = requireUser(req);
    const duo = await requireDuo(ctx, userId);
    await ctx.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "DuoWorld" WHERE "duoId" = ${duo.id} FOR UPDATE`;
      const p = await tx.worldPlacement.findFirst({ where: { id: req.params.id, duoId: duo.id } });
      if (!p) throw notFound("Objet introuvable.");
      const item = getCatalogItem(p.itemId)!;
      await tx.worldPlacement.delete({ where: { id: p.id } });
      const refund = Math.floor(item.cost.coins * REFUND_RATE);
      if (refund > 0) {
        await tx.wallet.update({ where: { duoId: duo.id }, data: { coins: { increment: refund } } });
        await tx.currencyTransaction.create({ data: { walletId: duo.id, amount: refund, reason: `Rangement : ${item.name}`, userId, idempotencyKey: `remove:${p.id}` } });
      }
      await bumpVersion(tx, duo.id);
    });
    emit(duo.id, userId, "remove");
    return loadWorld(ctx, duo.id);
  });

  /**
   * Joint projects (e.g. the Observatory): the first member reserves the spot and contributes,
   * the second member's contribution pays the cost and builds it. Both are required.
   */
  app.post("/api/world/projects", async (req) => {
    const userId = requireUser(req);
    const duo = await requireDuo(ctx, userId);
    const input = parse(placeSchema, req.body);
    const item = getCatalogItem(input.itemId);
    if (!item?.project) throw badRequest("Ce n'est pas un projet commun.");
    if (levelFromXp(duo.xp).level < item.minDuoLevel) throw badRequest(`Niveau de duo ${item.minDuoLevel} requis.`);
    const partner = partnerOf(duo, userId);
    let built = false;
    await ctx.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "DuoWorld" WHERE "duoId" = ${duo.id} FOR UPDATE`;
      const placements = await tx.worldPlacement.findMany({ where: { duoId: duo.id } });
      if (placements.some((p) => p.itemId === item.id)) throw conflict("Ce projet est déjà construit.");
      const project = await tx.worldProject.findUnique({ where: { duoId_itemId: { duoId: duo.id, itemId: item.id } } });
      if (!project) {
        const projects = await tx.worldProject.findMany({ where: { duoId: duo.id } });
        const fit = canPlace([...placements, ...projects], item, input.x, input.y);
        if (!fit.ok) throw badRequest(fit.error);
        await tx.worldProject.create({ data: { duoId: duo.id, itemId: item.id, x: input.x, y: input.y, contributors: [userId] } });
      } else {
        if (project.contributors.includes(userId)) throw conflict("Tu as déjà contribué : ton ou ta partenaire doit valider à son tour.");
        await tx.worldPlacement.create({ data: { duoId: duo.id, itemId: item.id, x: project.x, y: project.y, placedById: userId } });
        await pay(tx, duo.id, item, userId, `project:${project.id}`);
        await tx.worldProject.delete({ where: { id: project.id } });
        built = true;
      }
      await bumpVersion(tx, duo.id);
    });
    if (built) {
      await addLegacy(ctx, duo.id, "world", `Projet commun achevé : ${item.name}`, "Construit grâce aux ressources des quatre univers.");
      await unlockAchievements(ctx, duo.id);
    } else if (partner) {
      await ctx.notifier.notify(partner, "world", "Projet commun lancé", `Votre ${item.name} attend ta contribution.`, "/world");
    }
    emit(duo.id, userId, built ? "project-built" : "project-started");
    return loadWorld(ctx, duo.id);
  });

  app.delete<{ Params: { id: string } }>("/api/world/projects/:id", async (req) => {
    const userId = requireUser(req);
    const duo = await requireDuo(ctx, userId);
    const r = await ctx.prisma.worldProject.deleteMany({ where: { id: req.params.id, duoId: duo.id } });
    if (!r.count) throw notFound("Projet introuvable.");
    emit(duo.id, userId, "project-cancelled");
    return loadWorld(ctx, duo.id);
  });

  app.patch("/api/world", async (req) => {
    const userId = requireUser(req);
    const duo = await requireDuo(ctx, userId);
    const data = parse(z.object({ name: z.string().trim().min(2).max(40).optional(), style: z.enum(["lagoon", "sunset", "aurora"]).optional() }), req.body);
    await ctx.prisma.duoWorld.update({ where: { duoId: duo.id }, data: { ...data, version: { increment: 1 } } });
    emit(duo.id, userId, "style");
    return loadWorld(ctx, duo.id);
  });
}
