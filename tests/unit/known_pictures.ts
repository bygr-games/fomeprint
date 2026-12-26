import type { Picture } from "../../src/editor/printing/picture_to_dots";

type Color = [red: number, green: number, blue: number, alpha: number];

export const BLACK: Color = [0, 0, 0, 255];
export const WHITE: Color = [255, 255, 255, 255];
export const TRANSPARENT: Color = [0, 0, 0, 0];

export function picture(
  width: number,
  height: number,
  colorAt: (x: number, y: number) => Color,
): Picture {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      pixels.set(colorAt(x, y), (y * width + x) * 4);
    }
  }
  return { pixels, width, height };
}

export const plain = (width: number, height: number, color: Color) =>
  picture(width, height, () => color);

export const checkerboard = (width: number, height: number, square: number) =>
  picture(width, height, (x, y) =>
    (Math.floor(x / square) + Math.floor(y / square)) % 2 === 0
      ? BLACK
      : WHITE,
  );

/** Every kind of colour and transparency, the same on every run. */
export function noise(width: number, height: number): Picture {
  let seed = 1;
  const next = () => {
    seed = (seed * 48271) % 2147483647;
    return seed & 0xff;
  };
  return picture(width, height, () => [next(), next(), next(), next()]);
}

/** Stands in for the browser's scaling: takes the nearest pixel. */
export function scale(source: Picture, width: number, height: number): Picture {
  return picture(width, height, (x, y) => {
    const sx = Math.floor((x * source.width) / width);
    const sy = Math.floor((y * source.height) / height);
    const at = (sy * source.width + sx) * 4;
    const [r, g, b, a] = source.pixels.subarray(at, at + 4);
    return [r, g, b, a];
  });
}
