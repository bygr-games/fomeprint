import { describe, expect, test } from "bun:test";
import {
  dotsToPrintJob,
  getPrinterWidthBytes,
} from "../../src/editor/printing/dots_to_bytes";

describe("dots to bytes", () => {
  test("the dots go out unchanged, between the commands", () => {
    const data = new Uint8Array([1, 2, 3, 4]);
    const job = dotsToPrintJob({ data, widthBytes: 2, heightLines: 2 });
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
    const { before } = dotsToPrintJob({
      data: new Uint8Array(48 * 0x0190),
      widthBytes: 48,
      heightLines: 0x0190,
    });
    expect(before[3].bytes.toHex()).toBe("1d76300030009001");
  });
});

test("the M110 is 48 bytes wide, the M2 series 72", () => {
  expect(getPrinterWidthBytes("M110")).toBe(48);
  expect(getPrinterWidthBytes("")).toBe(48);
  expect(getPrinterWidthBytes("m220")).toBe(72);
});
