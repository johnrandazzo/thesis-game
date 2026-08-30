import { describe, expect, it } from "vitest";
import { createInitialState } from "../src/state/gameState";
import { applyQuestEvent } from "../src/state/questRules";
import { loadTestCatalog } from "./loadTestCatalog";

describe("quest progression", () => {
  it("advances through talk, visit, collect, and deliver events", async () => {
    const catalog = await loadTestCatalog();
    let state = createInitialState(catalog);

    state = applyQuestEvent(state, catalog, { type: "npcTalked", npcId: "gardener" });
    expect(state.quests.herb_errand?.objectiveIndex).toBe(1);

    state = applyQuestEvent(state, catalog, {
      type: "triggerVisited",
      triggerId: "grove.clearing",
    });
    expect(state.quests.herb_errand?.objectiveIndex).toBe(2);

    state = applyQuestEvent(state, catalog, {
      type: "itemCollected",
      itemId: "moonleaf",
      quantity: 1,
    });
    expect(state.quests.herb_errand?.objectiveIndex).toBe(3);

    state = applyQuestEvent(state, catalog, {
      type: "itemDelivered",
      npcId: "gardener",
      itemId: "moonleaf",
      quantity: 1,
    });
    expect(state.quests.herb_errand?.status).toBe("completed");
  });

  it("ignores out-of-order events", async () => {
    const catalog = await loadTestCatalog();
    const initial = createInitialState(catalog);
    const next = applyQuestEvent(initial, catalog, {
      type: "itemCollected",
      itemId: "moonleaf",
      quantity: 1,
    });

    expect(next).toBe(initial);
    expect(next.quests.herb_errand?.objectiveIndex).toBe(0);
  });
});
