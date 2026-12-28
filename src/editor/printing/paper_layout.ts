// How large the picture is on each paper, and where on it. Plain functions: no
// screen, Bluetooth or clock. Everything is in dots of the printer.

import type { PaperSizeOption } from "../helpers/paper_helper";

const DOTS_PER_MM = 8;
const WHITE_EDGE_MM = 1;

/** The M110. Until a printer is connected, the picture is made for this one. */
const USUAL_PRINTER_WIDTH = 384;

export type PaperLayout = {
  /** The size of the picture. */
  width: number;
  height: number;
  /** Where the picture is on its label. */
  left: number;
  top: number;
  labelWidth: number;
  labelHeight: number;
  /** Of round paper: where the sticker is on the picture. The rest is cut off. */
  circle?: { left: number; top: number; size: number };
};

function getPictureSize(
  { shape, widthMm, heightMm }: PaperSizeOption,
  printerWidth: number,
): { width: number; height: number } {
  if (shape === "round") {
    // The whole label, over the edge of the sticker, as far as the printer reaches.
    return {
      width: Math.min(widthMm * DOTS_PER_MM, printerWidth),
      height: heightMm * DOTS_PER_MM,
    };
  }

  const width = (widthMm - 2 * WHITE_EDGE_MM) * DOTS_PER_MM;
  if (width <= printerWidth) {
    return { width, height: (heightMm - 2 * WHITE_EDGE_MM) * DOTS_PER_MM };
  }
  return {
    width: printerWidth,
    height: Math.round((printerWidth * heightMm) / widthMm),
  };
}

function placeCircle(
  { shape, circleMm, widthMm }: PaperSizeOption,
  picture: { width: number; height: number },
): PaperLayout["circle"] {
  if (shape !== "round") {
    return undefined;
  }
  const size = (circleMm ?? widthMm) * DOTS_PER_MM;
  return {
    left: (picture.width - size) / 2,
    top: (picture.height - size) / 2,
    size,
  };
}

export function layOutPaper(
  paper: PaperSizeOption,
  printerWidth = USUAL_PRINTER_WIDTH,
): PaperLayout {
  const { width, height } = getPictureSize(paper, printerWidth);
  const labelWidth = paper.widthMm * DOTS_PER_MM;
  const labelHeight = paper.heightMm * DOTS_PER_MM;
  const top = Math.floor((labelHeight - height) / 2);
  return {
    width,
    height,
    left: Math.floor((labelWidth - width) / 2),
    // Without the white edge on top: white rows there make the print longer, and it has
    // to end before the gap between the labels.
    top: top <= WHITE_EDGE_MM * DOTS_PER_MM ? 0 : top,
    labelWidth,
    labelHeight,
    circle: placeCircle(paper, { width, height }),
  };
}
