// A guest who is quicker than the picture.

import { readFile } from "node:fs/promises";
import { collectDownloads, readPicture } from "./downloads";
import { DISC, LOW_LEFT, expect, expectLight, test } from "./fomeprint";
import {
  photoWasHeldUp,
  pressEagerly,
  slowDownPhotos,
  slowDownStickers,
  wasNeverWhite,
  watchLightness,
} from "./slow_pictures";

test("the picture never turns white between camera and photo", async ({
  app,
  page,
}) => {
  await slowDownPhotos(page);
  await app.open();
  await watchLightness(page);
  await app.takePhoto();
  await photoWasHeldUp(page);
  await wasNeverWhite(page);
});

test("a download as early as possible has the photo", async ({ app, page }) => {
  await slowDownPhotos(page);
  await app.open();
  const downloads = collectDownloads(page);
  await pressEagerly(page, "Take photo", "Next", "Download");
  const [picture] = await downloads.pictureAndScene();
  await photoWasHeldUp(page);
  expectLight((await readPicture(picture)).light(), DISC);
});

test("a download waits for a sticker, and is made once", async ({
  app,
  page,
}) => {
  await slowDownStickers(page);
  await app.open();
  await app.takePhoto();
  const downloads = collectDownloads(page);
  await pressEagerly(page, "Stickers", "Accesories", "Accesories 5", "Next");
  await pressEagerly(page, "Download", "Download", "Download");
  const [file] = await downloads.pictureAndScene();
  const picture = await readPicture(file);
  expectLight(picture.light(LOW_LEFT), { x: 0.5, y: 0.5 });
  expectLight(picture.light({ ...LOW_LEFT, left: 0.65, top: 0, right: 1 }), {
    x: DISC.x,
  });
  await expect(app.status).toHaveText("Disconnected");
  expect(downloads.all).toHaveLength(2);
});

test("a download waits for the photo of a saved scene", async ({
  app,
  page,
}) => {
  await slowDownPhotos(page);
  await app.open();
  await app.takePhoto();
  const saved = collectDownloads(page);
  await pressEagerly(page, "Next", "Download");
  const [, scene] = await saved.pictureAndScene();
  const buffer = await readFile(await scene.path());

  await page.reload();
  await app.seesCamera();
  const downloads = collectDownloads(page);
  await page.locator("#top-ui-load-input").setInputFiles({
    name: "scene.fomeprint.red",
    mimeType: "application/octet-stream",
    buffer,
  });
  await pressEagerly(page, "Next", "Download");
  const [picture] = await downloads.pictureAndScene();
  await photoWasHeldUp(page);
  expectLight((await readPicture(picture)).light(), DISC);
});

test("going back while a download waits leaves it out", async ({
  app,
  page,
}) => {
  await slowDownStickers(page);
  await app.open();
  await app.takePhoto();
  const downloads = collectDownloads(page);
  await pressEagerly(page, "Stickers", "Accesories", "Accesories 5", "Next");
  await pressEagerly(page, "Download", "Back");
  await app.sees((picture) =>
    expectLight(picture.light(LOW_LEFT), { x: 0.5, y: 0.5 }),
  );
  await app.button("Close sticker store").click();
  await app.button("Next").click();
  await expect(app.status).toContainText("went back");
  expect(downloads.all).toHaveLength(0);

  await app.button("Download").click();
  await downloads.pictureAndScene();
});

test("a sticker that can't be loaded is removed, with a message", async ({
  app,
  page,
}) => {
  await slowDownStickers(page, { isMissing: true });
  await app.open();
  await app.takePhoto();
  const downloads = collectDownloads(page);
  await pressEagerly(page, "Stickers", "Accesories", "Accesories 5", "Next");
  await pressEagerly(page, "Download");
  await expect(app.status).toContainText("sticker could not be loaded");
  expect(downloads.all).toHaveLength(0);

  await app.button("Download").click();
  const [picture] = await downloads.pictureAndScene();
  expectLight((await readPicture(picture)).light(), DISC);
});

test("take photo, pressed quickly: one photo", async ({ app, page }) => {
  await slowDownPhotos(page);
  await app.open();
  await expect(app.button("Take photo")).toBeEnabled();
  await app.button("Take photo").evaluate((button: HTMLElement) => {
    for (let i = 0; i < 5; i++) button.click();
  });
  await expect(app.button("Take photo")).toBeDisabled();
  await expect(app.button("Stickers")).toBeVisible();
  await app.seesCamera();

  const downloads = collectDownloads(page);
  await pressEagerly(page, "Next", "Download");
  const [, scene] = await downloads.pictureAndScene();
  const { layers } = JSON.parse(await readFile(await scene.path(), "utf8"));
  expect(layers.map(({ type }: { type: string }) => type)).toEqual([
    "background",
    "video",
  ]);
});

test("going back right after taking a photo", async ({ app, page }) => {
  await slowDownPhotos(page);
  await app.open();
  await pressEagerly(page, "Take photo");
  await expect(app.button("Stickers")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toContainText("Reset scene?");
  await app.button("Cancel").click();
  await expect(app.button("Stickers")).toBeVisible();
  await app.seesCamera();

  await page.goBack();
  await app.button("Reset").click();
  await app.seesCamera();
  await app.button("Take photo").click();
  await expect(app.button("Stickers")).toBeVisible();
  await app.seesCamera();
});

test("a reset while the photo loads stays with the camera", async ({
  app,
  page,
}) => {
  await slowDownPhotos(page, { delay: 5000 });
  await app.open();
  await pressEagerly(page, "Take photo", "Reset scene", "Reset");
  await expect(app.button("Take photo")).toBeEnabled({ timeout: 1000 });
  await page.waitForTimeout(5500); // longer than the photo takes
  await photoWasHeldUp(page);
  await expect(app.button("Take photo")).toBeEnabled();
  await app.seesCamera();
});

test("a photo that can't be loaded gives a message, and the next one works", async ({
  app,
  page,
}) => {
  await slowDownPhotos(page, { delay: 0, isBroken: true });
  await app.open();
  await app.button("Take photo").click();
  await expect(app.status).toContainText("Could not take the photo");
  await expect(app.status).toBeInViewport({ ratio: 1 });
  await app.seesCamera();
  await app.keepScreenshot("no-photo");

  await page.evaluate(() => (window.photoLoading.isBroken = false));
  await app.takePhoto();
  await expect(app.status).toBeHidden();
});

test("a photo that never loads doesn't keep the guest waiting", async ({
  app,
  page,
}) => {
  await slowDownPhotos(page, { delay: Infinity });
  await app.open();
  await app.button("Take photo").click();
  await expect(app.button("Take photo")).toBeDisabled();
  await expect(app.status).toContainText("Could not take the photo", {
    timeout: 20_000,
  });
  await expect(app.button("Take photo")).toBeEnabled();
  await app.seesCamera();
});
