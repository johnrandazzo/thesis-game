import {
  dialoguesFileSchema,
  itemsFileSchema,
  manifestSchema,
  npcsFileSchema,
  questsFileSchema,
  tiledMapSchema,
  type DialogueDefinition,
  type Facing,
  type ItemDefinition,
  type Manifest,
  type NpcDefinition,
  type QuestDefinition,
  type TiledLayer,
  type TiledMap,
  type TiledObject,
} from "./schema";

export interface TilePosition {
  tileX: number;
  tileY: number;
}

export interface NpcPlacement extends TilePosition {
  instanceId: string;
  npcId: string;
  facing: Facing;
}

export interface PickupPlacement extends TilePosition {
  instanceId: string;
  itemId: string;
  quantity: number;
}

export interface PortalPlacement extends TilePosition {
  instanceId: string;
  targetMapId: string;
  targetSpawnId: string;
}

export interface VisitPlacement extends TilePosition {
  triggerId: string;
}

export interface GameMapDefinition {
  id: string;
  url: string;
  displayName: string;
  width: number;
  height: number;
  tileWidth: number;
  tileHeight: number;
  blockedTiles: ReadonlySet<string>;
  spawns: Readonly<Record<string, TilePosition>>;
  npcs: readonly NpcPlacement[];
  pickups: readonly PickupPlacement[];
  portals: readonly PortalPlacement[];
  visits: readonly VisitPlacement[];
  raw: TiledMap;
}

export interface ResolvedImageAsset {
  id: string;
  url: string;
}

export interface ResolvedTilesetAsset extends ResolvedImageAsset {
  tileWidth: number;
  tileHeight: number;
}

export interface ContentCatalog {
  manifest: Manifest;
  manifestUrl: string;
  assets: {
    images: readonly ResolvedImageAsset[];
    tilesets: readonly ResolvedTilesetAsset[];
  };
  maps: Readonly<Record<string, GameMapDefinition>>;
  items: Readonly<Record<string, ItemDefinition>>;
  npcs: Readonly<Record<string, NpcDefinition>>;
  quests: Readonly<Record<string, QuestDefinition>>;
  dialogues: Readonly<Record<string, DialogueDefinition>>;
}

export interface RawContentBundle {
  manifest: unknown;
  items: unknown;
  npcs: unknown;
  quests: unknown;
  dialogues: readonly unknown[];
  maps: Readonly<Record<string, unknown>>;
}

export class ContentValidationError extends Error {
  constructor(public readonly problems: readonly string[]) {
    super(`Content validation failed:\n${problems.map((problem) => `• ${problem}`).join("\n")}`);
    this.name = "ContentValidationError";
  }
}

function keyOf(tileX: number, tileY: number): string {
  return `${tileX},${tileY}`;
}

function propertyValue(source: { properties?: TiledObject["properties"] }, name: string): unknown {
  return source.properties?.find((property) => property.name === name)?.value;
}

function stringProperty(source: TiledObject, name: string, problems: string[], context: string): string {
  const value = propertyValue(source, name);
  if (typeof value !== "string" || value.length === 0) {
    problems.push(`${context} needs a non-empty string property "${name}".`);
    return "invalid";
  }
  return value;
}

function objectClass(object: TiledObject): string {
  return object.class || object.type || "";
}

function tilePosition(
  object: TiledObject,
  map: TiledMap,
  problems: string[],
  context: string,
): TilePosition {
  if (object.x % map.tilewidth !== 0 || object.y % map.tileheight !== 0) {
    problems.push(`${context} is not aligned to the ${map.tilewidth}×${map.tileheight} tile grid.`);
  }

  const tileX = object.x / map.tilewidth;
  const tileY = object.y / map.tileheight;
  if (!Number.isInteger(tileX) || !Number.isInteger(tileY)) {
    return { tileX: Math.floor(tileX), tileY: Math.floor(tileY) };
  }
  if (tileX < 0 || tileY < 0 || tileX >= map.width || tileY >= map.height) {
    problems.push(`${context} is outside the map bounds.`);
  }
  return { tileX, tileY };
}

function layerRole(layer: TiledLayer): unknown {
  return propertyValue(layer, "role");
}

function mapProperty(map: TiledMap, name: string): unknown {
  return map.properties?.find((property) => property.name === name)?.value;
}

function uniqueRecord<T extends { id: string }>(
  entries: readonly T[],
  label: string,
  problems: string[],
): Record<string, T> {
  const result: Record<string, T> = {};
  for (const entry of entries) {
    if (result[entry.id]) {
      problems.push(`Duplicate ${label} ID "${entry.id}".`);
    }
    result[entry.id] = entry;
  }
  return result;
}

