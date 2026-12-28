// Saved scenes with a known photo, to see what becomes of every dot.

import sharp from "sharp";

type Shade = (x: number, y: number) => number;

/** A photo of which each pixel has the given shade, from 0 (black) to 255. */
async function makePhoto(
  width: number,
  height: number,
  shade: Shade,
): Promise<Buffer> {
  const pixels = Uint8Array.from({ length: width * height }, (_, i) =>
    shade(i % width, Math.floor(i / width)),
  );
  return sharp(pixels, { raw: { width, height, channels: 1 } })
    .png()
    .toBuffer();
}

const makeGradient = () => makePhoto(800, 600, (x, y) => ((x + y) / 1400) * 255);

/** From black to white, as a picture to open. */
export const gradientPicture = makeGradient;

export type Settings = {
  brightness: number;
  contrast: number;
  pixelSize: number;
  threshold: number;
  mode: "dither" | "threshold";
};

/** A scene that was saved on a phone of 360 pixels wide, with only a photo. */
function makeScene(
  photo: Buffer,
  pixelSize: number,
  settings?: Settings,
): string {
  const thing = { visible: true, signaledFields: {} };
  const layer = { ...thing, shaders: [], boundingBox: false };
  const shader = {
    ...thing,
    redDryWet: 1,
    greenDryWet: 1,
    blueDryWet: 1,
    alphaDryWet: 1,
  };
  const isThreshold = settings?.mode === "threshold";
  return JSON.stringify({
    name: "Known picture",
    width: 360,
    height: 360,
    duration: 1,
    counter: 4,
    layers: [
      { ...layer, id: 1, type: "background", name: "white", color: "white" },
      {
        ...layer,
        id: 2,
        type: "video",
        name: "photo",
        imageHash: "photo",
        panX: 0.5,
        panY: 0.5,
        scale: 1,
        fillCanvas: true,
        rotation: 0,
      },
    ],
    shaders: [
      ...(settings
        ? [
            {
              ...shader,
              id: 5,
              type: "adjustment",
              name: "adjustment",
              gamma: 1,
              saturation: 1,
              red: 1,
              green: 1,
              blue: 1,
              alpha: 1,
              brightness: settings.brightness,
              contrast: settings.contrast,
            },
          ]
        : []),
      { ...shader, id: 3, type: "bnw", name: "bnw" },
      {
        ...shader,
        id: 4,
        type: "bayer_dithering",
        name: "dithering",
        levels: 2,
        matrixSize: 32,
        pixelSize,
        visible: !isThreshold,
      },
      ...(settings
        ? [
            {
              ...shader,
              id: 6,
              type: "posterize",
              name: "posterize",
              levels: 2,
              threshold: settings.threshold,
              visible: isThreshold,
            },
          ]
        : []),
    ],
    modulators: [],
    signals: [],
    assets: {
      photo: `data:image/png;base64,${photo.toString("base64")}`,
    },
  });
}

/** Black and white squares of one dot, for a picture of this many dots. */
export const checkerboardScene = async (
  width: number,
  height = width,
): Promise<string> =>
  makeScene(
    await makePhoto(width, height, (x, y) => ((x + y) % 2 === 0 ? 0 : 255)),
    1,
  );

export const blackScene = async (): Promise<string> =>
  makeScene(await makePhoto(800, 600, () => 0), 3);

/** From black to white, with the usual coarseness. */
export const gradientScene = async (): Promise<string> =>
  makeScene(await makeGradient(), 3);

/** The same photo, with every setting that the menu can change. */
export const sceneWithSettings = async (settings: Settings): Promise<string> =>
  makeScene(await makeGradient(), settings.pixelSize, settings);
