// Saved scenes with a known photo, to see what becomes of every dot.

import sharp from "sharp";

type Shade = (x: number, y: number) => number;

/** A photo of which each pixel has the given shade, from 0 (black) to 255. */
async function makePhoto(
  width: number,
  height: number,
  shade: Shade,
): Promise<string> {
  const pixels = Uint8Array.from({ length: width * height }, (_, i) =>
    shade(i % width, Math.floor(i / width)),
  );
  const photo = await sharp(pixels, { raw: { width, height, channels: 1 } })
    .png()
    .toBuffer();
  return `data:image/png;base64,${photo.toString("base64")}`;
}

/** A scene that was saved on a phone of 360 pixels wide, with only a photo. */
async function makeScene(photo: string, pixelSize: number): Promise<string> {
  const thing = { visible: true, signaledFields: {} };
  const layer = { ...thing, shaders: [], boundingBox: false };
  const shader = {
    ...thing,
    redDryWet: 1,
    greenDryWet: 1,
    blueDryWet: 1,
    alphaDryWet: 1,
  };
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
      { ...shader, id: 3, type: "bnw", name: "bnw" },
      {
        ...shader,
        id: 4,
        type: "bayer_dithering",
        name: "dithering",
        levels: 2,
        matrixSize: 32,
        pixelSize,
      },
    ],
    modulators: [],
    signals: [],
    assets: { photo },
  });
}

/** Black and white squares of one dot, for a picture of this many dots. */
export const checkerboardScene = async (size: number): Promise<string> =>
  makeScene(
    await makePhoto(size, size, (x, y) => ((x + y) % 2 === 0 ? 0 : 255)),
    1,
  );

/** From black to white, with the usual coarseness. */
export const gradientScene = async (): Promise<string> =>
  makeScene(await makePhoto(800, 600, (x, y) => ((x + y) / 1400) * 255), 3);