function parseGameMap(
  id: string,
  url: string,
  rawValue: unknown,
  manifest: Manifest,
  problems: string[],
): GameMapDefinition {
  const map = tiledMapSchema.parse(rawValue);
  const context = `Map "${id}"`;

  if (map.tilewidth !== manifest.tileSize || map.tileheight !== manifest.tileSize) {
    problems.push(
      `${context} uses ${map.tilewidth}×${map.tileheight} tiles; the manifest requires ${manifest.tileSize}×${manifest.tileSize}.`,
    );
  }

  for (const tileset of map.tilesets) {
    if (tileset.source) {
      problems.push(`${context} uses external tileset "${tileset.source}"; embed tilesets in the TMJ export.`);
    }
    if (!tileset.name || !manifest.assets.tilesets.some((asset) => asset.id === tileset.name)) {
      problems.push(`${context} references unknown tileset "${tileset.name ?? "unnamed"}".`);
    }
  }

  const collisionLayer = map.layers.find(
    (layer) => layer.type === "tilelayer" && (layer.name === "collision" || layerRole(layer) === "collision"),
  );
  const blockedTiles = new Set<string>();
  if (!collisionLayer?.data) {
    problems.push(`${context} needs a tile layer with role "collision".`);
  } else if (collisionLayer.data.length !== map.width * map.height) {
    problems.push(`${context}'s collision layer has the wrong number of cells.`);
  } else {
    collisionLayer.data.forEach((tileId, index) => {
      if (tileId > 0) {
        blockedTiles.add(keyOf(index % map.width, Math.floor(index / map.width)));
      }
    });
  }

  const spawns: Record<string, TilePosition> = {};
  const npcs: NpcPlacement[] = [];
  const pickups: PickupPlacement[] = [];
  const portals: PortalPlacement[] = [];
  const visits: VisitPlacement[] = [];
  const persistentIds = new Set<string>();

  const objects = map.layers
    .filter((layer) => layer.type === "objectgroup")
    .flatMap((layer) => layer.objects ?? []);

  for (const object of objects) {
    const role = objectClass(object);
    if (!role) continue;
    const objectContext = `${context} ${role} "${object.name || object.id}"`;
    const position = tilePosition(object, map, problems, objectContext);

    if (role === "spawn") {
      if (!object.name) {
        problems.push(`${objectContext} needs a stable name used as its spawn ID.`);
      } else if (spawns[object.name]) {
        problems.push(`${context} has duplicate spawn ID "${object.name}".`);
      } else {
        spawns[object.name] = position;
      }
      continue;
    }

    if (!object.name) {
      problems.push(`${objectContext} needs a stable name.`);
      continue;
    }
    if (persistentIds.has(object.name)) {
      problems.push(`${context} has duplicate placed-object ID "${object.name}".`);
    }
    persistentIds.add(object.name);

    if (role === "npc") {
      const facingValue = propertyValue(object, "facing");
      const facing: Facing =
        facingValue === "up" || facingValue === "down" || facingValue === "left" || facingValue === "right"
          ? facingValue
          : "down";
      if (facingValue !== undefined && facing === "down" && facingValue !== "down") {
        problems.push(`${objectContext} has invalid facing "${String(facingValue)}".`);
      }
      npcs.push({
        ...position,
        instanceId: object.name,
        npcId: stringProperty(object, "npcId", problems, objectContext),
        facing,
      });
    } else if (role === "pickup") {
      const quantityValue = propertyValue(object, "quantity") ?? 1;
      const quantity = typeof quantityValue === "number" && Number.isInteger(quantityValue) && quantityValue > 0
        ? quantityValue
        : 1;
      if (quantity !== quantityValue) {
        problems.push(`${objectContext} needs a positive integer quantity.`);
      }
      pickups.push({
        ...position,
        instanceId: object.name,
        itemId: stringProperty(object, "itemId", problems, objectContext),
        quantity,
      });
    } else if (role === "portal") {
      portals.push({
        ...position,
        instanceId: object.name,
        targetMapId: stringProperty(object, "targetMapId", problems, objectContext),
        targetSpawnId: stringProperty(object, "targetSpawnId", problems, objectContext),
      });
    } else if (role === "visit") {
      visits.push({ ...position, triggerId: object.name });
    } else {
      problems.push(`${objectContext} uses unsupported object class "${role}".`);
    }
  }

  for (const [spawnId, position] of Object.entries(spawns)) {
    if (blockedTiles.has(keyOf(position.tileX, position.tileY))) {
      problems.push(`${context} spawn "${spawnId}" is on a blocked tile.`);
    }
    if (portals.some((portal) => portal.tileX === position.tileX && portal.tileY === position.tileY)) {
      problems.push(`${context} spawn "${spawnId}" overlaps a portal and could cause a transition loop.`);
    }
  }

  const displayNameValue = mapProperty(map, "displayName");
  return {
    id,
    url,
    displayName: typeof displayNameValue === "string" ? displayNameValue : id,
    width: map.width,
    height: map.height,
    tileWidth: map.tilewidth,
    tileHeight: map.tileheight,
    blockedTiles,
    spawns,
    npcs,
    pickups,
    portals,
    visits,
    raw: map,
  };
}

