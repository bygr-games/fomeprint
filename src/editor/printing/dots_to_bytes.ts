// From dots to the bytes the printer understands. Plain functions: no screen,
// Bluetooth or clock. The pauses the printer needs are only written down here;
// whoever sends the bytes does the waiting.

import type { Dots } from "./picture_to_dots";

export type PrinterCommand = {
  bytes: Uint8Array;
  /** How long to wait after sending it, in milliseconds. */
  waitMs: number;
};

export type PrintJob = {
  before: PrinterCommand[];
  dots: PrinterCommand;
  after: PrinterCommand[];
  /**
   * How long the paper can still be moving after the last command, in milliseconds.
   * Only for when the printer doesn't say itself that it is done.
   */
  longestPrintMs: number;
};

const DENSITY = 6; // from 1 to 8
const FEED_DOTS = 32;

const M110_SPEED = 5;
const M110_DENSITY = 13; // from 1 to 15; meant to be as dark as 6 of 8 above
const M110_LABELS_WITH_GAPS = 0x0a;

// Reviews of the M110 measure 15 mm/s or more, at 8 rows per mm. This is 10 mm/s, and
// a little for moving to the next label.
const LONGEST_MS_PER_ROW = 12.5;
const LONGEST_FEED_MS = 2000;

const DEFAULT_PRINTER_WIDTH_BYTES = 48;
const WIDE_PRINTER_WIDTH_BYTES = 72;

const CMD = {
  INIT: new Uint8Array([0x1b, 0x40]),
  FEED: (dots: number) => new Uint8Array([0x1b, 0x4a, dots & 0xff]),
  DENSITY: (level: number) => new Uint8Array([0x1d, 0x7c, level & 0xff]),
  HEAT_SETTINGS: (maxDots: number, heatTime: number, heatInterval: number) =>
    new Uint8Array([
      0x1b,
      0x37,
      maxDots & 0xff,
      heatTime & 0xff,
      heatInterval & 0xff,
    ]),
  RASTER_HEADER: (widthBytes: number, heightLines: number) =>
    new Uint8Array([
      0x1d,
      0x76,
      0x30,
      0x00,
      widthBytes & 0xff,
      (widthBytes >> 8) & 0xff,
      heightLines & 0xff,
      (heightLines >> 8) & 0xff,
    ]),
};

const M110_CMD = {
  SPEED: (speed: number) => new Uint8Array([0x1b, 0x4e, 0x0d, speed & 0xff]),
  DENSITY: (level: number) => new Uint8Array([0x1b, 0x4e, 0x04, level & 0xff]),
  MEDIA_TYPE: (type: number) => new Uint8Array([0x1f, 0x11, type & 0xff]),
  /** Ends the print and moves to the start of the next label. */
  FOOTER: new Uint8Array([0x1f, 0xf0, 0x05, 0x00, 0x1f, 0xf0, 0x03, 0x00]),
};

// Printers of other models carry the model at the start of their Bluetooth name.
const BRAND = "^(?:PHOMEMO|MR\\.IN)?[^A-Z0-9]*";
const WIDE_MODEL = new RegExp(`${BRAND}(?:M2|PM241)`, "i");
const OTHER_NARROW_MODEL = new RegExp(
  `${BRAND}(?:M0[234]|T02|A30|P12|PM[- ]241|D30|D35|D50|D110|Q30)(?!\\d)`,
  "i",
);

function densityToHeatTime(density: number): number {
  const clamped = Math.max(1, Math.min(8, Math.round(density)));
  return 50 + Math.round(((clamped - 1) / 7) * 90);
}

function looksWidePrinter(deviceName: string): boolean {
  return WIDE_MODEL.test(deviceName);
}

/**
 * An M110 can call itself something like a serial number, so every name that
 * isn't known to be another model counts as an M110.
 */
export function isM110(deviceName: string): boolean {
  return !looksWidePrinter(deviceName) && !OTHER_NARROW_MODEL.test(deviceName);
}

export function getPrinterWidthBytes(deviceName: string): number {
  if (looksWidePrinter(deviceName)) {
    return WIDE_PRINTER_WIDTH_BYTES;
  }
  return DEFAULT_PRINTER_WIDTH_BYTES;
}

export function dotsToPrintJob(dots: Dots, deviceName: string): PrintJob {
  const header: PrinterCommand = {
    bytes: CMD.RASTER_HEADER(dots.widthBytes, dots.heightLines),
    waitMs: 30,
  };
  const longestPrintMs =
    LONGEST_FEED_MS + Math.ceil(dots.heightLines * LONGEST_MS_PER_ROW);

  if (isM110(deviceName)) {
    return {
      before: [
        { bytes: M110_CMD.SPEED(M110_SPEED), waitMs: 30 },
        { bytes: M110_CMD.DENSITY(M110_DENSITY), waitMs: 30 },
        { bytes: M110_CMD.MEDIA_TYPE(M110_LABELS_WITH_GAPS), waitMs: 30 },
        header,
      ],
      dots: { bytes: dots.data, waitMs: 300 },
      after: [{ bytes: M110_CMD.FOOTER, waitMs: 500 }],
      longestPrintMs,
    };
  }

  return {
    before: [
      { bytes: CMD.INIT, waitMs: 100 },
      {
        bytes: CMD.HEAT_SETTINGS(7, densityToHeatTime(DENSITY), 2),
        waitMs: 30,
      },
      { bytes: CMD.DENSITY(DENSITY), waitMs: 50 },
      header,
    ],
    dots: { bytes: dots.data, waitMs: 300 },
    after: [{ bytes: CMD.FEED(FEED_DOTS), waitMs: 500 }],
    longestPrintMs,
  };
}
