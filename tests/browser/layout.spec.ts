// Everything fits on the screen, on small phones and on computers.

import {
  DISC,
  LOW_LEFT,
  expect,
  expectLight,
  test,
  type Fomeprint,
} from "./fomeprint";

const PHONES = [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 390, height: 664 },
];
const COMPUTERS = [
  { width: 1024, height: 600 },
  { width: 1440, height: 900 },
];

/** Longer than what the app says itself. */
const LONGEST_MESSAGE =
  "The printer has not answered for a while, so it may be busy with the sticker of " +
  "someone else, too far away from this phone, or switched off. Please try again later.";

type Box = {
  name: string;
  isButton: boolean;
  left: number;
  top: number;
  right: number;
  bottom: number;
};

/** The picture, the buttons and the texts, from top to bottom. */
const boxes = (app: Fomeprint): Promise<Box[]> =>
  app.page
    .locator(
      "#canvasContainer canvas, .ui-square-action-button, .stage3-extra-button, [role=status], " +
        ".stage3-warning, .extra-settings-title",
    )
    .evaluateAll((elements) =>
      elements.map((element) => {
        const { left, top, right, bottom } = element.getBoundingClientRect();
        const name =
          element.getAttribute("aria-label") ??
          (element.textContent || element.tagName);
        const isButton = element.tagName === "BUTTON";
        return { name, isButton, left, top, right, bottom };
      }),
    );

/** Checks the screen as it is now, without scrolling. */
async function everythingFits(app: Fomeprint): Promise<Box[]> {
  const { width, height } = app.page.viewportSize()!;
  expect(
    await app.page.evaluate(() => document.documentElement.scrollWidth),
    "the page doesn't scroll sideways",
  ).toBe(width);

  const all = await boxes(app);
  const problems: string[] = [];
  for (const box of all) {
    if (box.left < 0 || box.right > width) {
      problems.push(`${box.name} is partly off to the side`);
    }
    const mustShow = box.isButton || box.name === "CANVAS";
    if (mustShow && (box.top < 0 || box.bottom > height)) {
      problems.push(`${box.name} is partly above or below the screen`);
    }
  }
  all.forEach((a, i) => {
    for (const b of all.slice(i + 1)) {
      const isApart =
        a.right <= b.left ||
        b.right <= a.left ||
        a.bottom <= b.top + 0.5 ||
        b.bottom <= a.top + 0.5;
      if (!isApart) problems.push(`${a.name} and ${b.name} overlap`);
    }
  });
  expect(problems).toEqual([]);
  return all.filter(({ isButton }) => isButton);
}

for (const viewport of [...PHONES, ...COMPUTERS]) {
  const size = `${viewport.width}x${viewport.height}`;

  test.describe(size, () => {
    test.use({ viewport });

    test(`everything fits at ${size}`, async ({ app }) => {
      // Safari's engine takes all sizes; Chrome has a phone and a computer.
      test.skip(!app.isSafari && COMPUTERS.includes(viewport) === app.isPhone);
      await app.open();
      await everythingFits(app);
      await app.keepScreenshot(`fits-${size}-1-camera`);

      await app.takePhoto();
      await everythingFits(app);
      await app.keepScreenshot(`fits-${size}-2-decorate`);

      await app.button("Next").click();
      await expect(app.button("Print")).toBeVisible();
      const buttons = await everythingFits(app);
      await app.keepScreenshot(`fits-${size}-3-print`);
      for (const name of ["Back", "Download", "Print"]) {
        const { left, right } = buttons.find((box) => box.name === name)!;
        expect(right - left, `width of ${name}`).toBeGreaterThanOrEqual(48);
      }

      await app.status.evaluate((status, message) => {
        status.textContent = message;
      }, LONGEST_MESSAGE);
      expect(await everythingFits(app), "nothing jumps").toEqual(buttons);
      await app.keepScreenshot(`fits-${size}-4-longest-message`);
    });
  });
}