function validateReferences(catalog: ContentCatalog, problems: string[]): void {
  const imageIds = new Set(catalog.assets.images.map((asset) => asset.id));
  const allAssetIds = new Set([...imageIds, ...catalog.assets.tilesets.map((asset) => asset.id)]);
  if (!imageIds.has(catalog.manifest.playerSprite)) {
    problems.push(`Player sprite "${catalog.manifest.playerSprite}" is not listed as an image asset.`);
  }

  const startMap = catalog.maps[catalog.manifest.start.mapId];
  if (!startMap) {
    problems.push(`Start map "${catalog.manifest.start.mapId}" does not exist.`);
  } else if (!startMap.spawns[catalog.manifest.start.spawnId]) {
    problems.push(
      `Start spawn "${catalog.manifest.start.spawnId}" does not exist in map "${startMap.id}".`,
    );
  }

  for (const item of Object.values(catalog.items)) {
    if (!allAssetIds.has(item.icon)) {
      problems.push(`Item "${item.id}" references unknown icon asset "${item.icon}".`);
    }
  }

  for (const npc of Object.values(catalog.npcs)) {
    if (!imageIds.has(npc.sprite)) {
      problems.push(`NPC "${npc.id}" references unknown sprite asset "${npc.sprite}".`);
    }
    const fallback = npc.interactions.at(-1);
    if (!fallback || fallback.when !== undefined) {
      problems.push(`NPC "${npc.id}" must end its interactions with an unconditional fallback.`);
    }
    for (const interaction of npc.interactions) {
      if (!catalog.dialogues[interaction.dialogueId]) {
        problems.push(`NPC "${npc.id}" references missing dialogue "${interaction.dialogueId}".`);
      }
      for (const condition of interaction.when ?? []) {
        if (condition.type === "hasItem" && !catalog.items[condition.itemId]) {
          problems.push(`NPC "${npc.id}" condition references missing item "${condition.itemId}".`);
        }
        if (condition.type === "objectiveActive") {
          const quest = catalog.quests[condition.questId];
          if (!quest) {
            problems.push(`NPC "${npc.id}" condition references missing quest "${condition.questId}".`);
          } else if (!quest.objectives.some((objective) => objective.id === condition.objectiveId)) {
            problems.push(
              `NPC "${npc.id}" condition references missing objective "${condition.questId}.${condition.objectiveId}".`,
            );
          }
        }
        if (condition.type === "questStatus" && !catalog.quests[condition.questId]) {
          problems.push(`NPC "${npc.id}" condition references missing quest "${condition.questId}".`);
        }
      }
    }
  }

  const visitIds = new Set(Object.values(catalog.maps).flatMap((map) => map.visits.map((visit) => visit.triggerId)));
  for (const quest of Object.values(catalog.quests)) {
    const objectiveIds = new Set<string>();
    for (const objective of quest.objectives) {
      if (objectiveIds.has(objective.id)) {
        problems.push(`Quest "${quest.id}" has duplicate objective ID "${objective.id}".`);
      }
      objectiveIds.add(objective.id);
      if ((objective.type === "talk" || objective.type === "deliver") && !catalog.npcs[objective.npcId]) {
        problems.push(`Quest "${quest.id}" references missing NPC "${objective.npcId}".`);
      }
      if ((objective.type === "collect" || objective.type === "deliver") && !catalog.items[objective.itemId]) {
        problems.push(`Quest "${quest.id}" references missing item "${objective.itemId}".`);
      }
      if (objective.type === "visit" && !visitIds.has(objective.triggerId)) {
        problems.push(`Quest "${quest.id}" references missing visit trigger "${objective.triggerId}".`);
      }
    }
  }

  for (const map of Object.values(catalog.maps)) {
    for (const placement of map.npcs) {
      if (!catalog.npcs[placement.npcId]) {
        problems.push(`Map "${map.id}" places missing NPC "${placement.npcId}".`);
      }
    }
    for (const placement of map.pickups) {
      if (!catalog.items[placement.itemId]) {
        problems.push(`Map "${map.id}" places missing item "${placement.itemId}".`);
      }
    }
    for (const portal of map.portals) {
      const targetMap = catalog.maps[portal.targetMapId];
      if (!targetMap) {
        problems.push(`Map "${map.id}" portal "${portal.instanceId}" targets missing map "${portal.targetMapId}".`);
      } else if (!targetMap.spawns[portal.targetSpawnId]) {
        problems.push(
          `Map "${map.id}" portal "${portal.instanceId}" targets missing spawn "${portal.targetMapId}.${portal.targetSpawnId}".`,
        );
      }
    }
  }
}

