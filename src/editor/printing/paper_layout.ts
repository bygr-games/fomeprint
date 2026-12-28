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
};

function getPictureSize(
  { shape, circleMm, widthMm, heightMm }: PaperSizeOption,
  printerWidth: number,
): { width: number; height: number } {
  if (shape === "round") {
    // Over the edge, without a white one.
    const size = Math.min((circleMm ?? widthMm) * DOTS_PER_MM, printerWidth);
    return { width: size, height: size };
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
  };
}
