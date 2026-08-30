import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildContentCatalog, type ContentCatalog } from "../src/content/load";
import { manifestSchema } from "../src/content/schema";

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, "utf8")) as unknown;
}

export async function loadTestCatalog(): Promise<ContentCatalog> {
  const testDirectory = dirname(fileURLToPath(import.meta.url));
  const contentDirectory = resolve(testDirectory, "../public/content");
  const manifestPath = resolve(contentDirectory, "manifest.json");
  const rawManifest = await readJson(manifestPath);
  const manifest = manifestSchema.parse(rawManifest);

  const [items, npcs, quests, dialogues, maps] = await Promise.all([
    readJson(resolve(contentDirectory, manifest.itemsFile)),
    readJson(resolve(contentDirectory, manifest.npcsFile)),
    readJson(resolve(contentDirectory, manifest.questsFile)),
    Promise.all(manifest.dialogueFiles.map((file) => readJson(resolve(contentDirectory, file)))),
    Promise.all(
      manifest.maps.map(async (source) => [source.id, await readJson(resolve(contentDirectory, source.file))] as const),
    ),
  ]);

  return buildContentCatalog(
    {
      manifest: rawManifest,
      items,
      npcs,
      quests,
      dialogues,
      maps: Object.fromEntries(maps),
    },
    pathToFileURL(manifestPath).toString(),
  );
}
