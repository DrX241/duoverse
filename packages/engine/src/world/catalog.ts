import type { MaterialId } from "../sdk/types";

/**
 * Duo World catalog — what a duo can build or place on its island.
 * Costs are paid from the shared duo wallet (étincelles) and shared materials.
 * Some "project" buildings require materials from several universes, which is
 * how the platform connects universes together (PRODUCT_SPEC §9).
 */

export type WorldItemKind = "building" | "decoration" | "nature";

export interface WorldCatalogItem {
  id: string;
  name: string;
  kind: WorldItemKind;
  description: string;
  /** Footprint in tiles (square). */
  size: 1 | 2;
  cost: { coins: number; materials?: Partial<Record<MaterialId, number>> };
  /** Required duo level. */
  minDuoLevel: number;
  /** Emoji glyph used by the MVP renderer (illustrations are planned, see ROADMAP). */
  glyph: string;
  /** Max number of copies per world (undefined = unlimited). */
  unique?: boolean;
  /** Joint project: both members must contribute before it is built. */
  project?: boolean;
}

export const MATERIALS: Record<MaterialId, { name: string; source: string; glyph: string }> = {
  chrono_shard: { name: "Éclat temporel", source: "Paradoxe", glyph: "⏳" },
  strategy_seal: { name: "Sceau stratégique", source: "Guerre des cœurs", glyph: "🛡️" },
  arena_token: { name: "Jeton d'arène", source: "L'Arène", glyph: "🏅" },
  clue_fragment: { name: "Fragment d'indice", source: "Vie secrète", glyph: "🔎" },
};

export const WORLD_CATALOG: WorldCatalogItem[] = [
  { id: "tree", name: "Arbre", kind: "nature", description: "Un arbre qui pousse sur l'île.", size: 1, cost: { coins: 10 }, minDuoLevel: 1, glyph: "🌳" },
  { id: "pine", name: "Pin", kind: "nature", description: "Un grand pin.", size: 1, cost: { coins: 10 }, minDuoLevel: 1, glyph: "🌲" },
  { id: "flowers", name: "Parterre de fleurs", kind: "nature", description: "Des couleurs partout.", size: 1, cost: { coins: 15 }, minDuoLevel: 1, glyph: "🌷" },
  { id: "rock", name: "Rocher", kind: "nature", description: "Solide comme votre duo.", size: 1, cost: { coins: 5 }, minDuoLevel: 1, glyph: "🪨" },
  { id: "lamp", name: "Lampadaire", kind: "decoration", description: "Éclaire les soirées.", size: 1, cost: { coins: 20 }, minDuoLevel: 1, glyph: "🏮" },
  { id: "bench", name: "Banc", kind: "decoration", description: "Pour regarder le coucher de soleil.", size: 1, cost: { coins: 25 }, minDuoLevel: 1, glyph: "🪑" },
  { id: "fountain", name: "Fontaine", kind: "decoration", description: "Une fontaine apaisante.", size: 1, cost: { coins: 60 }, minDuoLevel: 2, glyph: "⛲" },
  { id: "house", name: "Maison", kind: "building", description: "Votre maison commune, personnalisable.", size: 2, cost: { coins: 100 }, minDuoLevel: 1, glyph: "🏠", unique: true },
  { id: "garden", name: "Jardin", kind: "building", description: "Un potager partagé.", size: 2, cost: { coins: 80 }, minDuoLevel: 2, glyph: "🪴" },
  { id: "arcade", name: "Salle de jeux", kind: "building", description: "Débloque l'affichage de vos records.", size: 2, cost: { coins: 150, materials: { arena_token: 2 } }, minDuoLevel: 2, glyph: "🕹️", unique: true },
  { id: "trophy-hall", name: "Salle des trophées", kind: "building", description: "Expose vos trophées de duo.", size: 2, cost: { coins: 200, materials: { strategy_seal: 2 } }, minDuoLevel: 3, glyph: "🏆", unique: true },
  { id: "library", name: "Bibliothèque", kind: "building", description: "Conserve les enquêtes résolues.", size: 2, cost: { coins: 180, materials: { clue_fragment: 2 } }, minDuoLevel: 3, glyph: "📚", unique: true },
  { id: "museum", name: "Musée des aventures", kind: "building", description: "Les souvenirs de vos parties.", size: 2, cost: { coins: 220, materials: { chrono_shard: 2 } }, minDuoLevel: 3, glyph: "🏛️", unique: true },
  { id: "port", name: "Port", kind: "building", description: "Prépare l'exploration de nouvelles îles.", size: 2, cost: { coins: 300 }, minDuoLevel: 4, glyph: "⚓", unique: true },
  {
    id: "observatory",
    name: "Observatoire",
    kind: "building",
    description: "Projet commun : demande des ressources des quatre univers et la contribution des deux partenaires.",
    size: 2,
    cost: { coins: 400, materials: { chrono_shard: 2, strategy_seal: 2, arena_token: 2, clue_fragment: 2 } },
    minDuoLevel: 4,
    glyph: "🔭",
    unique: true,
    project: true,
  },
];

export const WORLD_SIZE = { w: 12, h: 9 } as const;

export function getCatalogItem(id: string) {
  return WORLD_CATALOG.find((i) => i.id === id);
}

/** Island shape: true if the tile is land. Deterministic so client and server agree. */
export function isLand(x: number, y: number): boolean {
  const cx = (WORLD_SIZE.w - 1) / 2;
  const cy = (WORLD_SIZE.h - 1) / 2;
  const dx = (x - cx) / (WORLD_SIZE.w / 2);
  const dy = (y - cy) / (WORLD_SIZE.h / 2);
  return dx * dx + dy * dy <= 0.92;
}

export interface Placement {
  itemId: string;
  x: number;
  y: number;
}

/** Validates that an item fits on land, inside the map, without overlap. */
export function canPlace(
  placements: (Placement & { id?: string })[],
  item: WorldCatalogItem,
  x: number,
  y: number,
  ignoreId?: string,
): { ok: true } | { ok: false; error: string } {
  for (let dy = 0; dy < item.size; dy++)
    for (let dx = 0; dx < item.size; dx++) {
      const tx = x + dx;
      const ty = y + dy;
      if (tx < 0 || ty < 0 || tx >= WORLD_SIZE.w || ty >= WORLD_SIZE.h || !isLand(tx, ty))
        return { ok: false, error: "Emplacement hors de l'île." };
      for (const p of placements) {
        if (ignoreId && p.id === ignoreId) continue;
        const other = getCatalogItem(p.itemId);
        if (!other) continue;
        if (tx >= p.x && tx < p.x + other.size && ty >= p.y && ty < p.y + other.size)
          return { ok: false, error: "Emplacement déjà occupé." };
      }
    }
  return { ok: true };
}
