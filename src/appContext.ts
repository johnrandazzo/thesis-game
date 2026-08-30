import type { ContentCatalog } from "./content/load";
import type { GameSession } from "./state/gameState";
import type { UiOverlay } from "./ui/overlay";

export interface AppContext {
  catalog: ContentCatalog;
  session: GameSession;
  ui: UiOverlay;
}

let appContext: AppContext | undefined;

export function setAppContext(context: AppContext): void {
  appContext = context;
}

export function getAppContext(): AppContext {
  if (!appContext) throw new Error("The application context has not been initialized.");
  return appContext;
}
