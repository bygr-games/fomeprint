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

/** The size a picture gets when it is scaled to the printer's full width. */
export function fitToPrinterWidth(
  pictureWidth: number,
  pictureHeight: number,
  printerWidthBytes: number,
): { width: number; height: number } {
  const width = printerWidthBytes * 8;
  const scale = width / pictureWidth;
  return { width, height: Math.max(1, Math.round(pictureHeight * scale)) };
}

export function pictureToDots({ pixels, width, height }: Picture): Dots {
  const widthBytes = Math.ceil(width / 8);
  const data = new Uint8Array(widthBytes * height);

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
        data[y * widthBytes + (x >> 3)] |= 1 << (7 - (x & 7));
      }
    }
  }

  return { data, widthBytes, heightLines: height };
}
