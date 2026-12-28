import { describe, expect, test } from "bun:test";
import { PAPER_SIZES } from "../../src/editor/helpers/paper_helper";
import { layOutPaper } from "../../src/editor/printing/paper_layout";
import { BLACK, plain } from "./known_pictures";
import { choosePretendPrinter } from "./print_on_pretend_printer";

const DOTS_PER_MM = 8;
const RASTER_HEADER = "1d763000";

/** Where the black of a print is, in dots from the top left of what was sent. */
function findBlack(bytes: number[]) {
  const all = new Uint8Array(bytes);
  const header = all.toHex().indexOf(RASTER_HEADER) / 2;
  const view = new DataView(all.buffer, header + 4);
  const widthBytes = view.getUint16(0, true);
  const rows = view.getUint16(2, true);
  const dots = all.subarray(header + 8);

  const [columnsWithBlack, rowsWithBlack] = [new Set<number>(), new Set<number>()];
  for (let i = 0; i < widthBytes * 8 * rows; i++) {
    if (dots[i >> 3] & (0x80 >> (i & 7))) {
      columnsWithBlack.add(i % (widthBytes * 8));
      rowsWithBlack.add(Math.floor(i / (widthBytes * 8)));
    }
  }
  return {
    width: columnsWithBlack.size,
    height: rowsWithBlack.size,
    left: Math.min(...columnsWithBlack),
    top: Math.min(...rowsWithBlack),
    rows,
  };
}

async function printBlackOn(value: string, printerName: string) {
  const paper = PAPER_SIZES.find((paper) => paper.value === value)!;
  const { printer, print, pretend } = await choosePretendPrinter({
    name: printerName,
  });
  const layout = layOutPaper(paper, printer.getWidthDots());
  await print(plain(layout.width, layout.height, BLACK), layout.top);
  return { paper, ...findBlack(pretend.bytes) };
}

describe("the print has the right size and place for its paper", () => {
  // Paper; width and height of the picture; white to its left, within the 384 dots
  // of the M110, and above it.
  const PRINTS: [string, number, number, number, number][] = [
    ["12x40", 80, 304, 152, 0],
    ["15x30", 104, 224, 140, 0],
    ["20x30", 144, 224, 120, 0],
    ["25x50", 184, 384, 100, 0],
    ["30x20", 224, 144, 80, 0],
    ["30x40", 224, 304, 80, 0],
    ["40x30", 304, 224, 40, 0],
    ["40x60", 304, 464, 40, 0],
    ["50x25", 384, 184, 0, 0],
    ["50x30", 384, 224, 0, 0],
    ["50x50", 384, 384, 0, 0],
    ["50x80", 384, 624, 0, 0],
    // Wider than the M110 prints: in the middle of the paper.
    ["60x40", 384, 256, 0, 32],
    // Round: over the edge. The last is a sticker of 48 mm on a label of 50 mm, which
    // is black from its first row to its last.
    ["20mm Round", 160, 160, 112, 0],
    ["30mm Round", 240, 240, 72, 0],
    ["40mm Round", 320, 320, 32, 0],
    ["50mm Round", 384, 400, 0, 0],
  ];

  test("every paper is here", () => {
    expect(PRINTS.map(([value]) => value)).toEqual(
      PAPER_SIZES.map(({ value }) => value),
    );
  });

  for (const [value, width, height, left, top] of PRINTS) {
    test(value, async () => {
      const { paper, rows, ...black } = await printBlackOn(value, "M110");
      expect(black).toEqual({ width, height, left, top });
      expect(rows).toBe(top + height); // no white rows after it
      // Higher than the label, and the printer may skip the next one.
      expect(rows).toBeLessThanOrEqual(paper.heightMm * DOTS_PER_MM);
    });
  }

  for (const [value, width, height, left, top] of [
    ["50x50", 384, 384, 96, 0],
    ["60x40", 464, 304, 56, 0],
    ["50mm Round", 400, 400, 88, 0],
  ] as const) {
    test(`${value}, on a printer of 72 mm`, async () => {
      const { width: w, height: h, left: l, top: t } = await printBlackOn(value, "M220");
      expect([w, h, l, t]).toEqual([width, height, left, top]);
    });
  }
});

describe("where a round sticker is on its picture", () => {
  for (const [value, printerWidth, circle] of [
    // As large as the picture.
    ["20mm Round", 384, { left: 0, top: 0, size: 160 }],
    ["30mm Round", 384, { left: 0, top: 0, size: 240 }],
    ["40mm Round", 384, { left: 0, top: 0, size: 320 }],
    // 1 mm of the picture is cut off above and below, and at the sides if it fits.
    ["50mm Round", 384, { left: 0, top: 8, size: 384 }],
    ["50mm Round", 576, { left: 8, top: 8, size: 384 }],
    ["50x50", 384, undefined],
  ] as const) {
    test(`${value}, on a printer of ${printerWidth} dots`, () => {
      const paper = PAPER_SIZES.find((paper) => paper.value === value)!;
      expect(layOutPaper(paper, printerWidth).circle).toEqual(circle);
    });
  }
});
