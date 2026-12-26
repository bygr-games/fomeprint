import { describe, expect, test } from "bun:test";
import { readSavedScene } from "../../src/editor/helpers/saved_scene";

const PHOTO = "data:image/png;base64,Y2F0";

/** As the first version that could save scenes wrote it, with fewer fields. */
const makeScene = () => ({
  name: "Happy Otter",
  width: 360,
  height: 360,
  duration: 1,
  layers: [
    { id: 1, type: "background", name: "b", visible: true, color: "white" },
    {
      id: 2,
      type: "video",
      name: "video_1",
      visible: true,
      panX: 0.5,
      panY: 0.5,
      scale: 1,
      imageHash: "abc",
      signaledFields: {},
      shaders: [
        { id: 3, type: "outer_stroke", visible: true, color: "#ffffff" },
      ],
    },
  ],
  shaders: [
    { id: 4, type: "adjustment", visible: true, contrast: 3 },
    { id: 5, type: "bnw", visible: true },
    { id: 6, type: "bayer_dithering", visible: true, pixelSize: 3 },
    { id: 7, type: "posterize", visible: false, levels: 2 },
  ],
  modulators: [],
  signals: [],
  assets: { abc: PHOTO },
  counter: 4,
});

type Scene = ReturnType<typeof makeScene>;

test("a scene comes back as it was saved", () => {
  const scene = makeScene();
  expect(readSavedScene(JSON.stringify(scene))).toEqual(scene as object as never);
});

test("a large photo is fine", () => {
  const scene = makeScene();
  scene.assets.abc = `data:image/png;base64,${"A".repeat(2 ** 24)}`;
  expect(readSavedScene(JSON.stringify(scene)).assets).toEqual(scene.assets);
});

test("only the pictures that are used come along", () => {
  const scene = makeScene();
  Object.assign(scene.assets, { unused: "https://example.com/a.png" });
  expect(readSavedScene(JSON.stringify(scene)).assets).toEqual({ abc: PHOTO });
});

describe("a damaged scene is refused", () => {
  const damages: Record<string, (scene: Scene) => unknown> = {
    "no layers": (scene) => (scene.layers = []),
    "no list of layers": (scene) => Reflect.deleteProperty(scene, "layers"),
    "no list of shaders": (scene) => Reflect.set(scene, "shaders", {}),
    "a layer that is nothing": (scene) => Reflect.set(scene.layers, 1, null),
    "an unknown layer": (scene) => (scene.layers[1].type = "page"),
    "an unknown shader": (scene) => (scene.shaders[0].type = "page"),
    "no id": (scene) => Reflect.deleteProperty(scene.layers[0], "id"),
    "no size": (scene) => (scene.width = 0),
    "a colour that isn't one": (scene) => (scene.layers[0].color = "milk"),
    "a place that isn't one": (scene) => Reflect.set(scene.layers[1], "panX", "a"),
    "a broken outline": (scene) => (scene.layers[1].shaders![0].color = "milk"),
    "no pictures": (scene) => Reflect.deleteProperty(scene, "assets"),
    "a missing picture": (scene) => (scene.layers[1].imageHash = "def"),
    "a picture that every object has": (scene) =>
      (scene.layers[1].imageHash = "constructor"),
    "a picture from elsewhere": (scene) =>
      (scene.assets.abc = "https://example.com/a.png"),
  };
  for (const [name, damage] of Object.entries(damages)) {
    test(name, () => {
      const scene = makeScene();
      damage(scene);
      expect(() => readSavedScene(JSON.stringify(scene))).toThrow();
    });
  }
});
