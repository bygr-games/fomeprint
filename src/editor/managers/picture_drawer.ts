import { DataStore, type SceneState } from "fra.ktu.red-component";
import type { Application } from "pixi.js";
import { executeCommand } from "../../ktu/helpers/commands_manager";
import { SetSceneSizeCommand } from "../commands/fomeprint/set_scene_size_command";

type Size = { width: number; height: number };

/** Draws now what would be drawn at the next frame, so that the canvas can be read. */
function drawNow({ ticker }: Application): void {
  // The ticker does nothing if the clock stands still, as it can right after a frame.
  ticker.update(Math.max(performance.now(), ticker.lastTime + 1));
}

/**
 * Draws the scene in this many dots, and lets `read` read it. That is how it is on the
 * screen already, except for a printer that is wider than the usual one.
 */
export function drawPicture<T>(
  { width, height }: Size,
  read: (canvas: HTMLCanvasElement) => T,
): T {
  const store = DataStore.getInstance();
  const application: Application = store.getStore("application");
  const scene: SceneState = store.getStore("editorScene");
  const onScreen: Size = { width: scene.width, height: scene.height };
  if (width === onScreen.width && height === onScreen.height) {
    drawNow(application);
    return read(application.canvas);
  }

  executeCommand(new SetSceneSizeCommand(width, height));
  try {
    drawNow(application);
    return read(application.canvas);
  } finally {
    executeCommand(new SetSceneSizeCommand(onScreen.width, onScreen.height));
    drawNow(application);
  }
}