for (const viewport of PHONES) {
  const size = `${viewport.width}x${viewport.height}`;

  test.describe(`a sticker that can't be saved, at ${size}`, () => {
    test.use({ viewport });

    test(`the message fits at ${size}`, async ({ app, page }) => {
      test.skip(!app.isPhone);
      await app.open();
      await app.takePhoto();
      await app.fillStorage();

      await app.button("Stickers").click();
      await app.uploadSticker();
      await expect(app.status).toBeInViewport({ ratio: 1 });
      await app.status.click({ trial: true }); // nothing covers it
      const isCutOff = await app.status.evaluate(
        (status) => status.scrollWidth > status.clientWidth + 1,
      );
      expect(isCutOff).toBe(false);
      const menu = (await page.locator(".stickers-menu").boundingBox())!;
      const upload = page.getByLabel("Upload sticker image");
      const { y, height } = (await upload.boundingBox())!;
      expect(y + height).toBeLessThanOrEqual(menu.y + menu.height);
      await expect(app.button("Uploaded 1")).toBeInViewport({ ratio: 0.5 });
      await app.keepScreenshot(`fits-${size}-5-sticker-not-saved`);

      // The guest can close the stickers before the picture is read.
      await app.button("Close sticker store").click();
      await app.uploadSticker();
      await expect(app.status).toBeVisible();
      await everythingFits(app);
      await app.keepScreenshot(`fits-${size}-6-sticker-not-saved`);
    });
  });
}

test("a message of three lines doesn't move the settings", async ({ app }) => {
  test.skip(!app.isPhone || app.isSafari);
  await app.open();
  await app.takePhoto();
  await app.button("Next").click();
  const settings = app.page.getByText("Extra Settings", { exact: true });
  const before = await settings.boundingBox();
  await app.status.evaluate((status) => {
    status.textContent = "Lost the printer. Check your sticker, then print again.";
  });
  expect((await app.status.boundingBox())!.height).toBeGreaterThan(60);
  expect(await settings.boundingBox()).toEqual(before);
});

test("the picture stays right when the window changes", async ({
  app,
  page,
}) => {
  await app.open();
  await app.takePhoto();
  await app.addSunglasses();
  const { width, height } = page.viewportSize()!;
  const other = app.isPhone
    ? { width: height, height: width } // turned
    : { width: 1440, height: 900 };

  for (const size of [other, { width, height }]) {
    await page.setViewportSize(size);
    // A phone on its side is too low for the picture and the buttons together.
    if (size.width < size.height || !app.isPhone) {
      await expect(async () => void (await everythingFits(app))).toPass({
        timeout: 10_000,
      });
    }
    const box = (await app.canvas.boundingBox())!;
    expect(Math.abs(box.width - box.height)).toBeLessThan(1);
    await app.sees((picture) => {
      expectLight(picture.light(LOW_LEFT), { x: 0.5, y: 0.5 });
      expectLight(
        picture.light({ ...LOW_LEFT, left: 0.65, top: 0, right: 1 }),
        { x: DISC.x },
      );
    });
  }
});

/** In dots of the printer: 1 mm of the picture is above the largest sticker, and below. */
const ROUND_PAPERS = [
  { paper: "40mm Round", width: 320, height: 320, top: 0 },
  { paper: "50mm Round", width: 384, height: 400, top: 8 },
];

for (const { paper, width, height, top } of ROUND_PAPERS) {
  test(`${paper}: the circle is where the sticker is`, async ({ app, page }) => {
    await app.open();
    await app.takePhoto(); // on square paper
    await app.button("Next").click();
    await app.keepScreenshot("print-50x50");
    await app.paper.selectOption(paper);
    await app.keepScreenshot(`print-${paper.replace(" ", "-")}`);

    const picture = (await app.canvas.boundingBox())!;
    const dot = picture.width / width;
    expect(picture.height / dot).toBeCloseTo(height, 0);
    const circle = await page.locator(".picture-cover").evaluate((cover) => {
      const style = getComputedStyle(cover, "::before");
      return [style.left, style.top, style.width, style.height].map(parseFloat);
    });
    [0, top, width, width].forEach((dots, i) =>
      expect(circle[i] / dot).toBeCloseTo(dots, 0),
    );
  });
}

test.describe("on a computer", () => {
  test.use({ viewport: COMPUTERS[0] });

  test("the picture fits when the style sheet comes late", async ({
    app,
    page,
  }) => {
    test.skip(app.isPhone && !app.isSafari);
    // Safari's engine then starts the app without it.
    await page.route("**/*.css", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    await app.open();
    await everythingFits(app);
  });
});
