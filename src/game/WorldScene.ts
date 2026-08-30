import Phaser from "phaser";
import { getAppContext } from "../appContext";
import { tileKey, type GameMapDefinition, type NpcPlacement } from "../content/load";
import type { Facing } from "../content/schema";
import { resolveNpcDialogue } from "./interaction";
import { directionVector, tileInFront } from "./movement";

interface WorldSceneData {
  mapId?: string;
}

export class WorldScene extends Phaser.Scene {
  private mapDefinition!: GameMapDefinition;
  private player!: Phaser.GameObjects.Image;
  private facingMarker!: Phaser.GameObjects.Rectangle;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private moveKeys!: Record<Facing, Phaser.Input.Keyboard.Key>;
  private interactKeys!: Phaser.Input.Keyboard.Key[];
  private isMoving = false;
  private isChangingMap = false;
  private pickupSprites = new Map<string, Phaser.GameObjects.Image>();

  constructor() {
    super("World");
  }

  create(data: WorldSceneData): void {
    this.isMoving = false;
    this.isChangingMap = false;

    const { catalog, session, ui } = getAppContext();
    ui.closeDialogue();
    this.pickupSprites.clear();

    const mapId = data.mapId ?? session.state.player.mapId;
    const mapDefinition = catalog.maps[mapId];
    if (!mapDefinition) throw new Error(`Cannot render unknown map "${mapId}".`);
    this.mapDefinition = mapDefinition;

    const tilemap = this.make.tilemap({ key: mapId });
    const tilesets = tilemap.tilesets
      .map((tileset) => tilemap.addTilesetImage(tileset.name, tileset.name))
      .filter((tileset): tileset is Phaser.Tilemaps.Tileset => tileset !== null);
    if (tilesets.length === 0) throw new Error(`Map "${mapId}" has no usable tileset.`);

    for (const layerData of mapDefinition.raw.layers) {
      if (layerData.type !== "tilelayer" || !layerData.visible || layerData.name === "collision") continue;
      const layer = tilemap.createLayer(layerData.name, tilesets, 0, 0);
      layer?.setDepth(layerData.name === "above" ? 10_000 : 0);
    }

    for (const placement of mapDefinition.npcs) {
      const definition = catalog.npcs[placement.npcId];
      if (!definition) continue;
      const sprite = this.add.image(
        this.pixelX(placement.tileX),
        this.pixelY(placement.tileY),
        definition.sprite,
      );
      sprite.setDepth(100 + this.pixelY(placement.tileY));
      if (placement.facing === "left") sprite.setFlipX(true);
    }

    for (const pickup of mapDefinition.pickups) {
      if (session.isPickupCollected(mapId, pickup.instanceId)) continue;
      const item = catalog.items[pickup.itemId];
      if (!item) continue;
      const sprite = this.add.image(this.pixelX(pickup.tileX), this.pixelY(pickup.tileY), item.icon);
      sprite.setDepth(100 + this.pixelY(pickup.tileY));
      this.pickupSprites.set(pickup.instanceId, sprite);
      this.tweens.add({
        targets: sprite,
        y: sprite.y - 3,
        duration: 650,
        yoyo: true,
        repeat: -1,
        ease: "Sine.InOut",
      });
    }

    this.player = this.add.image(
      this.pixelX(session.state.player.tileX),
      this.pixelY(session.state.player.tileY),
      catalog.manifest.playerSprite,
    );
    this.player.setDepth(100 + this.player.y);
    this.facingMarker = this.add.rectangle(0, 0, 5, 5, 0xfff2a8);
    this.facingMarker.setDepth(this.player.depth + 1);
    this.syncFacingVisual(session.state.player.facing);

    this.cameras.main.setBounds(0, 0, mapDefinition.width * mapDefinition.tileWidth, mapDefinition.height * mapDefinition.tileHeight);
    this.cameras.main.startFollow(this.player, true, 0.15, 0.15);
    this.cameras.main.roundPixels = true;

    this.add
      .text(8, mapDefinition.height * mapDefinition.tileHeight - 20, mapDefinition.displayName, {
        color: "#fff4c7",
        fontFamily: "Georgia, serif",
        fontSize: "12px",
        stroke: "#23372c",
        strokeThickness: 3,
      })
      .setScrollFactor(0)
      .setDepth(20_000);

    const keyboard = this.input.keyboard;
    if (!keyboard) throw new Error("Keyboard input is unavailable.");
    this.cursors = keyboard.createCursorKeys();
    this.moveKeys = {
      up: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      down: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      left: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      right: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
    };
    this.interactKeys = [
      keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E),
      keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
    ];
  }

  update(): void {
    if (this.isChangingMap) return;

    const { ui } = getAppContext();
    const interactionPressed = this.interactKeys.some((key) => Phaser.Input.Keyboard.JustDown(key));
    if (ui.isDialogueOpen()) {
      if (interactionPressed) ui.advanceDialogue();
      return;
    }
    if (interactionPressed) {
      this.interact();
      return;
    }
    if (this.isMoving) return;

    const direction = this.heldDirection();
    if (direction) this.tryMove(direction);
  }

  private heldDirection(): Facing | null {
    if (this.moveKeys.up.isDown || this.cursors.up.isDown) return "up";
    if (this.moveKeys.down.isDown || this.cursors.down.isDown) return "down";
    if (this.moveKeys.left.isDown || this.cursors.left.isDown) return "left";
    if (this.moveKeys.right.isDown || this.cursors.right.isDown) return "right";
    return null;
  }

  private tryMove(facing: Facing): void {
    const { session } = getAppContext();
    session.face(facing);
    this.syncFacingVisual(facing);
    const vector = directionVector[facing];
    const targetX = session.state.player.tileX + vector.x;
    const targetY = session.state.player.tileY + vector.y;

    if (this.isBlocked(targetX, targetY)) return;
    this.isMoving = true;
    this.tweens.add({
      targets: this.player,
      x: this.pixelX(targetX),
      y: this.pixelY(targetY),
      duration: 135,
      ease: "Linear",
      onUpdate: () => {
        this.player.setDepth(100 + this.player.y);
        this.syncFacingVisual(facing);
      },
      onComplete: () => {
        session.movePlayer(targetX, targetY, facing);
        this.isMoving = false;
        this.processArrival(targetX, targetY);
      },
    });
  }

  private isBlocked(tileX: number, tileY: number): boolean {
    if (tileX < 0 || tileY < 0 || tileX >= this.mapDefinition.width || tileY >= this.mapDefinition.height) {
      return true;
    }
    if (this.mapDefinition.blockedTiles.has(tileKey(tileX, tileY))) return true;
    return this.mapDefinition.npcs.some((npc) => npc.tileX === tileX && npc.tileY === tileY);
  }

  private processArrival(tileX: number, tileY: number): void {
    const { session, ui } = getAppContext();

    const visit = this.mapDefinition.visits.find((entry) => entry.tileX === tileX && entry.tileY === tileY);
    if (visit) session.visitTrigger(visit.triggerId);

    const pickup = this.mapDefinition.pickups.find(
      (entry) => entry.tileX === tileX && entry.tileY === tileY && !session.isPickupCollected(this.mapDefinition.id, entry.instanceId),
    );
    if (pickup && session.collectPickup(this.mapDefinition.id, pickup)) {
      const sprite = this.pickupSprites.get(pickup.instanceId);
      if (sprite) {
        this.tweens.killTweensOf(sprite);
        sprite.destroy();
        this.pickupSprites.delete(pickup.instanceId);
      }
    }

    ui.render();
    const portal = this.mapDefinition.portals.find((entry) => entry.tileX === tileX && entry.tileY === tileY);
    if (!portal) return;
    this.isChangingMap = true;
    session.enterMap(portal.targetMapId, portal.targetSpawnId);
    this.scene.restart({ mapId: portal.targetMapId });
  }

  private interact(): void {
    const { catalog, session, ui } = getAppContext();
    const target = tileInFront(
      session.state.player.tileX,
      session.state.player.tileY,
      session.state.player.facing,
    );
    const placement = this.mapDefinition.npcs.find(
      (npc) => npc.tileX === target.tileX && npc.tileY === target.tileY,
    );
    if (!placement) return;

    const npc = catalog.npcs[placement.npcId];
    if (!npc) return;
    const dialogueId = resolveNpcDialogue(npc, session.state, catalog);
    session.interactWithNpc(npc.id);
    ui.render();
    ui.showDialogue(dialogueId);
  }

  private syncFacingVisual(facing: Facing): void {
    const vector = directionVector[facing];
    this.player.setFlipX(facing === "left");
    this.facingMarker.setPosition(
      this.player.x + vector.x * 9,
      this.player.y + vector.y * 11,
    );
    this.facingMarker.setDepth(this.player.depth + 1);
  }

  private pixelX(tileX: number): number {
    return tileX * this.mapDefinition.tileWidth + this.mapDefinition.tileWidth / 2;
  }

  private pixelY(tileY: number): number {
    return tileY * this.mapDefinition.tileHeight + this.mapDefinition.tileHeight / 2;
  }
}
