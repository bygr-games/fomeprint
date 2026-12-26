import { readFile } from "node:fs/promises";
import type { Download } from "@playwright/test";
import sharp from "sharp";
import { collectDownloads, readPicture } from "./downloads";
import {
  DISC,
  expect,
  expectLight,
  LOW_LEFT,
  test,
  type Fomeprint,
} from "./fomeprint";

/** Downloads the picture, and the scene that can be opened again. */
async function download(app: Fomeprint): Promise<[Download, Download]> {
  const downloads = collectDownloads(app.page);
  await app.button("Next").click();
  await app.button("Download").click();
  return downloads.pictureAndScene();
}

async function openScene(app: Fomeprint, scene: Download): Promise<void> {
  const choosing = app.page.waitForEvent("filechooser");
  await app.button("Open file").click();
  await (
    await choosing
  ).setFiles({
    name: scene.suggestedFilename(),
    mimeType: "application/octet-stream",
    buffer: await readFile(await scene.path()),
  });
  await expect(app.button("Stickers")).toBeVisible();
}

/** The menu shows this paper, and the picture has its shape. */
async function hasPaper(
  app: Fomeprint,
  paper: string,
  shape: number,
): Promise<void> {
  await expect(app.paper).toHaveValue(paper);
  await expect
    .poll(async () => {
      const box = await app.canvas.boundingBox();
      return box ? box.width / box.height : 0;
    })
    .toBeCloseTo(shape, 1);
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
  await page.reload();
  await app.seesCamera();
  await app.button("Mirror picture").click(); // so that it looks different

  await openScene(app, scene);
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

test("the paper menu keeps showing the chosen paper", async ({
  app,
  page,
}) => {
  await app.open();
  await app.paper.selectOption("50x80mm");
  await hasPaper(app, "50x80", 50 / 80);

  // Draws the settings again.
  await page.locator('label[class="extra-settings-switch"]').click();
  await expect(page.locator("#dither-threshold-toggle")).toBeChecked();
  await hasPaper(app, "50x80", 50 / 80);
});

const SQUARE = { paper: "50x50", shape: 1, disc: DISC };
const ROUND = { paper: "50mm Round", shape: 1, disc: DISC };
const OBLONG = {
  paper: "50x30",
  shape: 50 / 30,
  // The photo keeps its shape and loses some of its top and bottom.
  disc: { x: 0.69, y: 0.25, width: 0.19, height: 0.31 },
};

for (const [mine, theirs] of [
  [SQUARE, OBLONG],
  [ROUND, OBLONG],
  [OBLONG, ROUND],
]) {
  test(`the phone remembers ${mine.paper} after a reload, a reset and opening a file`, async ({
    app,
    page,
  }) => {
    // A scene that was made for other paper.
    await app.open();
    await app.takePhoto();
    await app.addSunglasses();
    await app.paper.selectOption(theirs.paper);
    await hasPaper(app, theirs.paper, theirs.shape);
    const [, scene] = await download(app);

    await page.reload();
    await hasPaper(app, theirs.paper, theirs.shape);
    await app.paper.selectOption(mine.paper);
    await page.reload();
    await hasPaper(app, mine.paper, mine.shape);

    await app.button("Reset scene").click();
    await app.button("Reset").click();
    await expect(app.button("Take photo")).toBeVisible();
    await hasPaper(app, mine.paper, mine.shape);

    await openScene(app, scene);
    await hasPaper(app, mine.paper, mine.shape);
    const right = { left: 0.5, top: 0, right: 1, bottom: 0.45 };
    await app.sees((picture) => {
      expectLight(picture.light(right), mine.disc);
      expectLight(picture.light(LOW_LEFT), { x: 0.5, y: 0.5 });
    });
    await app.keepScreenshot(`10-opened-on-${mine.paper.replace(" ", "-")}`);

    const [picture] = await download(app);
    const { width, height } = await sharp(await picture.path()).metadata();
    expect(width / height).toBeCloseTo(mine.shape, 1);
  });
}

test("the picture has the shape of the remembered paper from the start", async ({
  app,
  page,
}) => {
  await app.open();
  await app.paper.selectOption("50x30mm");
  await hasPaper(app, "50x30", 50 / 30);

  await page.addInitScript(() => {
    const shapes: number[] = [];
    Object.assign(window, { shapes });
    new MutationObserver(() => {
      const { width, height } =
        document.getElementById("canvasContainer")?.style ?? {};
      if (width && height) shapes.push(parseFloat(width) / parseFloat(height));
    }).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["style"],
    });
  });
  await page.reload();
  await hasPaper(app, "50x30", 50 / 30);
  const shapes: number[] = await page.evaluate(() =>
    Reflect.get(window, "shapes"),
  );
  expect(shapes.length).toBeGreaterThan(0);
  for (const shape of shapes) expect(shape).toBeCloseTo(50 / 30, 1);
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
