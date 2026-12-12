import type { AnyGameDefinition, GameManifest } from "./sdk/types";
import { colorClash } from "./games/color-clash";
import { blindAndGuide } from "./games/blind-and-guide";
import { hiddenOrders } from "./games/hidden-orders";
import { detectiveAgency } from "./games/detective-agency";

/**
 * The game catalog. Adding a game = writing a module under src/games/<id>
 * and adding it to this list. Nothing else in the platform needs to change
 * (the server syncs manifests into the DB catalog at startup, the web app
 * reads manifests for the catalog UI and needs one React board component).
 */
const GAMES: AnyGameDefinition[] = [blindAndGuide, hiddenOrders, colorClash, detectiveAgency];

const byId = new Map(GAMES.map((g) => [g.manifest.id, g]));

export function getGame(id: string): AnyGameDefinition | undefined {
  return byId.get(id);
}

export function listGames(): AnyGameDefinition[] {
  return GAMES;
}

export function listManifests(): GameManifest[] {
  return GAMES.map((g) => g.manifest);
}
