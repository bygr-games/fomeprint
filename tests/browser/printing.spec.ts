import type { Page } from "@playwright/test";
import {
  DISC,
  LOW_LEFT,
  expect,
  expectLight,
  test,
  type Fomeprint,
} from "./fomeprint";
import { checkerboardScene, gradientScene } from "./known_scenes";
import { readPrint, type Print } from "./print";
import {
  photoWasHeldUp,
  pressEagerly,
  slowDownPhotos,
  slowDownStickers,
} from "./slow_pictures";

const M110_FOOTER = [0x1f, 0xf0, 0x05, 0x00, 0x1f, 0xf0, 0x03, 0x00];

async function openWithPhoto(app: Fomeprint): Promise<void> {
  await app.open();
  await app.takePhoto();
  await app.button("Next").click();
}

const bytesAtPrinter = (page: Page): Promise<number[]> =>
  page.evaluate(() => window.pretendBluetooth.printer.bytes);

const isConnected = (page: Page): Promise<boolean> =>
  page.evaluate(() => window.pretendBluetooth.printer.gatt.connected);

/** Waits for the M110's last command, which ends the print, and the app's word. */
async function isPrinted(app: Fomeprint): Promise<void> {
  await expect
    .poll(
      () =>
        app.page.evaluate(() => {
          const last = window.pretendBluetooth.printer.writes.at(-1);
          return last && [...last.bytes];
        }),
      { timeout: 60_000 },
    )
    .toEqual(M110_FOOTER);
  await expect(app.status).not.toContainText("Printing");
}

/** Prints once more, after something went wrong, and gets the whole picture. */
async function printsAgain(app: Fomeprint): Promise<void> {
  await app.page.evaluate(() => {
    const bluetooth = window.pretendBluetooth;
    bluetooth.isListClosed = false;
    bluetooth.printer.isBusy = false;
    bluetooth.printer.loseConnection = null;
    bluetooth.printer.writes.length = 0;
  });
  await app.button("Print").click();
  await isPrinted(app);
  const print = readPrint(await bytesAtPrinter(app.page));
  expect([print.widthDots, print.heightDots]).toEqual([384, 384]);
  expect(print.after).toEqual(M110_FOOTER);
}

test("take a photo, add a sticker, move and turn it, choose paper, print", async ({
  app,
  page,
}) => {
  await app.open();
  await app.takePhoto();
  await app.addSunglasses();
  await app.drag({ x: 0.5, y: 0.5 }, { x: 0.3, y: 0.7 });
  await app.turnAQuarter({ x: 0.3, y: 0.7 });
  await app.button("Next").click();
  await app.keepScreenshot("5-print");
  await app.paper.selectOption("50x30mm");

  // The photo keeps its shape and loses some of its top and bottom.
  const disc = { x: 0.69, y: 0.25, width: 0.19, height: 0.31 };
  const right = { left: 0.5, top: 0, right: 1, bottom: 1 };
  const left = { left: 0, top: 0, right: 0.5, bottom: 1 };
  await app.sees((picture) => expectLight(picture.light(right), disc));

  await app.button("Print").click();
  await expect(app.status).toContainText("Printing");
  await app.keepScreenshot("6-printing");
  await isPrinted(app);
  await app.keepScreenshot("7-printed");

  const print = readPrint(await bytesAtPrinter(page));
  // 48 x 28 mm: 1 mm of the paper stays white on each side.
  expect([print.widthDots, print.heightDots]).toEqual([384, 224]);
  expect(print.before).toEqual([
    ...[0x1b, 0x4e, 0x0d, 5], // speed
    ...[0x1b, 0x4e, 0x04, 13], // density
    ...[0x1f, 0x11, 0x0a], // labels with gaps
  ]);
  expect(print.after).toEqual(M110_FOOTER);
  await expect(app.log).toContainText("Printer: M110 (M110 commands)");

  expectLight(print.picture.light(right), disc);
  const sticker = print.picture.light(left);
  expectLight(sticker, { x: 0.3, y: 0.7 });
  expect(sticker.height * 30).toBeGreaterThan(2 * sticker.width * 50);
});

