import { readFile } from "node:fs/promises";
import type { Download } from "@playwright/test";
import { collectDownloads, readPicture } from "./downloads";
import { DISC, expect, expectLight, test, type Fomeprint } from "./fomeprint";

/** Downloads the picture, and the scene that can be opened again. */
async function download(app: Fomeprint): Promise<[Download, Download]> {
  const downloads = collectDownloads(app.page);
  await app.button("Next").click();
  await app.button("Download").click();
  return downloads.pictureAndScene();
}

test("download gives the picture as it was on the screen", async ({ app }) => {
  await app.open();
  await app.takePhoto();
  const [picture] = await download(app);

  expect(picture.suggestedFilename()).toMatch(/^fomeprint-\d{8}-\d{6}\.png$/);
  expectLight((await readPicture(picture)).light(), DISC);
});

test("a saved scene opens again", async ({ app, page }) => {
  await app.open();
  await app.takePhoto();
  const [, scene] = await download(app);
  const buffer = await readFile(await scene.path());
  await page.reload();
  await app.seesCamera();
  await app.button("Mirror picture").click(); // so that it looks different

  const choosing = page.waitForEvent("filechooser");
  await app.button("Open file").click();
  await (
    await choosing
  ).setFiles({
    name: scene.suggestedFilename(),
    mimeType: "application/octet-stream",
    buffer,
  });
  await expect(app.button("Stickers")).toBeVisible();
  await app.sees((picture) => expectLight(picture.light(), DISC));
});

test("known bug: the file picker lets a saved scene be chosen", async ({
  app,
  page,
}) => {
  await app.open();
  const choosing = page.waitForEvent("filechooser");
  await app.button("Open file").click();
  const accepted = await (await choosing).element().getAttribute("accept");
  // A phone greys out everything that isn't an image.
  test.fail();
  expect(accepted ?? ".red").toContain(".red");
});

test("known bug: the paper menu keeps showing the chosen paper", async ({
  app,
  page,
}) => {
  await app.open();
  await app.paper.selectOption("50x80mm");
  await expect
    .poll(async () => {
      const { width, height } = (await app.canvas.boundingBox())!;
      return width / height;
    })
    .toBeCloseTo(50 / 80, 1);
  await expect(app.paper).toHaveValue("50x80");

  // Anything that draws the settings again shows the bug, such as this switch.
  await page.locator('label[class="extra-settings-switch"]').click();
  await expect(page.locator("#dither-threshold-toggle")).toBeChecked();
  test.fail();
  await expect(app.paper).toHaveValue("50x80", { timeout: 1000 });
});

test("the extra settings", async ({ app, page }) => {
  await app.open();
  await expect(page.getByText("Extra Settings", { exact: true })).toBeVisible();
  await app.keepScreenshot("9-extra-settings", { fullPage: true });
});

test("Safari can't print, and says so", async ({ app, page }) => {
  test.skip(!app.isSafari);
  await app.open();
  await app.takePhoto();
  await app.button("Next").click();
  await expect(
    page.getByText("Web Bluetooth is not supported in this browser."),
  ).toBeVisible();
  await expect(app.button("Print")).toBeDisabled();
  await app.keepScreenshot("5-print");
});
