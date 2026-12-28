import type { Page } from "@playwright/test";
import {
  DISC,
  LOW_LEFT,
  expect,
  expectLight,
  test,
  type Fomeprint,
} from "./fomeprint";
import { blackScene, checkerboardScene, gradientScene } from "./known_scenes";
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
  await expect(app.status).toHaveText("Printed. Take your sticker!");
  expect(await isConnected(app.page)).toBe(false);
}

/** Prints once more, after something went wrong, and gets the whole picture. */
async function printsAgain(app: Fomeprint): Promise<void> {
  await app.page.evaluate(() => {
    const bluetooth = window.pretendBluetooth;
    bluetooth.isListClosed = false;
    bluetooth.printer.isBusy = false;
    bluetooth.printer.isOutOfPaper = false;
    bluetooth.printer.printMs = 0;
    bluetooth.printer.loseConnection = null;
    bluetooth.printer.switchOffAndOn(); // it can be waiting for the rest of a picture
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
  // 48 x 28 mm: 1 mm of the paper stays white on the left and right, and 2 mm below.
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
  const { rows, onScreen } = await printScene(app, await checkerboardScene(384, 400));
  const [even, odd] = ["#.".repeat(192), ".#".repeat(192)];
  expect(rows).toEqual(
    Array.from({ length: 400 }, (_, y) => (y % 2 === 0 ? even : odd)),
  );
  expect(onScreen).toEqual(rows);
});

test("a black picture on 50 mm round paper is black from the first row to the last", async ({
  app,
}) => {
  await app.open();
  await app.paper.selectOption("50mm Round");
  const { rows } = await printScene(app, await blackScene());
  expect(rows).toEqual(Array(400).fill("#".repeat(384)));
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

/** What the pretend printer saw of the phone. */
const countLists = (page: Page): Promise<number> =>
  page.evaluate(() => window.pretendBluetooth.lists.length);
const countTries = (page: Page): Promise<number> =>
  page.evaluate(() => window.pretendBluetooth.printer.tries);
const countStickers = (page: Page): Promise<number> =>
  page.evaluate(() => window.pretendBluetooth.printer.stickers);

const change = (
  page: Page,
  changes: { isBusy?: boolean | "silent"; printMs?: number; isOutOfPaper?: boolean },
) =>
  page.evaluate(
    (changes) => void Object.assign(window.pretendBluetooth.printer, changes),
    changes,
  );

/** Pretends that the page is hidden, or shown again. */
const hide = (page: Page, hidden: boolean) =>
  page.evaluate((hidden) => {
    Object.defineProperty(document, "hidden", { value: hidden, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);

test("closing the list of printers doesn't open another, and is no error", async ({
  app,
  page,
}) => {
  await openWithPhoto(app);
  await page.evaluate(() => (window.pretendBluetooth.isListClosed = true));
  await app.button("Print").click();
  await expect(app.status).toContainText("No printer chosen.");
  await expect(page.locator(".stage3-status-warn")).toHaveCount(0);
  expect(await countLists(page)).toBe(1);
  await app.keepScreenshot("message-list-closed");

  // The full list, only because the guest asks for it.
  await page.evaluate(() => (window.pretendBluetooth.isListClosed = false));
  await app.button("Show all").click();
  await isPrinted(app);
  const lists = await page.evaluate(() => window.pretendBluetooth.lists);
  expect(lists).toHaveLength(2);
  expect(lists[1]).toMatchObject({ acceptAllDevices: true });
});

test("the list opens once; another printer can be chosen", async ({
  app,
  page,
}) => {
  await openWithPhoto(app);
  await app.button("Print").click();
  await isPrinted(app);
  await app.keepScreenshot("message-printed");
  await printsAgain(app);
  expect(await countLists(page)).toBe(1);

  await app.button("Other printer").click();
  await expect.poll(() => countStickers(page), { timeout: 60_000 }).toBe(3);
  expect(await countLists(page)).toBe(2);
});

test("the phone gets ready before it connects", async ({ app, page }) => {
  await slowDownStickers(page);
  await app.open();
  await app.takePhoto();
  await pressEagerly(page, "Stickers", "Accesories", "Accesories 5", "Next");
  await pressEagerly(page, "Print");
  await expect(app.status).toHaveText("Loading the picture...");
  expect(await countLists(page)).toBe(1);
  expect(await countTries(page)).toBe(0);
  await isPrinted(app);
});

test("pressing print twice prints once", async ({ app, page }) => {
  await openWithPhoto(app);
  await app.button("Print").evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await isPrinted(app);
  expect(await countLists(page)).toBe(1);
  expect(await countStickers(page)).toBe(1);
});

for (const isBusy of [true, "silent"] as const) {
  test(`a busy printer that ${isBusy === true ? "refuses" : "never answers"}`, async ({
    app,
    page,
  }) => {
    await openWithPhoto(app);
    await change(page, { isBusy });
    await app.button("Print").click();
    if (isBusy === "silent") {
      await expect(app.status).toHaveText("Connecting to the printer...");
      await app.keepScreenshot("message-connecting");
    }
    await expect(app.status).toContainText("may be busy", { timeout: 20_000 });
    await expect(app.button("Print")).toBeDisabled();
    await app.keepScreenshot("message-busy");

    await app.button("Stop").click();
    await expect(app.status).toHaveText("Stopped. Nothing was printed.");
    await app.keepScreenshot("message-stopped");
    expect(await bytesAtPrinter(page)).toEqual([]);

    // Again, and now the other phone lets go.
    await app.button("Print").click();
    await expect(app.status).toContainText("may be busy", { timeout: 20_000 });
    await page.evaluate(() => window.pretendBluetooth.printer.becomeFree());
    await isPrinted(app);
    expect(await countLists(page)).toBe(1);
  });
}

test("a printer that stays busy", async ({ app, page }) => {
  test.skip(!app.isPhone);
  await page.clock.install();
  await openWithPhoto(app);
  await change(page, { isBusy: true });
  await app.button("Print").click();
  await expect(app.status).toContainText("may be busy");
  await page.clock.runFor(65_000);
  await expect(app.status).toContainText("No answer.");
  await app.keepScreenshot("message-no-answer");
  await page.clock.resume();
  await printsAgain(app);
  expect(await countLists(page)).toBe(2); // the list shows which printers answer
});

for (const when of ["between", "during"] as const) {
  test(`the connection is lost ${when} writes: a message for guests, and they can print again`, async ({
    app,
    page,
  }) => {
    await openWithPhoto(app);
    await page.evaluate((when) => {
      window.pretendBluetooth.printer.loseConnection = { afterWrites: 20, when };
    }, when);
    await app.button("Print").click();
    await expect(app.status).toHaveText(
      "Lost the printer. If it waits for data, switch it off and on.",
    );
    await app.keepScreenshot("message-lost");
    expect(await isConnected(page)).toBe(false);
    await page.waitForTimeout(2000);
    expect(await countTries(page)).toBe(1); // no print that nobody asked for
    await printsAgain(app);
  });
}

test("the printer runs out of paper", async ({ app, page }) => {
  await openWithPhoto(app);
  await change(page, { isOutOfPaper: true });
  await app.button("Print").click();
  await expect(app.status).toContainText("The printer stopped.", {
    timeout: 60_000,
  });
  await app.keepScreenshot("message-printer-stopped");
  expect(await isConnected(page)).toBe(false);
  await printsAgain(app);
});

test("the phone lets go as soon as the paper is out, and not before", async ({
  app,
  page,
}) => {
  await openWithPhoto(app);
  await change(page, { printMs: 3000 });
  await app.button("Print").click();
  await expect(app.status).toHaveText("Almost done...", { timeout: 60_000 });
  await app.keepScreenshot("message-almost-done");
  expect(await isConnected(page)).toBe(true);
  await isPrinted(app);
  expect(await countStickers(page)).toBe(1); // letting go earlier loses it
});

test("three prints in a row, with a printer that says it stopped: all are whole, and the log has it", async ({
  app,
  page,
}) => {
  await openWithPhoto(app);
  await page.evaluate(() => {
    const { printer } = window.pretendBluetooth;
    printer.printMs = 1000;
    printer.onWrite = () => {
      if (printer.writes.length % 149 === 100) printer.say(0xff01, [0x1a, 0x0b, 0xb8]);
    };
  });
  for (let sticker = 1; sticker <= 3; sticker++) {
    await app.button("Print").click();
    await expect(app.log).toContainText(`Print ${sticker}: 384 rows`, {
      timeout: 60_000,
    });
    await expect(app.status).toHaveText("Printed. Take your sticker!");
    expect(await countStickers(page)).toBe(sticker);
  }
  await expect(app.log).toContainText("sending with response");
  await expect(app.log).toContainText("Pieces: 144 of 144 sent, 0 confirmed");
  await expect(app.log).toContainText("ff01: 1a 0b b8 at");
  await app.log.locator(".error-message").last().scrollIntoViewIfNeeded();
  await app.keepScreenshot("log-of-prints");
});

test("a page that the phone puts to sleep goes on with its print later", async ({
  app,
  page,
}) => {
  await openWithPhoto(app);
  await app.button("Print").click();
  await expect(app.status).toContainText("Printing");
  await page.evaluate(() => document.dispatchEvent(new Event("freeze")));
  expect(await isConnected(page)).toBe(true);
  await isPrinted(app);
  expect(await countStickers(page)).toBe(1);
});

test("going back stops trying, but not a print", async ({ app, page }) => {
  await openWithPhoto(app);
  await change(page, { isBusy: "silent" });
  await app.button("Print").click();
  await expect(app.status).toContainText("Connecting");
  await app.button("Back").click();
  await page.evaluate(() => window.pretendBluetooth.printer.becomeFree());
  await app.button("Next").click();
  await expect(app.status).toHaveText("Stopped. Nothing was printed.");
  expect(await isConnected(page)).toBe(false);

  await app.button("Print").click();
  await expect(app.status).toContainText("Printing");
  await app.button("Back").click();
  await expect.poll(() => countStickers(page), { timeout: 60_000 }).toBe(1);
  await expect.poll(() => isConnected(page)).toBe(false);
});

test("hiding the page stops trying, but not a print", async ({ app, page }) => {
  await openWithPhoto(app);
  await change(page, { isBusy: true });
  await app.button("Print").click();
  await expect(app.status).toContainText("may be busy");
  await hide(page, true);
  await expect(app.status).toContainText("because you left");
  await app.keepScreenshot("message-hidden");
  await hide(page, false);
  await change(page, { isBusy: false });

  await app.button("Print").click();
  await expect(app.status).toContainText("Printing");
  await hide(page, true);
  await isPrinted(app);
});

test("closing the page lets go at once", async ({ app, page }) => {
  await openWithPhoto(app);
  await app.button("Print").click();
  await expect(app.status).toContainText("Printing");
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  expect(await isConnected(page)).toBe(false);
});

for (const viewport of [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 390, height: 844 },
]) {
  const size = `${viewport.width}x${viewport.height}`;

  test.describe(size, () => {
    test.use({ viewport });

    test(`every message fits at ${size}`, async ({ app, page }) => {
      test.skip(!app.isPhone);
      await openWithPhoto(app);
      const settings = page.getByText("Extra Settings", { exact: true });
      const before = await settings.boundingBox();
      const fits = async (name: string) => {
        const status = (await app.status.boundingBox())!;
        const top = (await settings.boundingBox())!.y;
        expect(status.y + status.height, name).toBeLessThanOrEqual(top);
        await expect(app.button("Print")).toBeInViewport({ ratio: 1 });
        const extra = page.locator(".stage3-extra-button");
        if (await extra.isVisible()) {
          await expect(extra).toBeInViewport({ ratio: 1 });
          const isCutOff = await extra.evaluate(
            (button) => button.scrollWidth > button.clientWidth,
          );
          expect(isCutOff, `the extra button at ${name}`).toBe(false);
        }
        expect(await settings.boundingBox(), `${name} moves nothing`).toEqual(before);
        await app.keepScreenshot(`fits-${size}-message-${name}`);
      };
      await fits("ready");

      await page.evaluate(() => (window.pretendBluetooth.isListClosed = true));
      await app.button("Print").click();
      await expect(app.status).toContainText("No printer chosen.");
      await fits("list-closed");
      for (const [name, whyClosed, text] of [
        ["bluetooth-off", "Bluetooth adapter not available.", "Turn on"],
        ["not-allowed", "User denied the browser permission.", "Allow Bluetooth"],
      ]) {
        await page.evaluate((whyClosed) => {
          window.pretendBluetooth.whyClosed = whyClosed;
        }, whyClosed);
        await app.button("Print").click();
        await expect(app.status).toContainText(text);
        await fits(name);
      }
      await page.evaluate(() => (window.pretendBluetooth.isListClosed = false));

      await page.evaluate(() =>
        Object.assign(window.pretendBluetooth.printer, { service: 0x180f }),
      );
      await app.button("Print").click();
      await expect(app.status).toContainText("can't print on that");
      await fits("not-a-printer");
      await page.evaluate(() =>
        Object.assign(window.pretendBluetooth.printer, { service: 0xff00 }),
      );

      await change(page, { isBusy: true });
      await app.button("Print").click();
      await expect(app.status).toContainText("may be busy");
      await fits("busy");
      await app.button("Stop").click();
      await expect(app.status).toContainText("Stopped.");
      await fits("stopped");
      await app.button("Print").click();
      await expect(app.status).toContainText("may be busy");
      await hide(page, true);
      await hide(page, false);
      await fits("hidden");

      await change(page, { isBusy: false });
      await page.evaluate(() => {
        const { printer } = window.pretendBluetooth;
        printer.loseConnection = { afterWrites: 6, when: "between" };
      });
      await app.button("Print").click();
      await expect(app.status).toContainText("Lost the printer.");
      await fits("lost");
      await page.evaluate(() => {
        window.pretendBluetooth.printer.loseConnection = null;
        window.pretendBluetooth.printer.switchOffAndOn();
      });

      await change(page, { isOutOfPaper: true });
      await app.button("Print").click();
      await expect(app.status).toContainText("The printer stopped.", {
        timeout: 60_000,
      });
      await fits("printer-stopped");

      await change(page, { printMs: Infinity }); // it never says that it is done
      await app.button("Print").click();
      await expect(app.status).toContainText("Printing");
      await fits("printing");
      await expect(app.status).toContainText("Sent, but", { timeout: 60_000 });
      await fits("sent");
    });
  });
}

test("the print button fits on a small phone", async ({ app }) => {
  test.skip(!app.isPhone);
  await openWithPhoto(app);
  await expect(app.button("Print")).toBeInViewport({ ratio: 1 });
});
