import type { ContentCatalog } from "../content/load";
import type { QuestDefinition, QuestObjective } from "../content/schema";
import type { GameState, QuestProgress } from "./gameState";

export type QuestEvent =
  | { type: "npcTalked"; npcId: string }
  | { type: "triggerVisited"; triggerId: string }
  | { type: "itemCollected"; itemId: string; quantity: number }
  | { type: "itemDelivered"; npcId: string; itemId: string; quantity: number };

export interface ActiveObjective {
  quest: QuestDefinition;
  objective: QuestObjective;
  progress: QuestProgress;
}

export function getQuestStatus(
  state: Readonly<GameState>,
  questId: string,
): "notStarted" | "active" | "completed" {
  return state.quests[questId]?.status ?? "notStarted";
}

export function getActiveObjective(
  state: Readonly<GameState>,
  catalog: ContentCatalog,
): ActiveObjective | null {
  for (const quest of Object.values(catalog.quests)) {
    const progress = state.quests[quest.id];
    if (!progress || progress.status !== "active") continue;
    const objective = quest.objectives[progress.objectiveIndex];
    if (objective) return { quest, objective, progress };
  }
  return null;
}

export function activeObjectiveForNpc(
  state: Readonly<GameState>,
  catalog: ContentCatalog,
  npcId: string,
): ActiveObjective | null {
  const active = getActiveObjective(state, catalog);
  if (!active) return null;
  const { objective } = active;
  if ((objective.type === "talk" || objective.type === "deliver") && objective.npcId === npcId) {
    return active;
  }
  return null;
}

function eventMatches(objective: QuestObjective, event: QuestEvent): boolean {
  switch (objective.type) {
    case "talk":
      return event.type === "npcTalked" && event.npcId === objective.npcId;
    case "visit":
      return event.type === "triggerVisited" && event.triggerId === objective.triggerId;
    case "collect":
      return event.type === "itemCollected" && event.itemId === objective.itemId;
    case "deliver":
      return (
        event.type === "itemDelivered" &&
        event.npcId === objective.npcId &&
        event.itemId === objective.itemId &&
        event.quantity >= objective.quantity
      );
  }
}

function nextProgress(
  quest: QuestDefinition,
  progress: QuestProgress,
  objective: QuestObjective,
  event: QuestEvent,
): QuestProgress {
  if (objective.type === "collect" && event.type === "itemCollected") {
    const collected = progress.progress + event.quantity;
    if (collected < objective.quantity) return { ...progress, progress: collected };
  }

  const objectiveIndex = progress.objectiveIndex + 1;
  if (objectiveIndex >= quest.objectives.length) {
    return { status: "completed", objectiveIndex, progress: 0 };
  }
  return { status: "active", objectiveIndex, progress: 0 };
}

export function applyQuestEvent(
  state: Readonly<GameState>,
  catalog: ContentCatalog,
  event: QuestEvent,
): GameState {
  let quests: Record<string, QuestProgress> | undefined;

  for (const quest of Object.values(catalog.quests)) {
    const progress = state.quests[quest.id];
    if (!progress || progress.status !== "active") continue;
    const objective = quest.objectives[progress.objectiveIndex];
    if (!objective || !eventMatches(objective, event)) continue;
    quests ??= { ...state.quests };
    quests[quest.id] = nextProgress(quest, progress, objective, event);
  }

  return quests ? { ...state, quests } : (state as GameState);
}