/** Opens a scene and prints it. Gives the dots on the screen too. */
async function printScene(
  app: Fomeprint,
  scene: string,
): Promise<Print & { onScreen: string[] }> {
  await app.openFile("scene.fomeprint.red", scene);
  await expect(app.button("Stickers")).toBeVisible();
  await app.button("Next").click();
  const onScreen = await app.dots();
  await app.button("Print").click();
  await isPrinted(app);
  return { ...readPrint(await bytesAtPrinter(app.page)), onScreen };
}

test("a checkerboard of single dots is printed exactly, as on the screen", async ({
  app,
}) => {
  await app.open();
  await app.paper.selectOption("50mm Round");
  const { rows, onScreen } = await printScene(app, await checkerboardScene(384));
  const [even, odd] = ["#.".repeat(192), ".#".repeat(192)];
  expect(rows).toEqual(
    Array.from({ length: 384 }, (_, y) => (y % 2 === 0 ? even : odd)),
  );
  expect(onScreen).toEqual(rows);
});

test("a wider printer gets a larger picture, with the same sharp dots", async ({
  app,
  page,
}) => {
  test.skip(app.isPhone); // once is enough
  await app.open();
  await page.evaluate(() =>
    Object.assign(window.pretendBluetooth.printer, { name: "M220" }),
  );
  await app.paper.selectOption("60x40");
  await app.openFile("scene.fomeprint.red", await checkerboardScene(464));
  await expect(app.button("Stickers")).toBeVisible();
  await app.button("Next").click();
  const before = await app.dots();
  await app.button("Print").click();
  // Its last command, which feeds the paper.
  await expect
    .poll(async () => (await bytesAtPrinter(page)).slice(-3), { timeout: 60_000 })
    .toEqual([0x1b, 0x4a, 32]);

  // 58 x 38 mm, in the middle of the 72 mm that it prints.
  const { rows } = readPrint(await bytesAtPrinter(page));
  const side = ".".repeat(56);
  const [even, odd] = ["#.".repeat(232), ".#".repeat(232)];
  expect(rows).toEqual(
    Array.from(
      { length: 304 },
      (_, y) => side + (y % 2 === 0 ? even : odd) + side,
    ),
  );
  expect(before).toHaveLength(256);
  expect(await app.dots()).toEqual(before); // the screen stays as it was
});

