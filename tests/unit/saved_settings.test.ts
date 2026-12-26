import { type PretendApp, pretendAppForEachTest } from "./pretend_app";
import { describe, expect, test } from "bun:test";
import type { ShaderLayerState } from "fra.ktu.red-component";
import { SetDitherThresholdModeCommand } from "../../src/editor/commands/shaders/set_dither_threshold_mode_command";
import { SetShaderFieldCommand } from "../../src/editor/commands/shaders/set_shader_field_command";
import {
  executeCommand,
  undoCommand,
} from "../../src/ktu/helpers/commands_manager";

const app = pretendAppForEachTest();

// The keys are written out: people have settings saved under them.
const NUMBERS = [
  {
    name: "brightness",
    key: "fomeprint.adjustment.brightness",
    shader: "adjustment",
    field: "brightness",
    normal: 3,
    chosen: 0.6,
  },
  {
    name: "contrast",
    key: "fomeprint.adjustment.contrast",
    shader: "adjustment",
    field: "contrast",
    normal: 3,
    chosen: 12,
  },
  {
    name: "dot size",
    key: "fomeprint.bayer.pixelSize",
    shader: "bayer_dithering",
    field: "pixelSize",
    normal: 3,
    chosen: 2,
  },
  {
    name: "threshold",
    key: "fomeprint.posterize.threshold",
    shader: "posterize",
    field: "threshold",
    normal: 0.5,
    chosen: 0.35,
  },
];

function shaderOf(app: PretendApp, type: string) {
  const shaders: ShaderLayerState[] = app.get("editorScene.shaders");
  return shaders.find((shader) => shader.type === type) as ShaderLayerState &
    Record<string, unknown>;
}

function modeOf(app: PretendApp) {
  return {
    dither: shaderOf(app, "bayer_dithering").visible,
    threshold: shaderOf(app, "posterize").visible,
  };
}
const DITHER = { dither: true, threshold: false };
const THRESHOLD = { dither: false, threshold: true };

for (const { name, key, shader, field, normal, chosen } of NUMBERS) {
  describe(name, () => {
    const value = () => shaderOf(app(), shader)[field];
    const choose = (next: number) =>
      executeCommand(
        new SetShaderFieldCommand(
          shaderOf(app(), shader).id,
          field,
          next,
          "editorScene.shaders",
        ),
      );

    test("starts at its normal value", () => {
      app().load();
      expect(value()).toBe(normal);
    });

    test("comes back after a reload", () => {
      app().load();
      choose(chosen);
      expect(value()).toBe(chosen);
      app().load();
      expect(value()).toBe(chosen);
    });

    test("comes back as it was after undoing a change", () => {
      app().load();
      choose(chosen);
      undoCommand();
      app().load();
      expect(value()).toBe(normal);
    });

    test("is read from where people have it saved", () => {
      app().storage.setItem(key, String(chosen));
      app().load();
      expect(value()).toBe(chosen);
    });

    test("still changes when the storage is full, with a message", () => {
      app().load();
      app().storage.capacity = 0;
      choose(chosen);
      expect(value()).toBe(chosen);
      expect(app().messages).toContain(
        "Could not save shader settings to local storage.",
      );
    });

    for (const broken of ["abc", "NaN", "Infinity", "{}"]) {
      test(`ignores the broken value "${broken}"`, () => {
        app().storage.setItem(key, broken);
        app().load();
        expect(value()).toBe(normal);
      });
    }

    // Known bugs. When one is fixed, its test starts to pass and the run says
    // so: change `test.failing` to `test`.
    for (const broken of ["", "-1"]) {
      test.failing(`ignores the broken value "${broken}"`, () => {
        app().storage.setItem(key, broken);
        app().load();
        expect(value()).toBe(normal);
      });
    }
  });
}

describe("dither or threshold", () => {
  const KEY = "fomeprint.ditherThreshold.mode";
  const choose = (mode: "dither" | "threshold") =>
    executeCommand(new SetDitherThresholdModeCommand(mode));

  test("starts with dither", () => {
    app().load();
    expect(modeOf(app())).toEqual(DITHER);
  });

  test("comes back after a reload", () => {
    app().load();
    choose("threshold");
    expect(modeOf(app())).toEqual(THRESHOLD);
    app().load();
    expect(modeOf(app())).toEqual(THRESHOLD);
    choose("dither");
    app().load();
    expect(modeOf(app())).toEqual(DITHER);
  });

  test("comes back as it was after undoing a change", () => {
    app().load();
    choose("threshold");
    undoCommand();
    app().load();
    expect(modeOf(app())).toEqual(DITHER);
  });

  test("is read from where people have it saved", () => {
    app().storage.setItem(KEY, "threshold");
    app().load();
    expect(modeOf(app())).toEqual(THRESHOLD);
  });

  test("still changes when the storage is full, with a message", () => {
    app().load();
    app().storage.capacity = 0;
    choose("threshold");
    expect(modeOf(app())).toEqual(THRESHOLD);
    expect(app().messages).toContain(
      "Could not save dither/threshold mode to local storage.",
    );
  });

  for (const broken of ["", "abc", "THRESHOLD", "1"]) {
    test(`ignores the broken value "${broken}"`, () => {
      app().storage.setItem(KEY, broken);
      app().load();
      expect(modeOf(app())).toEqual(DITHER);
    });
  }
});
