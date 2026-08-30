import type { ContentCatalog } from "../content/load";
import type { InteractionCondition, NpcDefinition } from "../content/schema";
import type { GameState } from "../state/gameState";
import { getQuestStatus } from "../state/questRules";

function conditionMatches(
  condition: InteractionCondition,
  state: Readonly<GameState>,
  catalog: ContentCatalog,
): boolean {
  switch (condition.type) {
    case "objectiveActive": {
      const progress = state.quests[condition.questId];
      const quest = catalog.quests[condition.questId];
      return (
        progress?.status === "active" &&
        quest?.objectives[progress.objectiveIndex]?.id === condition.objectiveId
      );
    }
    case "questStatus":
      return getQuestStatus(state, condition.questId) === condition.status;
    case "hasItem":
      return (state.inventory[condition.itemId] ?? 0) >= condition.quantity;
    case "flag":
      return (state.flags[condition.flagId] ?? false) === condition.value;
  }
}

export function resolveNpcDialogue(
  npc: NpcDefinition,
  state: Readonly<GameState>,
  catalog: ContentCatalog,
): string {
  const interaction = npc.interactions.find((candidate) =>
    (candidate.when ?? []).every((condition) => conditionMatches(condition, state, catalog)),
  );
  if (!interaction) throw new Error(`NPC "${npc.id}" has no matching dialogue interaction.`);
  return interaction.dialogueId;
}
