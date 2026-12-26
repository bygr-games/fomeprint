import type { SceneState } from "fra.ktu.red-component";
import { Color } from "pixi.js";
import { resolvePublicAssetPath } from "../managers/store_manager";

// A saved scene is a file, so anyone can have made it, and it can be damaged. Only what
// this app itself saves gets in: the component would load any address that is in a scene,
// also one from the internet, and stop halfway at a value that it can't use.

type Fields = Record<string, unknown>;

const LAYER_TYPES = ["background", "video", "camera"];
const SHADER_TYPES = [
  "adjustment",
  "bnw",
  "bayer_dithering",
  "posterize",
  "outer_stroke",
];
const TEXT_FIELDS = ["name", "imageHash", "cameraId", "sourceType"];

/** The app's own sticker, also of when the site had another address. */
const STICKER_ADDRESS = /^\/(?:[\w-]+\/)*(assets\/[\w-]+\/[\w-]+\.svg)$/;
/** What comes before a picture that is in the address itself. */
const PICTURE_START = /^data:image\/[\w.+-]+(?:;[\w-]+=[\w-]+)*;base64,/;

function check(isRight: boolean, what: string): asserts isRight {
  if (!isRight) {
    throw new Error(`Not a saved scene: ${what}.`);
  }
}

function checkFields(value: unknown, what: string): asserts value is Fields {
  check(
    typeof value === "object" && value !== null && !Array.isArray(value),
    what,
  );
}

const isColor = (value: unknown): boolean => {
  try {
    return typeof value === "string" && !!new Color(value);
  } catch {
    return false;
  }
};

export const isPictureItself = (address: string): boolean => {
  const start = PICTURE_START.exec(address)?.[0];
  return !!start && !/[^A-Za-z0-9+/=]/.test(address.slice(start.length));
};

function getSafeAddress(address: unknown): string {
  check(typeof address === "string", "a picture is missing");
  if (isPictureItself(address)) {
    return address;
  }
  const sticker = STICKER_ADDRESS.exec(address)?.[1];
  check(!!sticker, "a picture is from elsewhere");
  return resolvePublicAssetPath(sticker);
}

/** Checks a list of layers or shaders. */
function checkThings(things: unknown, types: string[]): Fields[] {
  check(Array.isArray(things), "a list is missing");
  for (const thing of things) {
    checkFields(thing, "something in a list");
    const { id, type, shaders, signaledFields, ...others } = thing;
    check(Number.isInteger(id), "an id");
    check(types.includes(type as string), "a type");
    // Files of long ago can be without these.
    if (shaders !== undefined) checkThings(shaders, SHADER_TYPES);
    if (signaledFields !== undefined) checkFields(signaledFields, "signals");
    for (const [name, value] of Object.entries(others)) {
      check(
        name === "color"
          ? isColor(value)
          : TEXT_FIELDS.includes(name)
            ? typeof value === "string"
            : typeof value === "boolean" || Number.isFinite(value),
        name,
      );
    }
  }
  return things;
}

/** The scene in a file that was saved earlier. Throws if it isn't one, or is damaged. */
export function readSavedScene(content: string): SceneState {
  const scene: unknown = JSON.parse(content);
  checkFields(scene, "the whole");
  const { name, width, height, counter } = scene;
  check(Number(width) > 0 && Number(height) > 0, "the size");

  const layers = checkThings(scene.layers, LAYER_TYPES);
  check(layers.length > 0, "no layers");
  const shaders = checkThings(scene.shaders, SHADER_TYPES);

  checkFields(scene.assets, "the pictures");
  const assets: Record<string, string> = {};
  for (const { imageHash } of layers) {
    if (typeof imageHash === "string" && imageHash) {
      check(Object.hasOwn(scene.assets, imageHash), "a picture is missing");
      assets[imageHash] = getSafeAddress(scene.assets[imageHash]);
    }
  }

  return {
    name: String(name),
    width: Number(width),
    height: Number(height),
    duration: 1,
    layers: layers as SceneState["layers"],
    shaders: shaders as SceneState["shaders"],
    modulators: [],
    signals: [],
    assets,
    counter: Number(counter) || 0,
  };
}