test("a phone and a computer print the same dots", async ({ app, page }) => {
  test.skip(app.isPhone); // once is enough
  const scene = await gradientScene();
  const prints: string[][] = [];
  for (const viewport of [
    { width: 390, height: 664 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    if (prints.length === 0) {
      await app.open();
      await app.paper.selectOption("40x30");
    } else {
      await page.reload(); // the paper is remembered
      await expect(app.button("Take photo")).toBeEnabled();
    }
    const { rows, onScreen } = await printScene(app, scene);
    // 304 dots, in the middle of 384.
    const white = ".".repeat(40);
    expect(rows).toEqual(onScreen.map((row) => white + row + white));
    prints.push(rows);
  }
  expect(prints[0]).toHaveLength(224);
  expect(prints[0].join("")).toContain("###...###"); // it has a pattern
  expect(prints[1]).toEqual(prints[0]);
});

test("a print as early as possible has the photo", async ({ app, page }) => {
  await slowDownPhotos(page);
  await app.open();
  await pressEagerly(page, "Take photo", "Next", "Print");
  await isPrinted(app);
  await photoWasHeldUp(page);
  expectLight(readPrint(await bytesAtPrinter(page)).picture.light(), DISC);
});

test("a print waits for a sticker", async ({ app, page }) => {
  await slowDownStickers(page);
  await app.open();
  await app.takePhoto();
  await pressEagerly(page, "Stickers", "Accesories", "Accesories 5", "Next");
  await pressEagerly(page, "Print");
  await isPrinted(app);
  const { picture } = readPrint(await bytesAtPrinter(page));
  expectLight(picture.light(LOW_LEFT), { x: 0.5, y: 0.5 });
});

test("a sticker that can't be loaded: nothing is printed, and the printer is let go", async ({
  app,
  page,
}) => {
  await slowDownStickers(page, { isMissing: true });
  await app.open();
  await app.takePhoto();
  await pressEagerly(page, "Stickers", "Accesories", "Accesories 5", "Next");
  await pressEagerly(page, "Print");
  await expect(app.status).toContainText("sticker could not be loaded");
  expect(await bytesAtPrinter(page)).toEqual([]);
  expect(await isConnected(page)).toBe(false);
  await printsAgain(app);
});

test("the guest closes the list of printers", async ({ app, page }) => {
  await openWithPhoto(app);
  await page.evaluate(() => (window.pretendBluetooth.isListClosed = true));
  await app.button("Print").click();
  await expect(app.status).toHaveText("Connection Error");
  await printsAgain(app);
});

test("the printer is busy with another phone", async ({ app, page }) => {
  await openWithPhoto(app);
  await page.evaluate(() => (window.pretendBluetooth.printer.isBusy = true));
  await app.button("Print").click();
  await expect(app.status).toHaveText("Connection Error");
  await app.keepScreenshot("connection-error");
  await printsAgain(app);
});

async function loseConnection(
  app: Fomeprint,
  when: "between" | "during",
): Promise<string> {
  await openWithPhoto(app);
  await app.page.evaluate((when) => {
    window.pretendBluetooth.printer.loseConnection = { afterWrites: 20, when };
  }, when);
  await app.button("Print").click();
  await expect.poll(() => bytesAtPrinter(app.page)).not.toEqual([]);
  await expect.poll(() => isConnected(app.page)).toBe(false);
  await expect(app.status).not.toContainText("Printing");
  return (await app.status.textContent())!;
}

test("the connection is lost between two writes", async ({ app }) => {
  expect(await loseConnection(app, "between")).toBe(
    "Printer is not connected.",
  );
  await printsAgain(app);
});

test("the connection is lost during a write, and can be made again", async ({
  app,
}) => {
  expect(await loseConnection(app, "during")).not.toBe("");
  await printsAgain(app);
});

test("known bug: a connection lost during a write gives a message for guests", async ({
  app,
}) => {
  const message = await loseConnection(app, "during");
  // JavaScript's own words, about reading something of null.
  test.fail();
  expect(message).not.toMatch(/null|undefined|TypeError/);
});

test("known bug: closing the list of printers doesn't open another", async ({
  app,
  page,
}) => {
  await openWithPhoto(app);
  await page.evaluate(() => (window.pretendBluetooth.isListClosed = true));
  await app.button("Print").click();
  await expect(app.status).toHaveText("Connection Error");
  const lists = await page.evaluate(() => window.pretendBluetooth.lists.length);
  test.fail();
  expect(lists).toBe(1);
});

test("the phone lets go of the printer within ten seconds", async ({
  app,
  page,
}) => {
  await page.clock.install();
  await openWithPhoto(app);
  await app.button("Print").click();
  await isPrinted(app);
  await page.clock.fastForward(10_000);
  await expect.poll(() => isConnected(page)).toBe(false);
  await expect(app.status).toHaveText("Disconnected");
  await printsAgain(app);
});

test("known bug: the phone lets go of the printer at once", async ({
  app,
  page,
}) => {
  await openWithPhoto(app);
  await app.button("Print").click();
  await isPrinted(app);
  test.fail();
  await expect.poll(() => isConnected(page), { timeout: 1000 }).toBe(false);
});

test("the print button fits on a small phone", async ({ app }) => {
  test.skip(!app.isPhone);
  await openWithPhoto(app);
  await expect(app.button("Print")).toBeInViewport({ ratio: 1 });
});
