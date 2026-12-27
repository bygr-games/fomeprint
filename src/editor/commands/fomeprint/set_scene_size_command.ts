import { DataStore } from "fra.ktu.red-component";
import type { Application } from "pixi.js";
import { type ICommand } from "../icommand";

/** In dots of the printer: the scene is the print, only shown larger or smaller. */
export class SetSceneSizeCommand implements ICommand {
  historyLabel = "SetSceneSizeCommand";
  undoable?: boolean | undefined = false;

  constructor(
    private readonly width: number,
    private readonly height: number,
  ) {}

  execute(): void {
    const store = DataStore.getInstance();
    // The layers take their places by the size of the canvas, so that goes first.
    const application: Application | undefined = store.getStore("application");
    application?.renderer.resize(this.width, this.height);
    store.setStore("editorScene.width", this.width);
    store.setStore("editorScene.height", this.height);
  }

  revert(): void {}
}
