// Reads back what arrived at the pretend printer.

import { PARTS, Picture } from "./picture";

const PICTURE_COMMAND = [0x1d, 0x76, 0x30, 0x00];

/** The M110 starts at the label's top edge, so the white edge of 1 mm is sent too. */
const WHITE_ROWS_ABOVE = 8;

export type Print = {
  /** The size without the white rows above it, but with what is white beside it. */
  widthDots: number;
  heightDots: number;
  /** Row by row, "#" for each black dot and "." for each white one. */
  rows: string[];
  picture: Picture;
  /** How many bytes came before and after the picture. */
  before: number[];
  after: number[];
};

export function readPrint(bytes: number[]): Print {
  const start = bytes.findIndex((_, i) =>
    PICTURE_COMMAND.every((byte, j) => bytes[i + j] === byte),
  );
  if (start < 0) throw new Error("No picture arrived at the printer.");

  const [widthLow, widthHigh, heightLow, heightHigh] = bytes.slice(start + 4);
  const widthBytes = widthLow + widthHigh * 256;
  const widthDots = widthBytes * 8;
  const rowsSent = heightLow + heightHigh * 256;
  const end = start + 8 + widthBytes * rowsSent;
  const whiteBytes = WHITE_ROWS_ABOVE * widthBytes;
  if (bytes.slice(start + 8, start + 8 + whiteBytes).some((byte) => byte)) {
    throw new Error("The print has no white edge at the top.");
  }
  const dots = bytes.slice(start + 8 + whiteBytes, end);
  const heightDots = rowsSent - WHITE_ROWS_ABOVE;

  const isBlack = (x: number, y: number) =>
    (dots[y * widthBytes + (x >> 3)] & (0x80 >> (x & 7))) !== 0;
  const rows = Array.from({ length: heightDots }, (_, y) =>
    Array.from({ length: widthDots }, (_, x) =>
      isBlack(x, y) ? "#" : ".",
    ).join(""),
  );

  const parts = Array.from({ length: PARTS }, (_, row) =>
    Array.from({ length: PARTS }, (_, column) => {
      let white = 0;
      let count = 0;
      const [endY, endX] = [
        Math.round(((row + 1) * heightDots) / PARTS),
        Math.round(((column + 1) * widthDots) / PARTS),
      ];
      for (let y = Math.round((row * heightDots) / PARTS); y < endY; y++) {
        for (let x = Math.round((column * widthDots) / PARTS); x < endX; x++) {
          count++;
          if (!isBlack(x, y)) white++;
        }
      }
      return white / count;
    }),
  );

  return {
    widthDots,
    heightDots,
    rows,
    picture: new Picture(parts),
    before: bytes.slice(0, start),
    after: bytes.slice(end),
  };
}
