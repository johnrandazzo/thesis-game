import { describe, expect, it } from "vitest";
import { loadTestCatalog } from "./loadTestCatalog";

describe("declarative content", () => {
  it("loads with valid cross-references and map conventions", async () => {
    const catalog = await loadTestCatalog();

    expect(Object.keys(catalog.maps)).toEqual(["village", "grove"]);
    expect(catalog.maps.village?.spawns.home).toEqual({ tileX: 2, tileY: 5 });
    expect(catalog.maps.grove?.pickups[0]?.itemId).toBe("moonleaf");
    expect(catalog.quests.herb_errand?.objectives.map((objective) => objective.type)).toEqual([
      "talk",
      "visit",
      "collect",
      "deliver",
    ]);
  });
});
