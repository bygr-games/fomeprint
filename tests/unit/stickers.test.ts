import { pretendAppForEachTest } from "./pretend_app";
import { expect, test } from "bun:test";
import {
  OuterStrokeShader,
  VideoLayer,
  type DisplayLayerState,
  type OuterStrokeShaderState,
} from "fra.ktu.red-component";
import { CreateStickerVideoLayerCommand } from "../../src/editor/commands/layers/create_sticker_video_layer_command";
import { isSticker } from "../../src/editor/helpers/sticker_helper";
import { executeCommand } from "../../src/ktu/helpers/commands_manager";

const app = pretendAppForEachTest();

/** As in files saved before stickers had a `sourceType`. */
function layerWithOutline(thickness: number, color = "#ffffff") {
  const layer = VideoLayer.getDefaultState("editorScene");
  const outline = OuterStrokeShader.getDefaultState("editorScene");
  layer.shaders = [Object.assign(outline, { thickness, color })];
  return layer;
}

test("a new sticker has a white outline of 4", () => {
  app().load();
  executeCommand(new CreateStickerVideoLayerCommand("sticker.svg"));
  const sticker: DisplayLayerState = app().get("editorScene.layers").at(-1);
  expect(isSticker(sticker)).toBe(true);
  const [outline] = sticker.shaders as OuterStrokeShaderState[];
  expect(outline).toMatchObject({ thickness: 4, color: "#ffffff" });
});

for (const thickness of [4, 6]) {
  test(`a layer with a white outline of ${thickness} is a sticker`, () => {
    app().load();
    expect(isSticker(layerWithOutline(thickness))).toBe(true);
  });
}

test("a photo, or a layer with another outline, is not a sticker", () => {
  app().load();
  expect(isSticker(VideoLayer.getDefaultState("editorScene"))).toBe(false);
  expect(isSticker(layerWithOutline(5))).toBe(false);
  expect(isSticker(layerWithOutline(4, "#000000"))).toBe(false);
});
