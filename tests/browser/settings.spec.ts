// The settings of the picture, in the menu below it, whichever scene is open.

import { expect, test, type Fomeprint } from "./fomeprint";
import {
  gradientPicture,
  sceneWithSettings,
  type Settings,
} from "./known_scenes";

const SCENE = "scene.fomeprint.red";

// Nowhere the values that a new scene has, or that the menu shows without one.
const FIRST: Settings = {
  brightness: 0.8,
  contrast: 1.5,
  pixelSize: 2,
  threshold: 0.35,
  mode: "dither",
};
const FIRST_SHOWN = { Brightness: 4, Contrast: 6, "Pixel Size": 2 };

const SECOND: Settings = {
  brightness: 1.5,
  contrast: 0.8,
  pixelSize: 4,
  threshold: 0.25,
  mode: "threshold",
};
const SECOND_SHOWN = { Brightness: 6, Contrast: 4, "Threshold Level": 6 };

const NEW_SHOWN = { Brightness: 7, Contrast: 7, "Pixel Size": 3 };

type Shown = Record<string, number>;

const rowOf = (app: Fomeprint, name: string) =>
  app.page.locator(".stage-control-row").filter({ hasText: name });

const switchOf = (app: Fomeprint) =>
  app.page.getByRole("checkbox", { name: "Dither/Threshold" });

/** Exactly these settings are in the menu, with these values. */
async function showsSettings(app: Fomeprint, shown: Shown): Promise<void> {
  const isThreshold = "Threshold Level" in shown;
  await expect(switchOf(app)).toBeChecked({ checked: isThreshold });
  for (const [name, value] of Object.entries(shown)) {
    await expect(
      rowOf(app, name).locator(".stage-control-value"),
      name,
    ).toHaveText(String(value));
  }
  const other = isThreshold ? "Pixel Size" : "Threshold Level";
  await expect(rowOf(app, other)).toHaveCount(0);
}

const allDots = async (app: Fomeprint) => (await app.dots()).join("\n");

/** Presses + and then - of each setting: the dots change, and change back. */
async function changesPicture(app: Fomeprint, shown: Shown): Promise<void> {
  await showsSettings(app, shown);
  const before = await allDots(app);
  for (const [name, value] of Object.entries(shown)) {
    await test.step(name, async () => {
      const press = (sign: string) =>
        rowOf(app, name).getByRole("button", { name: sign, exact: true }).click();
      await press("+");
      await showsSettings(app, { ...shown, [name]: value + 1 });
      expect((await allDots(app)) !== before, "other dots").toBe(true);
      await press("-");
      await showsSettings(app, shown);
      expect((await allDots(app)) === before, "the same dots").toBe(true);
    });
  }
}

/** Changes to the other mode: the dots change too. */
async function changesMode(app: Fomeprint, shown: Shown): Promise<void> {
  const before = await allDots(app);
  await app.page.locator(".extra-settings-switch").click();
  await showsSettings(app, shown);
  expect((await allDots(app)) !== before, "other dots").toBe(true);
}

async function openScene(app: Fomeprint, settings: Settings): Promise<void> {
  await app.openFile(SCENE, await sceneWithSettings(settings));
  await expect(app.button("Stickers")).toBeVisible();
}

test("each setting changes the scene that was opened", async ({ app }) => {
  await app.open();
  await openScene(app, FIRST);
  await changesPicture(app, FIRST_SHOWN);
  await app.keepScreenshot("settings-of-opened-scene", { fullPage: true });

  const { Brightness, Contrast } = FIRST_SHOWN;
  const threshold = { Brightness, Contrast, "Threshold Level": 4 };
  await changesMode(app, threshold);
  await changesPicture(app, threshold);
  await changesMode(app, FIRST_SHOWN);
});

test("each setting changes a second scene, also one with the same ids", async ({
  app,
}) => {
  await app.open();
  await openScene(app, FIRST);
  await showsSettings(app, FIRST_SHOWN);
  await openScene(app, SECOND);
  await changesPicture(app, SECOND_SHOWN);
});

test("each setting changes a new photo after a reset", async ({ app }) => {
  await app.open();
  await openScene(app, FIRST);
  await app.button("Reset scene").click();
  await app.button("Reset").click();
  await app.seesCamera();
  await showsSettings(app, NEW_SHOWN);

  await app.takePhoto();
  // The camera sees only black and white, and most settings leave those as they are.
  await app.openFile("gradient.png", await gradientPicture(), "image/png");
  await expect(app.button("Delete sticker")).toBeEnabled();
  await changesPicture(app, NEW_SHOWN);
});
