import Phaser from "phaser";
import { getAppContext } from "../appContext";

export class BootScene extends Phaser.Scene {
  constructor() {
    super("Boot");
  }

  preload(): void {
    const { catalog } = getAppContext();
    for (const asset of catalog.assets.images) {
      this.load.image(asset.id, asset.url);
    }
    for (const asset of catalog.assets.tilesets) {
      this.load.image(asset.id, asset.url);
    }
    for (const map of Object.values(catalog.maps)) {
      this.load.tilemapTiledJSON(map.id, map.url);
    }
  }

  create(): void {
    const { session, ui } = getAppContext();
    ui.render();
    this.scene.start("World", { mapId: session.state.player.mapId });
  }
}
