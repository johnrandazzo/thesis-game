# Grovebound

A small, content-driven browser exploration game built with Phaser, TypeScript, Vite, and Tiled JSON maps. The first playable story is a two-area herb errand with movement, collision, dialogue, inventory, quest progression, area transitions, and local saving.

## Run it

Use the Node.js 22 release pinned in `.node-version`.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite.

- Move with WASD or the arrow keys.
- Interact with E or Space.
- Use **Reset progress** to clear the single local save.

## Verify it

```sh
npm run check
npm run build
npm run preview
```

`npm run check` performs strict project type-checking, content/reference validation, quest and save tests, and a map reachability test.

## Content layout

`public/content/manifest.json` is the entry point. It lists assets, maps, and the JSON catalogs for items, NPCs, quests, and dialogue.

- `maps/*.tmj`: terrain, collision, spawns, NPC/pickup placement, portals, and visit triggers
- `items.json`: collectible definitions
- `npcs.json`: NPC display data and ordered dialogue selection rules
- `dialogue/*.json`: linear dialogue sequences
- `quests.json`: ordered `talk`, `visit`, `collect`, and `deliver` objectives

Stable lowercase string IDs join these files. Adding a map or catalog file requires a manifest entry but should not require engine changes.

## Tiled conventions

Maps are finite orthogonal Tiled JSON maps using the manifest tile size.

- A tile layer named `collision`, or with `role: collision`, marks every occupied tile as blocked.
- Visible tile layers are rendered in file order. A layer named `above` renders over characters.
- Object classes are `spawn`, `npc`, `pickup`, `portal`, and `visit`.
- Object names are stable IDs; do not rely on Tiled's numeric object IDs for saved state.
- Objects must align to the tile grid.
- Phaser 4 currently requires tilesets to be embedded in each TMJ rather than referenced as external TSJ files.
- Portal destination spawns must not overlap portals.

The validator reports duplicate IDs, broken cross-references, missing layers/spawns/assets, invalid portal destinations, and grid-alignment problems before the game starts.

## Save data

Only mutable progress is stored in `localStorage`: player location/facing, inventory counts, quest progress, flags, collected pickup IDs, and visited trigger IDs. Content definitions remain in the JSON source files. Saves include schema and content versions; incompatible development saves safely start a new game.

## Repository and publication model

`main` is the working branch. GitHub CI installs the locked dependencies with
`npm ci` and runs the complete build for pushes and pull requests.

`published` is a fast-forward-only pointer to the last commit intentionally
published at `https://randazzo.computer/irena/`. Do not edit, merge into, rewind,
or force-push that branch. To publish the current tip of `main`, open GitHub's
**Actions** tab, choose **Publish to randazzo.computer**, and select **Run
workflow** from `main`.

The publication workflow validates the selected commit before moving
`published`. It then invokes the Cloudflare Pages Deploy Hook and waits until
the deployed provenance file reports the same game commit. A failed validation
does not move `published` or trigger a deployment.

Repository administrators must configure the GitHub environment
`randazzo-computer-production` with:

- an environment secret named `CLOUDFLARE_PAGES_DEPLOY_HOOK`
- an environment variable named `DEPLOYMENT_STATUS_URL`, normally
  `https://randazzo.computer/irena/deployment.json`

For an emergency rollback, first roll the Cloudflare Pages project back to a
known-good deployment. Then revert the problematic change on `main` and publish
the new revert commit; do not rewind `published`.
