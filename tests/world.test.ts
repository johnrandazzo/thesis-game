import { describe, expect, it } from "vitest";
import { tileKey, type GameMapDefinition, type TilePosition } from "../src/content/load";
import { loadTestCatalog } from "./loadTestCatalog";

const CARDINAL_STEPS = [
  { x: 0, y: -1 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 1, y: 0 },
] as const;

function isReachable(map: GameMapDefinition, from: TilePosition, to: TilePosition): boolean {
  const occupied = new Set(map.npcs.map((npc) => tileKey(npc.tileX, npc.tileY)));
  const visited = new Set([tileKey(from.tileX, from.tileY)]);
  const pending = [from];

  while (pending.length > 0) {
    const current = pending.shift();
    if (!current) break;
    if (current.tileX === to.tileX && current.tileY === to.tileY) return true;
    for (const step of CARDINAL_STEPS) {
      const next = { tileX: current.tileX + step.x, tileY: current.tileY + step.y };
      const key = tileKey(next.tileX, next.tileY);
      if (
        next.tileX < 0 ||
        next.tileY < 0 ||
        next.tileX >= map.width ||
        next.tileY >= map.height ||
        map.blockedTiles.has(key) ||
        occupied.has(key) ||
        visited.has(key)
      ) {
        continue;
      }
      visited.add(key);
      pending.push(next);
    }
  }
  return false;
}

describe("world layout", () => {
  it("keeps the full herb errand route reachable", async () => {
    const catalog = await loadTestCatalog();
    const village = catalog.maps.village;
    const grove = catalog.maps.grove;
    expect(village).toBeDefined();
    expect(grove).toBeDefined();
    if (!village || !grove) return;

    const home = village.spawns.home;
    const villagePortal = village.portals[0];
    const groveSpawn = grove.spawns.from_village;
    const clearing = grove.visits.find((visit) => visit.triggerId === "grove.clearing");
    const herb = grove.pickups.find((pickup) => pickup.itemId === "moonleaf");
    const grovePortal = grove.portals[0];
    expect(home && villagePortal && groveSpawn && clearing && herb && grovePortal).toBeTruthy();
    if (!home || !villagePortal || !groveSpawn || !clearing || !herb || !grovePortal) return;

    expect(isReachable(village, home, villagePortal)).toBe(true);
    expect(isReachable(grove, groveSpawn, clearing)).toBe(true);
    expect(isReachable(grove, clearing, herb)).toBe(true);
    expect(isReachable(grove, herb, grovePortal)).toBe(true);
  });
});
