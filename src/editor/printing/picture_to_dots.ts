// From a picture to the dots that are printed. Plain functions: no screen,
// Bluetooth or clock.

export type Picture = {
  /** Red, green, blue and alpha of each pixel, row by row. */
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
};

export type Dots = {
  /** One bit per dot, row by row, leftmost dot in the highest bit. 1 is black. */
  data: Uint8Array;
  widthBytes: number;
  heightLines: number;
};

/** Pixels darker than this (0 to 255) become black dots. */
const BLACK_BELOW = 150;

/** Where the picture goes on the paper. */
type Place = {
  /** How many dots the printer has side by side; the picture goes in the middle. */
  printerWidth?: number;
  whiteRowsAbove?: number;
};

/** Every pixel of the picture becomes one dot. */
export function pictureToDots(
  { pixels, width, height }: Picture,
  { printerWidth = width, whiteRowsAbove = 0 }: Place = {},
): Dots {
  const widthBytes = Math.ceil(printerWidth / 8);
  const heightLines = whiteRowsAbove + height;
  const data = new Uint8Array(widthBytes * heightLines);
  const left = Math.floor((printerWidth - width) / 2);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = (y * width + x) * 4;
      const alpha = pixels[px + 3] / 255;
      const r = pixels[px];
      const g = pixels[px + 1];
      const b = pixels[px + 2];

      // Blend toward white for transparent pixels before thresholding.
      const blended =
        (r * 0.299 + g * 0.587 + b * 0.114) * alpha + 255 * (1 - alpha);

      if (blended < BLACK_BELOW) {
        const column = left + x;
        data[(whiteRowsAbove + y) * widthBytes + (column >> 3)] |=
          1 << (7 - (column & 7));
      }
    }
  }

  return { data, widthBytes, heightLines };
}
