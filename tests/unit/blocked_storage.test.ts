import { pretendAppForEachTest } from "./pretend_app";
import { describe, expect, test } from "bun:test";
import type { ShaderLayerState } from "fra.ktu.red-component";
import { SetDitherThresholdModeCommand } from "../../src/editor/commands/shaders/set_dither_threshold_mode_command";
import { SetShaderFieldCommand } from "../../src/editor/commands/shaders/set_shader_field_command";
import { choosePaper } from "../../src/editor/helpers/paper_choice";
import { addUploadedSticker } from "../../src/editor/managers/store_manager";
import { executeCommand } from "../../src/ktu/helpers/commands_manager";

const app = pretendAppForEachTest();

const deny = () => {
  throw new DOMException("Access is denied.", "SecurityError");
};
const BLOCKED: Record<string, PropertyDescriptor> = {
  "can't be reached": { get: deny },
  "isn't there": { value: null },
  "can't be written": { value: { getItem: () => null, setItem: deny } },
};

for (const [name, storage] of Object.entries(BLOCKED)) {
  describe(`when the storage ${name}`, () => {
    test("everything works, without a message", () => {
      Object.defineProperty(app().window, "localStorage", storage);
      app().load();
      const shaderOf = (type: string) =>
        (app().get("editorScene.shaders") as ShaderLayerState[]).find(
          (shader) => shader.type === type,
        ) as ShaderLayerState & Record<string, unknown>;
      expect(shaderOf("adjustment").brightness).toBe(3);
      expect(shaderOf("bayer_dithering").visible).toBe(true);

      executeCommand(
        new SetShaderFieldCommand(
          shaderOf("adjustment").id,
          "brightness",
          6,
          "editorScene.shaders",
        ),
      );
      expect(shaderOf("adjustment").brightness).toBe(6);
      executeCommand(new SetDitherThresholdModeCommand("threshold"));
      expect(shaderOf("posterize").visible).toBe(true);
      choosePaper("40x30");
      const sticker = "data:image/png;base64,Y2F0";
      addUploadedSticker(sticker);
      expect(app().get("fomeprint.store.uploadedAssets")).toEqual([sticker]);

      expect(app().messages).toEqual([]);
      expect(app().get("fomeprint.stickerMessage")).toBe("");
    });
  });
}
