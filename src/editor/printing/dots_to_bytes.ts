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
};

const DENSITY = 6;
const FEED_DOTS = 32;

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

function densityToHeatTime(density: number): number {
  const clamped = Math.max(1, Math.min(8, Math.round(density)));
  return 50 + Math.round(((clamped - 1) / 7) * 90);
}

function looksWidePrinter(deviceName: string): boolean {
  const upper = deviceName.toUpperCase();
  return upper.includes("M2") || upper.includes("M26") || upper.includes("M22");
}

export function getPrinterWidthBytes(deviceName: string): number {
  if (looksWidePrinter(deviceName)) {
    return WIDE_PRINTER_WIDTH_BYTES;
  }
  return DEFAULT_PRINTER_WIDTH_BYTES;
}

export function dotsToPrintJob(dots: Dots): PrintJob {
  return {
    before: [
      { bytes: CMD.INIT, waitMs: 100 },
      {
        bytes: CMD.HEAT_SETTINGS(7, densityToHeatTime(DENSITY), 2),
        waitMs: 30,
      },
      { bytes: CMD.DENSITY(DENSITY), waitMs: 50 },
      {
        bytes: CMD.RASTER_HEADER(dots.widthBytes, dots.heightLines),
        waitMs: 30,
      },
    ],
    dots: { bytes: dots.data, waitMs: 300 },
    after: [{ bytes: CMD.FEED(FEED_DOTS), waitMs: 500 }],
  };
}
