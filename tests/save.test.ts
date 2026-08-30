import { describe, expect, it } from "vitest";
import { createInitialState, GameSession } from "../src/state/gameState";
import { SaveStore, type StorageLike } from "../src/state/save";
import { loadTestCatalog } from "./loadTestCatalog";

class MemoryStorage implements StorageLike {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

describe("save state", () => {
  it("round-trips a compatible versioned save", async () => {
    const catalog = await loadTestCatalog();
    const store = new SaveStore(new MemoryStorage(), "test-save");
    const state = {
      ...createInitialState(catalog),
      inventory: { moonleaf: 1 },
      collectedPickups: ["grove:moonleaf_01"],
    };

    store.save(state);
    expect(store.load(catalog)).toEqual(state);
  });

  it("rejects a save from different content", async () => {
    const catalog = await loadTestCatalog();
    const store = new SaveStore(new MemoryStorage(), "test-save");
    const state = { ...createInitialState(catalog), contentVersion: "older-content" };

    store.save(state);
    expect(store.load(catalog)).toBeNull();
  });

  it("persists the complete herb errand across a fresh session", async () => {
    const catalog = await loadTestCatalog();
    const storage = new MemoryStorage();
    const firstSession = new GameSession(catalog, new SaveStore(storage, "test-save"));
    const herb = catalog.maps.grove?.pickups[0];
    expect(herb).toBeDefined();
    if (!herb) return;

    firstSession.interactWithNpc("gardener");
    firstSession.enterMap("grove", "from_village");
    firstSession.visitTrigger("grove.clearing");
    firstSession.collectPickup("grove", herb);
    firstSession.enterMap("village", "from_grove");
    expect(firstSession.interactWithNpc("gardener").delivered).toBe(true);
    expect(firstSession.state.inventory.moonleaf).toBeUndefined();
    expect(firstSession.state.quests.herb_errand?.status).toBe("completed");

    const resumedSession = new GameSession(catalog, new SaveStore(storage, "test-save"));
    expect(resumedSession.state.player.mapId).toBe("village");
    expect(resumedSession.state.quests.herb_errand?.status).toBe("completed");
    expect(resumedSession.isPickupCollected("grove", herb.instanceId)).toBe(true);
  });
});
