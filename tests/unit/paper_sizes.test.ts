import { pretendAppForEachTest } from "./pretend_app";
import { describe, expect, test } from "bun:test";
import {
  choosePaper,
  isPaperSelected,
  startWithRememberedPaper,
} from "../../src/editor/helpers/paper_choice";
import { NewStateCommand } from "../../src/editor/commands/new_state_command";
import { PAPER_SIZES } from "../../src/editor/helpers/paper_helper";
import { executeCommand } from "../../src/ktu/helpers/commands_manager";

const app = pretendAppForEachTest();

const selectedInMenu = () =>
  PAPER_SIZES.map(({ value }) => value).filter(isPaperSelected);

describe("the shape on the screen matches the paper's millimetres", () => {
  const SCREENS = [
    { name: "phone upright", innerWidth: 390, innerHeight: 844 },
    { name: "phone on its side", innerWidth: 844, innerHeight: 390 },
  ];

  for (const paper of PAPER_SIZES) {
    for (const { name, ...size } of SCREENS) {
      test(`${paper.label}, ${name}`, () => {
        Object.assign(app().window, size);
        app().load();
        choosePaper(paper.value);

        // As large as fits, to the nearest pixel.
        const scale = Math.min(
          size.innerWidth / paper.widthMm,
          size.innerHeight / paper.heightMm,
        );
        expect({
          width: app().get("editorScene.width"),
          height: app().get("editorScene.height"),
        }).toEqual({
          width: Math.round(paper.widthMm * scale),
          height: Math.round(paper.heightMm * scale),
        });
      });
    }
  }

  test("round paper is as wide as it is high", () => {
    const round = PAPER_SIZES.filter(({ shape }) => shape === "round");
    expect(round.length).toBeGreaterThan(0);
    for (const { widthMm, heightMm } of round) expect(widthMm).toBe(heightMm);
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
  expect(app().get("fomeprint.paperAspectRatio")).toBe(
    defaults[0].aspectRatio,
  );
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

  const DEFAULT = { value: "50x50", width: 390, height: 390 };
  const SQUARE = DEFAULT;
  const ROUND = { value: "40mm Round", width: 390, height: 390 };
  const OBLONG = { value: "50x80", width: 390, height: 624 };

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
