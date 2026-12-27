import { pretendAppForEachTest } from "./pretend_app";
import { describe, expect, test } from "bun:test";
import {
  choosePaper,
  isPaperSelected,
  startWithRememberedPaper,
} from "../../src/editor/helpers/paper_choice";
import { NewStateCommand } from "../../src/editor/commands/new_state_command";
import { PAPER_SIZES } from "../../src/editor/helpers/paper_helper";
import { getDotSizeOnScreen } from "../../src/editor/helpers/viewport_fit";
import { layOutPaper } from "../../src/editor/printing/paper_layout";
import { executeCommand } from "../../src/ktu/helpers/commands_manager";

const app = pretendAppForEachTest();

const selectedInMenu = () =>
  PAPER_SIZES.map(({ value }) => value).filter(isPaperSelected);

describe("the scene has the size of the print, whatever the screen", () => {
  const SCREENS = [
    { innerWidth: 320, innerHeight: 568, devicePixelRatio: 2 },
    { innerWidth: 390, innerHeight: 844, devicePixelRatio: 3 },
    { innerWidth: 1440, innerHeight: 900, devicePixelRatio: 1 },
  ];
  for (const screen of SCREENS) {
    test(`${screen.innerWidth}x${screen.innerHeight}`, () => {
      Object.assign(app().window, screen);
      app().load();
      for (const paper of PAPER_SIZES) {
        choosePaper(paper.value);
        const { width, height } = layOutPaper(paper);
        expect(app().get("editorScene.width")).toBe(width);
        expect(app().get("editorScene.height")).toBe(height);
      }
    });
  }
});

test("round paper is as wide as it is high", () => {
  const round = PAPER_SIZES.filter(({ shape }) => shape === "round");
  expect(round.length).toBeGreaterThan(0);
  for (const { widthMm, heightMm } of round) expect(widthMm).toBe(heightMm);
});

describe("how large a dot is on the screen", () => {
  const getDotSize = (
    screen: [width: number, height: number, pixelsPerCssPixel: number],
    paper: [width: number, height: number],
  ) => {
    const [innerWidth, innerHeight, devicePixelRatio] = screen;
    Object.assign(app().window, { innerWidth, innerHeight, devicePixelRatio });
    return getDotSizeOnScreen(...paper);
  };

  test("a whole number of the screen's pixels, when that costs little", () => {
    expect(getDotSize([390, 844, 3], [384, 384])).toBe(1);
    expect(getDotSize([430, 932, 3], [400, 400])).toBe(1);
    expect(getDotSize([390, 844, 3], [160, 160])).toBeCloseTo(7 / 3);
  });

  test("or else the paper is as wide as the screen", () => {
    expect(getDotSize([390, 844, 3], [400, 400]) * 400).toBeCloseTo(390);
    expect(getDotSize([320, 568, 2], [400, 400]) * 400).toBeCloseTo(320);
  });

  test("or as high", () => {
    expect(getDotSize([844, 390, 3], [400, 640]) * 640).toBeCloseTo(390);
  });
});

test("every paper has its own name in the menu", () => {
  for (const key of ["value", "label"] as const) {
    expect(new Set(PAPER_SIZES.map((paper) => paper[key])).size).toBe(
      PAPER_SIZES.length,
    );
  }
});

test("there is one default, and the app starts with it", () => {
  const defaults = PAPER_SIZES.filter(({ isDefault }) => isDefault);
  expect(defaults.length).toBe(1);

  app().load();
  expect(app().get("fomeprint.paperSize")).toBe(defaults[0].value);
  expect(selectedInMenu()).toEqual([defaults[0].value]);
});

test("the menu keeps showing the chosen paper", () => {
  app().load();
  choosePaper("30x40");
  expect(selectedInMenu()).toEqual(["30x40"]);
});

describe("the phone remembers its paper", () => {
  // Written out: people have their paper saved under it.
  const KEY = "fomeprint.paperSize";

  const DEFAULT = { value: "50x50", width: 384, height: 384 };
  const SQUARE = DEFAULT;
  const ROUND = { value: "40mm Round", width: 320, height: 320 };
  const OBLONG = { value: "50x80", width: 384, height: 624 };

  const expectPaper = ({ value, width, height }: typeof DEFAULT) => {
    expect(selectedInMenu()).toEqual([value]);
    expect({
      width: app().get("editorScene.width"),
      height: app().get("editorScene.height"),
    }).toEqual({ width, height });
  };

  for (const [paper, before] of [
    [SQUARE, OBLONG],
    [ROUND, OBLONG],
    [OBLONG, ROUND],
  ]) {
    test(`${paper.value}, after a reload and a reset`, () => {
      app().load();
      choosePaper(before.value);
      app().load();
      expectPaper(before);

      choosePaper(paper.value);
      app().load();
      expectPaper(paper);
      executeCommand(new NewStateCommand());
      expectPaper(paper);
    });

    test(`${paper.value}, read from where people have it saved`, () => {
      app().storage.setItem(KEY, before.value);
      app().load();
      expectPaper(before);
      app().storage.setItem(KEY, paper.value);
      app().load();
      expectPaper(paper);
    });
  }

  for (const unknown of ["", "abc", "50X80", "50x80mm", "1"]) {
    test(`the unknown paper "${unknown}" becomes the default`, () => {
      app().storage.setItem(KEY, OBLONG.value);
      app().load();
      expectPaper(OBLONG);
      app().storage.setItem(KEY, unknown);
      app().load();
      expectPaper(DEFAULT);
    });
  }

  test("still changes when the storage is full, with a message", () => {
    app().load();
    app().storage.capacity = 0;
    choosePaper(OBLONG.value);
    expectPaper(OBLONG);
    expect(app().messages).toContain(
      "Could not save the paper size to local storage.",
    );
    executeCommand(new NewStateCommand());
    expectPaper(OBLONG);
  });

  test("starts and changes when the browser blocks storage", () => {
    app().load();
    choosePaper(OBLONG.value);
    Object.defineProperty(app().window, "localStorage", {
      get: () => {
        throw new DOMException("Access is denied.", "SecurityError");
      },
    });
    startWithRememberedPaper();
    expect(selectedInMenu()).toEqual([DEFAULT.value]);
    choosePaper(OBLONG.value);
    expectPaper(OBLONG);
  });
});
