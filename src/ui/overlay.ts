import type { ContentCatalog } from "../content/load";
import type { DialogueDefinition } from "../content/schema";
import type { GameSession } from "../state/gameState";

function requiredElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing required UI element #${id}.`);
  return element as T;
}

export class UiOverlay {
  private readonly objectiveText = requiredElement<HTMLParagraphElement>("objective-text");
  private readonly inventoryText = requiredElement<HTMLParagraphElement>("inventory-text");
  private readonly dialogueButton = requiredElement<HTMLButtonElement>("dialogue");
  private readonly dialogueSpeaker = requiredElement<HTMLSpanElement>("dialogue-speaker");
  private readonly dialogueText = requiredElement<HTMLSpanElement>("dialogue-text");
  private dialogue: DialogueDefinition | null = null;
  private dialogueIndex = 0;

  constructor(
    private readonly catalog: ContentCatalog,
    private readonly session: GameSession,
    onReset: () => void,
  ) {
    this.dialogueButton.addEventListener("click", () => this.advanceDialogue());
    requiredElement<HTMLButtonElement>("reset-progress").addEventListener("click", onReset);
  }

  render(): void {
    const active = this.session.getCurrentObjective();
    if (!active) {
      this.objectiveText.textContent = "All errands complete — explore at your own pace.";
    } else if (active.objective.type === "collect" && active.objective.quantity > 1) {
      this.objectiveText.textContent = `${active.title}: ${active.objective.text} (${active.progress}/${active.objective.quantity})`;
    } else {
      this.objectiveText.textContent = `${active.title}: ${active.objective.text}`;
    }

    const inventoryEntries = Object.entries(this.session.state.inventory).filter(([, quantity]) => quantity > 0);
    this.inventoryText.textContent =
      inventoryEntries.length === 0
        ? "Empty"
        : inventoryEntries
            .map(([itemId, quantity]) => `${this.catalog.items[itemId]?.name ?? itemId} ×${quantity}`)
            .join(", ");
  }

  showDialogue(dialogueId: string): void {
    const dialogue = this.catalog.dialogues[dialogueId];
    if (!dialogue) throw new Error(`Unknown dialogue "${dialogueId}".`);
    this.dialogue = dialogue;
    this.dialogueIndex = 0;
    this.renderDialogueLine();
    this.dialogueButton.hidden = false;
    this.dialogueButton.focus({ preventScroll: true });
  }

  advanceDialogue(): void {
    if (!this.dialogue) return;
    this.dialogueIndex += 1;
    if (this.dialogueIndex >= this.dialogue.lines.length) {
      this.closeDialogue();
      return;
    }
    this.renderDialogueLine();
  }

  isDialogueOpen(): boolean {
    return this.dialogue !== null;
  }

  closeDialogue(): void {
    this.dialogue = null;
    this.dialogueIndex = 0;
    this.dialogueButton.hidden = true;
    this.dialogueButton.blur();
  }

  private renderDialogueLine(): void {
    const line = this.dialogue?.lines[this.dialogueIndex];
    if (!line) return;
    this.dialogueSpeaker.textContent = line.speaker;
    this.dialogueText.textContent = line.text;
  }
}
