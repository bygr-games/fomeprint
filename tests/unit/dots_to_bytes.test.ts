import { describe, expect, test } from "bun:test";
import {
  dotsToPrintJob,
  getPrinterWidthBytes,
  isM110,
} from "../../src/editor/printing/dots_to_bytes";

describe("dots to bytes", () => {
  const dots = {
    data: new Uint8Array([1, 2, 3, 4]),
    widthBytes: 2,
    heightLines: 2,
  };

  test("the M110: the dots go out unchanged, between its own commands", () => {
    const job = dotsToPrintJob(dots, "M110");
    expect(job.before.map(({ bytes }) => bytes.toHex())).toEqual([
      "1b4e0d05",
      "1b4e040d",
      "1f110a",
      "1d76300002000200",
    ]);
    expect(job.dots.bytes.toHex()).toBe("01020304");
    expect(job.after.map(({ bytes }) => bytes.toHex())).toEqual([
      "1ff005001ff00300",
    ]);
  });

  test("other printers: the same, between the general commands", () => {
    const job = dotsToPrintJob(dots, "M220");
    expect(job.before.map(({ bytes }) => bytes.toHex())).toEqual([
      "1b40",
      "1b37077202",
      "1d7c06",
      "1d76300002000200",
    ]);
    expect(job.dots.bytes.toHex()).toBe("01020304");
    expect(job.after.map(({ bytes }) => bytes.toHex())).toEqual(["1b4a20"]);
  });

  test("a height over 255 lines takes two bytes", () => {
    const { before } = dotsToPrintJob(
      {
        data: new Uint8Array(48 * 0x0190),
        widthBytes: 48,
        heightLines: 0x0190,
      },
      "M110",
    );
    expect(before[3].bytes.toHex()).toBe("1d76300030009001");
  });
});

test("the M110 is 48 bytes wide, the M2 series 72", () => {
  expect(getPrinterWidthBytes("M110")).toBe(48);
  expect(getPrinterWidthBytes("")).toBe(48);
  expect(getPrinterWidthBytes("m220")).toBe(72);
});

describe("which printer it is", () => {
  // Made-up serial numbers; some have the name of another model inside.
  for (const name of [
    "M110",
    "M110S",
    "M120",
    "",
    "Unknown",
    "Phomemo",
    "Q199E00000000M2",
    "Q3012345",
    "M110_M220",
  ]) {
    test(`"${name}" is an M110`, () => {
      expect(isM110(name)).toBe(true);
      expect(getPrinterWidthBytes(name)).toBe(48);
    });
  }

  for (const name of ["M200", "M220", "m221", "M250", "M260-1", "Phomemo M220", "Mr.in_M260", "PM241"]) {
    test(`"${name}" is another model, and wide`, () => {
      expect(isM110(name)).toBe(false);
      expect(getPrinterWidthBytes(name)).toBe(72);
    });
  }

  for (const name of ["M02", "M02 Pro", "M03", "M04AS", "T02", "A30", "P12 Pro", "PM-241-BT", "D30", "D110", "Q30S"]) {
    test(`"${name}" is another model, and not wide`, () => {
      expect(isM110(name)).toBe(false);
      expect(getPrinterWidthBytes(name)).toBe(48);
    });
  }
});
