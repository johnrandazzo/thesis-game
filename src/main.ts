import Phaser from "phaser";
import { setAppContext } from "./appContext";
import { loadContent } from "./content/load";
import { BootScene } from "./game/BootScene";
import { WorldScene } from "./game/WorldScene";
import { GameSession } from "./state/gameState";
import { SaveStore } from "./state/save";
import { UiOverlay } from "./ui/overlay";
import "./styles.css";

function showFatalError(error: unknown): void {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const app = document.getElementById("app");
  if (app) app.innerHTML = `<pre class="fatal-error"></pre>`;
  const output = document.querySelector<HTMLElement>(".fatal-error");
  if (output) output.textContent = message;
  console.error(error);
}

async function start(): Promise<void> {
  const manifestUrl = new URL(
    `${import.meta.env.BASE_URL}content/manifest.json`,
    window.location.href,
  ).toString();
  const catalog = await loadContent(manifestUrl);
  const saveStore = new SaveStore(window.localStorage);
  const session = new GameSession(catalog, saveStore);
  const ui = new UiOverlay(catalog, session, () => {
    if (!window.confirm("Reset all Grovebound progress and start over?")) return;
    session.clearSave();
    window.location.reload();
  });
  setAppContext({ catalog, session, ui });

  window.addEventListener("keydown", (event) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(event.key)) {
      event.preventDefault();
    }
  });

  new Phaser.Game({
    type: Phaser.AUTO,
    parent: "game-container",
    width: catalog.manifest.viewport.width,
    height: catalog.manifest.viewport.height,
    backgroundColor: "#23372c",
    pixelArt: true,
    antialias: false,
    roundPixels: true,
    scene: [BootScene, WorldScene],
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
  });
}

void start().catch(showFatalError);
