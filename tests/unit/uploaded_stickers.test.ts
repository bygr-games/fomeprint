import { pretendAppForEachTest } from "./pretend_app";
import { describe, expect, test } from "bun:test";
import { SetFomeprintStageCommand } from "../../src/editor/commands/fomeprint/set_fomeprint_stage_command";
import {
  addUploadedSticker,
  getCategories,
  removeUploadedSticker,
} from "../../src/editor/managers/store_manager";
import { executeCommand } from "../../src/ktu/helpers/commands_manager";

const app = pretendAppForEachTest();

// Written out: people have stickers saved under it.
const KEY = "fomeprint.uploadedStickers";
const CAT = "data:image/png;base64,Y2F0";
const DOG = "data:image/png;base64,ZG9n";

const guestMessage = () => app().get("fomeprint.stickerMessage");
const uploaded = () =>
  getCategories().find(({ id }) => id === "uploaded")?.assets;

test("there are none at first", () => {
  app().load();
  expect(uploaded()).toEqual([]);
});

test("they come back after a reload, the newest first", () => {
  app().load();
  addUploadedSticker(CAT);
  addUploadedSticker(DOG);
  expect(uploaded()).toEqual([DOG, CAT]);
  app().load();
  expect(uploaded()).toEqual([DOG, CAT]);
});

test("the same picture twice is one sticker", () => {
  app().load();
  addUploadedSticker(CAT);
  addUploadedSticker(DOG);
  addUploadedSticker(CAT);
  app().load();
  expect(uploaded()).toEqual([CAT, DOG]);
});

test("a removed one stays away after a reload", () => {
  app().load();
  addUploadedSticker(CAT);
  addUploadedSticker(DOG);
  removeUploadedSticker(CAT);
  app().load();
  expect(uploaded()).toEqual([DOG]);
});

test("they are read from where people have them saved", () => {
  app().storage.setItem(KEY, JSON.stringify([CAT, DOG]));
  app().load();
  expect(uploaded()).toEqual([CAT, DOG]);
});

describe("when the storage is full", () => {
  const large = `data:image/png;base64,${"A".repeat(1000)}`;

  test("a new one gives a message and can still be used", () => {
    app().load();
    app().storage.capacity = 500;
    addUploadedSticker(large);
    expect(app().messages).toEqual([
      "Could not save uploaded stickers to local storage.",
    ]);
    expect(uploaded()).toEqual([large]);
    expect(guestMessage()).toBe(
      "This sticker can't be saved for next time: the storage is full.",
    );
  });

  test("the message goes away once everything is saved again", () => {
    app().load();
    app().storage.capacity = 500;
    addUploadedSticker(CAT);
    expect(guestMessage()).toBe("");
    addUploadedSticker(large);
    expect(guestMessage()).not.toBe("");
    removeUploadedSticker(large);
    expect(guestMessage()).toBe("");
  });

  test("the message goes away on the next screen", () => {
    app().load();
    app().storage.capacity = 500;
    addUploadedSticker(large);
    expect(guestMessage()).not.toBe("");
    executeCommand(new SetFomeprintStageCommand(3));
    expect(guestMessage()).toBe("");
  });

  test("the ones saved before still come back after a reload", () => {
    app().load();
    app().storage.capacity = 500;
    addUploadedSticker(CAT);
    expect(app().messages).toEqual([]);
    addUploadedSticker(large);
    app().load();
    expect(uploaded()).toEqual([CAT]);
  });

  test("a small one is saved after one that didn't fit", () => {
    app().load();
    app().storage.capacity = 500;
    addUploadedSticker(large);
    addUploadedSticker(CAT);
    addUploadedSticker(DOG);
    // Said once, and only about the one that didn't fit.
    expect(app().messages).toHaveLength(1);
    expect(guestMessage()).toBe("");
    expect(uploaded()).toEqual([DOG, CAT, large]);
    app().load();
    expect(uploaded()).toEqual([DOG, CAT]);
  });

  test("a saved one stays away once removed, whatever didn't fit", () => {
    app().load();
    app().storage.capacity = 500;
    addUploadedSticker(CAT);
    addUploadedSticker(DOG);
    addUploadedSticker(large);
    removeUploadedSticker(CAT);
    expect(app().messages).toHaveLength(1);
    expect(guestMessage()).not.toBe("");
    app().load();
    expect(uploaded()).toEqual([DOG]);
  });

  test("one that never fitted stays away once removed", () => {
    app().load();
    app().storage.capacity = 500;
    addUploadedSticker(large);
    addUploadedSticker(CAT);
    removeUploadedSticker(large);
    app().storage.capacity = Infinity;
    addUploadedSticker(DOG);
    app().load();
    expect(uploaded()).toEqual([DOG, CAT]);
  });

  test("removing one makes room for one that didn't fit", () => {
    const [first, second, third] = ["B", "C", "D"].map(
      (letter) => `data:image/png;base64,${letter.repeat(400)}`,
    );
    app().load();
    app().storage.capacity = 1000;
    addUploadedSticker(first);
    addUploadedSticker(second);
    addUploadedSticker(third);
    expect(guestMessage()).not.toBe("");
    removeUploadedSticker(first);
    expect(guestMessage()).toBe("");
    app().load();
    expect(uploaded()).toEqual([third, second]);
  });

  test("the message goes away with its sticker, also when another didn't fit", () => {
    const larger = `${large}AAAA`;
    app().load();
    app().storage.capacity = 500;
    addUploadedSticker(large);
    addUploadedSticker(larger);
    expect(app().messages).toHaveLength(2);
    removeUploadedSticker(larger);
    expect(guestMessage()).toBe("");
    expect(uploaded()).toEqual([large]);
  });
});

describe("broken values are ignored", () => {
  for (const broken of ["", "abc", "[", "null", "{}", `"${CAT}"`]) {
    test(`instead of a list: ${broken || "nothing"}`, () => {
      app().storage.setItem(KEY, broken);
      app().load();
      expect(uploaded()).toEqual([]);
    });
  }

  test("inside the list: the good ones stay", () => {
    app().storage.setItem(
      KEY,
      JSON.stringify([CAT, null, 7, "", "https://example.com/a.png", DOG]),
    );
    app().load();
    expect(uploaded()).toEqual([CAT, DOG]);
  });
});
