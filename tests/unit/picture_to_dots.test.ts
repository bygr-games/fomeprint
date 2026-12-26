import { describe, expect, test } from "bun:test";
import {
  fitToPrinterWidth,
  pictureToDots,
} from "../../src/editor/printing/picture_to_dots";
import {
  BLACK,
  TRANSPARENT,
  WHITE,
  checkerboard,
  picture,
  plain,
} from "./known_pictures";

describe("picture to dots", () => {
  test("black becomes dots", () => {
    const dots = pictureToDots(plain(16, 2, BLACK));
    expect(dots.widthBytes).toBe(2);
    expect(dots.heightLines).toBe(2);
    expect([...dots.data]).toEqual([0xff, 0xff, 0xff, 0xff]);
  });

  test("white stays empty", () => {
    expect([...pictureToDots(plain(16, 2, WHITE)).data]).toEqual([0, 0, 0, 0]);
  });

  test("transparent counts as white", () => {
    expect([...pictureToDots(plain(16, 2, TRANSPARENT)).data]).toEqual([
      0, 0, 0, 0,
    ]);
  });

  test("a checkerboard alternates", () => {
    const { data } = pictureToDots(checkerboard(16, 3, 1));
    expect([...data]).toEqual([0xaa, 0xaa, 0x55, 0x55, 0xaa, 0xaa]);
  });

  test("the leftmost dot is the highest bit", () => {
    const { data } = pictureToDots(
      picture(16, 1, (x) => (x === 0 || x === 9 ? BLACK : WHITE)),
    );
    expect([...data]).toEqual([0x80, 0x40]);
  });

  test("only what is dark enough becomes a dot", () => {
    const { data } = pictureToDots(
      picture(8, 1, (x) =>
        [
          [149, 149, 149, 255] as const, // just dark enough
          [151, 151, 151, 255] as const, // just too light
          [255, 0, 0, 255] as const, // red is dark
          [0, 255, 0, 255] as const, // green is nearly as dark as the limit
          [0, 0, 255, 255] as const, // blue is dark
          [255, 255, 0, 255] as const, // yellow is light
          [0, 0, 0, 128] as const, // half transparent black is dark
          [0, 0, 0, 90] as const, // mostly transparent black is light
        ][x].slice() as [number, number, number, number],
      ),
    );
    expect(data[0].toString(2)).toBe("10111010");
  });
});

describe("size on the printer", () => {
  test("a picture is scaled to the printer's width and keeps its shape", () => {
    expect(fitToPrinterWidth(768, 500, 48)).toEqual({ width: 384, height: 250 });
    expect(fitToPrinterWidth(100, 100, 72)).toEqual({ width: 576, height: 576 });
  });

  test("a very flat picture is still one line high", () => {
    expect(fitToPrinterWidth(2000, 1, 48)).toEqual({ width: 384, height: 1 });
  });
});
