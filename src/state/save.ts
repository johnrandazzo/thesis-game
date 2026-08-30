import { z } from "zod";
import type { ContentCatalog } from "../content/load";
import { tileKey } from "../content/load";
import { facingSchema } from "../content/schema";
import type { GameState } from "./gameState";

const questProgressSchema = z.object({
  status: z.enum(["active", "completed"]),
  objectiveIndex: z.number().int().nonnegative(),
  progress: z.number().int().nonnegative(),
});

export const gameStateSchema = z.object({
  schemaVersion: z.literal(1),
  contentVersion: z.string(),
  player: z.object({
    mapId: z.string(),
    tileX: z.number().int(),
    tileY: z.number().int(),
    facing: facingSchema,
  }),
  inventory: z.record(z.string(), z.number().int().nonnegative()),
  quests: z.record(z.string(), questProgressSchema),
  flags: z.record(z.string(), z.boolean()),
  collectedPickups: z.array(z.string()),
  visitedTriggers: z.array(z.string()),
});

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class SaveStore {
  constructor(
    private readonly storage: StorageLike,
    private readonly key = "grovebound.save.v1",
  ) {}

  load(catalog: ContentCatalog): GameState | null {
    try {
      const raw = this.storage.getItem(this.key);
      if (!raw) return null;
      const state = gameStateSchema.parse(JSON.parse(raw));
      if (!this.isCompatible(state, catalog)) return null;
      return state;
    } catch {
      return null;
    }
  }

  save(state: Readonly<GameState>): void {
    this.storage.setItem(this.key, JSON.stringify(state));
  }

  clear(): void {
    this.storage.removeItem(this.key);
  }

  private isCompatible(state: GameState, catalog: ContentCatalog): boolean {
    if (state.contentVersion !== catalog.manifest.contentVersion) return false;
    const map = catalog.maps[state.player.mapId];
    if (!map) return false;
    const { tileX, tileY } = state.player;
    if (tileX < 0 || tileY < 0 || tileX >= map.width || tileY >= map.height) return false;
    if (map.blockedTiles.has(tileKey(tileX, tileY))) return false;

    for (const [itemId, quantity] of Object.entries(state.inventory)) {
      if (!catalog.items[itemId] || quantity < 0) return false;
    }
    for (const [questId, progress] of Object.entries(state.quests)) {
      const quest = catalog.quests[questId];
      if (!quest || progress.objectiveIndex > quest.objectives.length) return false;
      if (progress.status === "active" && progress.objectiveIndex >= quest.objectives.length) return false;
    }
    return true;
  }
}
