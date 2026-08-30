import type { ContentCatalog, PickupPlacement } from "../content/load";
import type { Facing, QuestObjective } from "../content/schema";
import { applyQuestEvent, activeObjectiveForNpc, getActiveObjective } from "./questRules";
import { SaveStore } from "./save";

export interface PlayerState {
  mapId: string;
  tileX: number;
  tileY: number;
  facing: Facing;
}

export interface QuestProgress {
  status: "active" | "completed";
  objectiveIndex: number;
  progress: number;
}

export interface GameState {
  schemaVersion: 1;
  contentVersion: string;
  player: PlayerState;
  inventory: Record<string, number>;
  quests: Record<string, QuestProgress>;
  flags: Record<string, boolean>;
  collectedPickups: string[];
  visitedTriggers: string[];
}

export function createInitialState(catalog: ContentCatalog): GameState {
  const startMap = catalog.maps[catalog.manifest.start.mapId];
  const start = startMap?.spawns[catalog.manifest.start.spawnId];
  if (!startMap || !start) {
    throw new Error("The validated content catalog has no usable starting spawn.");
  }

  const quests: Record<string, QuestProgress> = {};
  for (const quest of Object.values(catalog.quests)) {
    if (quest.autoStart) {
      quests[quest.id] = { status: "active", objectiveIndex: 0, progress: 0 };
    }
  }

  return {
    schemaVersion: 1,
    contentVersion: catalog.manifest.contentVersion,
    player: {
      mapId: startMap.id,
      tileX: start.tileX,
      tileY: start.tileY,
      facing: "down",
    },
    inventory: {},
    quests,
    flags: {},
    collectedPickups: [],
    visitedTriggers: [],
  };
}

function pickupSaveId(mapId: string, instanceId: string): string {
  return `${mapId}:${instanceId}`;
}

export class GameSession {
  private currentState: GameState;

  constructor(
    readonly catalog: ContentCatalog,
    private readonly saveStore: SaveStore,
  ) {
    this.currentState = saveStore.load(catalog) ?? createInitialState(catalog);
    this.addNewAutoStartQuests();
  }

  get state(): Readonly<GameState> {
    return this.currentState;
  }

  face(facing: Facing): void {
    if (this.currentState.player.facing === facing) return;
    this.currentState = {
      ...this.currentState,
      player: { ...this.currentState.player, facing },
    };
  }

  movePlayer(tileX: number, tileY: number, facing: Facing): void {
    this.currentState = {
      ...this.currentState,
      player: { ...this.currentState.player, tileX, tileY, facing },
    };
    this.persist();
  }

  enterMap(mapId: string, spawnId: string): void {
    const map = this.catalog.maps[mapId];
    const spawn = map?.spawns[spawnId];
    if (!map || !spawn) throw new Error(`Invalid transition destination ${mapId}.${spawnId}.`);
    this.currentState = {
      ...this.currentState,
      player: {
        mapId,
        tileX: spawn.tileX,
        tileY: spawn.tileY,
        facing: this.currentState.player.facing,
      },
    };
    this.persist();
  }

  visitTrigger(triggerId: string): boolean {
    if (this.currentState.visitedTriggers.includes(triggerId)) return false;
    this.currentState = {
      ...this.currentState,
      visitedTriggers: [...this.currentState.visitedTriggers, triggerId],
    };
    this.currentState = applyQuestEvent(this.currentState, this.catalog, {
      type: "triggerVisited",
      triggerId,
    });
    this.persist();
    return true;
  }

  isPickupCollected(mapId: string, instanceId: string): boolean {
    return this.currentState.collectedPickups.includes(pickupSaveId(mapId, instanceId));
  }

  collectPickup(mapId: string, pickup: PickupPlacement): boolean {
    const saveId = pickupSaveId(mapId, pickup.instanceId);
    if (this.currentState.collectedPickups.includes(saveId)) return false;

    this.currentState = {
      ...this.currentState,
      inventory: {
        ...this.currentState.inventory,
        [pickup.itemId]: (this.currentState.inventory[pickup.itemId] ?? 0) + pickup.quantity,
      },
      collectedPickups: [...this.currentState.collectedPickups, saveId],
    };
    this.currentState = applyQuestEvent(this.currentState, this.catalog, {
      type: "itemCollected",
      itemId: pickup.itemId,
      quantity: pickup.quantity,
    });
    this.persist();
    return true;
  }

  interactWithNpc(npcId: string): { delivered: boolean } {
    const active = activeObjectiveForNpc(this.currentState, this.catalog, npcId);
    if (active?.objective.type === "deliver") {
      const objective = active.objective;
      const available = this.currentState.inventory[objective.itemId] ?? 0;
      if (available >= objective.quantity) {
        const inventory = { ...this.currentState.inventory };
        if (objective.consume) {
          const remaining = available - objective.quantity;
          if (remaining > 0) inventory[objective.itemId] = remaining;
          else delete inventory[objective.itemId];
        }
        this.currentState = { ...this.currentState, inventory };
        this.currentState = applyQuestEvent(this.currentState, this.catalog, {
          type: "itemDelivered",
          npcId,
          itemId: objective.itemId,
          quantity: objective.quantity,
        });
        this.persist();
        return { delivered: true };
      }
    }

    const before = this.currentState;
    this.currentState = applyQuestEvent(this.currentState, this.catalog, {
      type: "npcTalked",
      npcId,
    });
    if (before !== this.currentState) this.persist();
    return { delivered: false };
  }

  getCurrentObjective(): { title: string; objective: QuestObjective; progress: number } | null {
    const active = getActiveObjective(this.currentState, this.catalog);
    if (!active) return null;
    return { title: active.quest.title, objective: active.objective, progress: active.progress.progress };
  }

  clearSave(): void {
    this.saveStore.clear();
  }

  private addNewAutoStartQuests(): void {
    const quests = { ...this.currentState.quests };
    let changed = false;
    for (const quest of Object.values(this.catalog.quests)) {
      if (quest.autoStart && !quests[quest.id]) {
        quests[quest.id] = { status: "active", objectiveIndex: 0, progress: 0 };
        changed = true;
      }
    }
    if (changed) {
      this.currentState = { ...this.currentState, quests };
      this.persist();
    }
  }

  private persist(): void {
    this.saveStore.save(this.currentState);
  }
}
