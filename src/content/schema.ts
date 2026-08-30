import { z } from "zod";

export const contentIdSchema = z
  .string()
  .min(1)
  .regex(/^[a-z0-9][a-z0-9._-]*$/, "Use lowercase stable IDs (letters, digits, ., _, -)");

export const facingSchema = z.enum(["up", "down", "left", "right"]);
export type Facing = z.infer<typeof facingSchema>;

const fileReferenceSchema = z.object({
  id: contentIdSchema,
  file: z.string().min(1),
});

const imageAssetSchema = fileReferenceSchema;

const tilesetAssetSchema = fileReferenceSchema.extend({
  tileWidth: z.number().int().positive(),
  tileHeight: z.number().int().positive(),
});

export const manifestSchema = z.object({
  schemaVersion: z.literal(1),
  contentVersion: z.string().min(1),
  title: z.string().min(1),
  tileSize: z.number().int().positive(),
  viewport: z.object({
    width: z.number().int().positive(),
    height: z.number().int().positive(),
  }),
  playerSprite: contentIdSchema,
  start: z.object({
    mapId: contentIdSchema,
    spawnId: contentIdSchema,
  }),
  assets: z.object({
    images: z.array(imageAssetSchema),
    tilesets: z.array(tilesetAssetSchema).min(1),
  }),
  maps: z.array(fileReferenceSchema).min(1),
  itemsFile: z.string().min(1),
  npcsFile: z.string().min(1),
  questsFile: z.string().min(1),
  dialogueFiles: z.array(z.string().min(1)).min(1),
});

export type Manifest = z.infer<typeof manifestSchema>;

export const itemsFileSchema = z.object({
  items: z.array(
    z.object({
      id: contentIdSchema,
      name: z.string().min(1),
      description: z.string().min(1),
      icon: contentIdSchema,
    }),
  ),
});

export type ItemDefinition = z.infer<typeof itemsFileSchema>["items"][number];

const interactionConditionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("objectiveActive"),
    questId: contentIdSchema,
    objectiveId: contentIdSchema,
  }),
  z.object({
    type: z.literal("questStatus"),
    questId: contentIdSchema,
    status: z.enum(["notStarted", "active", "completed"]),
  }),
  z.object({
    type: z.literal("hasItem"),
    itemId: contentIdSchema,
    quantity: z.number().int().positive().default(1),
  }),
  z.object({
    type: z.literal("flag"),
    flagId: contentIdSchema,
    value: z.boolean().default(true),
  }),
]);

export type InteractionCondition = z.infer<typeof interactionConditionSchema>;

export const npcsFileSchema = z.object({
  npcs: z.array(
    z.object({
      id: contentIdSchema,
      name: z.string().min(1),
      sprite: contentIdSchema,
      interactions: z
        .array(
          z.object({
            when: z.array(interactionConditionSchema).optional(),
            dialogueId: contentIdSchema,
          }),
        )
        .min(1),
    }),
  ),
});

export type NpcDefinition = z.infer<typeof npcsFileSchema>["npcs"][number];

const objectiveBase = {
  id: contentIdSchema,
  text: z.string().min(1),
};

export const questObjectiveSchema = z.discriminatedUnion("type", [
  z.object({
    ...objectiveBase,
    type: z.literal("talk"),
    npcId: contentIdSchema,
  }),
  z.object({
    ...objectiveBase,
    type: z.literal("visit"),
    triggerId: contentIdSchema,
  }),
  z.object({
    ...objectiveBase,
    type: z.literal("collect"),
    itemId: contentIdSchema,
    quantity: z.number().int().positive(),
  }),
  z.object({
    ...objectiveBase,
    type: z.literal("deliver"),
    npcId: contentIdSchema,
    itemId: contentIdSchema,
    quantity: z.number().int().positive(),
    consume: z.boolean().default(true),
  }),
]);

export type QuestObjective = z.infer<typeof questObjectiveSchema>;

export const questsFileSchema = z.object({
  quests: z.array(
    z.object({
      id: contentIdSchema,
      title: z.string().min(1),
      autoStart: z.boolean().default(false),
      objectives: z.array(questObjectiveSchema).min(1),
    }),
  ),
});

export type QuestDefinition = z.infer<typeof questsFileSchema>["quests"][number];

export const dialoguesFileSchema = z.object({
  dialogues: z.array(
    z.object({
      id: contentIdSchema,
      lines: z
        .array(
          z.object({
            speaker: z.string().min(1),
            text: z.string().min(1),
          }),
        )
        .min(1),
    }),
  ),
});

export type DialogueDefinition = z.infer<
  typeof dialoguesFileSchema
>["dialogues"][number];

export const tiledPropertySchema = z.object({
  name: z.string(),
  type: z.string().optional(),
  value: z.unknown(),
});

export const tiledObjectSchema = z
  .object({
    id: z.number().int(),
    name: z.string().default(""),
    class: z.string().optional(),
    type: z.string().optional(),
    x: z.number(),
    y: z.number(),
    width: z.number().default(0),
    height: z.number().default(0),
    point: z.boolean().optional(),
    properties: z.array(tiledPropertySchema).optional(),
  })
  .passthrough();

export type TiledObject = z.infer<typeof tiledObjectSchema>;

export const tiledLayerSchema = z
  .object({
    id: z.number().int(),
    name: z.string(),
    type: z.string(),
    visible: z.boolean().default(true),
    data: z.array(z.number().int()).optional(),
    objects: z.array(tiledObjectSchema).optional(),
    properties: z.array(tiledPropertySchema).optional(),
  })
  .passthrough();

export type TiledLayer = z.infer<typeof tiledLayerSchema>;

export const tiledMapSchema = z
  .object({
    type: z.literal("map"),
    orientation: z.literal("orthogonal"),
    infinite: z.literal(false),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    tilewidth: z.number().int().positive(),
    tileheight: z.number().int().positive(),
    layers: z.array(tiledLayerSchema),
    tilesets: z.array(
      z
        .object({
          firstgid: z.number().int().positive(),
          name: z.string().optional(),
          source: z.string().optional(),
        })
        .passthrough(),
    ),
    properties: z.array(tiledPropertySchema).optional(),
  })
  .passthrough();

export type TiledMap = z.infer<typeof tiledMapSchema>;