export function buildContentCatalog(bundle: RawContentBundle, manifestUrl: string): ContentCatalog {
  const manifest = manifestSchema.parse(bundle.manifest);
  const itemsFile = itemsFileSchema.parse(bundle.items);
  const npcsFile = npcsFileSchema.parse(bundle.npcs);
  const questsFile = questsFileSchema.parse(bundle.quests);
  const dialogueEntries = bundle.dialogues.flatMap(
    (rawDialogueFile) => dialoguesFileSchema.parse(rawDialogueFile).dialogues,
  );
  const problems: string[] = [];

  const mapIds = new Set<string>();
  for (const source of manifest.maps) {
    if (mapIds.has(source.id)) problems.push(`Duplicate map ID "${source.id}".`);
    mapIds.add(source.id);
  }
  const assetIds = new Set<string>();
  for (const asset of [...manifest.assets.images, ...manifest.assets.tilesets]) {
    if (assetIds.has(asset.id)) problems.push(`Duplicate asset ID "${asset.id}".`);
    assetIds.add(asset.id);
  }

  const maps: Record<string, GameMapDefinition> = {};
  for (const source of manifest.maps) {
    const rawMap = bundle.maps[source.id];
    if (!rawMap) {
      problems.push(`No map data was supplied for "${source.id}".`);
      continue;
    }
    maps[source.id] = parseGameMap(
      source.id,
      new URL(source.file, manifestUrl).toString(),
      rawMap,
      manifest,
      problems,
    );
  }

  const catalog: ContentCatalog = {
    manifest,
    manifestUrl,
    assets: {
      images: manifest.assets.images.map((asset) => ({
        id: asset.id,
        url: new URL(asset.file, manifestUrl).toString(),
      })),
      tilesets: manifest.assets.tilesets.map((asset) => ({
        id: asset.id,
        url: new URL(asset.file, manifestUrl).toString(),
        tileWidth: asset.tileWidth,
        tileHeight: asset.tileHeight,
      })),
    },
    maps,
    items: uniqueRecord(itemsFile.items, "item", problems),
    npcs: uniqueRecord(npcsFile.npcs, "NPC", problems),
    quests: uniqueRecord(questsFile.quests, "quest", problems),
    dialogues: uniqueRecord(dialogueEntries, "dialogue", problems),
  };

  validateReferences(catalog, problems);
  if (problems.length > 0) throw new ContentValidationError(problems);
  return catalog;
}

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Could not load ${url} (${response.status} ${response.statusText}).`);
  }
  return response.json() as Promise<unknown>;
}

export async function loadContent(manifestUrl: string): Promise<ContentCatalog> {
  const rawManifest = await fetchJson(manifestUrl);
  const manifest = manifestSchema.parse(rawManifest);

  const [items, npcs, quests, dialogues, rawMaps] = await Promise.all([
    fetchJson(new URL(manifest.itemsFile, manifestUrl).toString()),
    fetchJson(new URL(manifest.npcsFile, manifestUrl).toString()),
    fetchJson(new URL(manifest.questsFile, manifestUrl).toString()),
    Promise.all(manifest.dialogueFiles.map((file) => fetchJson(new URL(file, manifestUrl).toString()))),
    Promise.all(
      manifest.maps.map(async (source) => [source.id, await fetchJson(new URL(source.file, manifestUrl).toString())] as const),
    ),
  ]);

  return buildContentCatalog(
    {
      manifest: rawManifest,
      items,
      npcs,
      quests,
      dialogues,
      maps: Object.fromEntries(rawMaps),
    },
    manifestUrl,
  );
}

export function tileKey(tileX: number, tileY: number): string {
  return keyOf(tileX, tileY);
}
