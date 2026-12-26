// A guest who is quicker than the camera, or has none.

import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { DISC, expect, expectLight, test, type Fomeprint } from "./fomeprint";
import { pressEagerly } from "./slow_pictures";

declare global {
  interface Window {
    /** Lets the camera work from now on, and tells the app as a browser does. */
    allowCamera(): void;
  }
}

/** Opens the app without waiting for the camera, which fails with this error. */
async function openWithout(app: Fomeprint, page: Page, error: string) {
  await app.addPretendDevices();
  await page.addInitScript((error) => {
    const devices = navigator.mediaDevices;
    const open = devices.getUserMedia.bind(devices);
    const access = { state: "denied", onchange: () => {} };
    let isAllowed = false;
    devices.getUserMedia = async (wanted) => {
      if (!isAllowed) throw new DOMException("Not now.", error);
      return open(wanted);
    };
    Object.defineProperty(navigator, "permissions", {
      value: { query: async () => access },
    });
    window.allowCamera = () => {
      isAllowed = true;
      access.state = "granted";
      access.onchange();
    };
  }, error);
  await page.goto("./");
}

test("a photo as early as possible is never white, also after a reset", async ({
  app,
  page,
}) => {
  await app.addPretendDevices();
  await page.goto("./");
  await pressEagerly(page, "Take photo");
  await expect(app.button("Stickers")).toBeVisible();
  await app.seesCamera();

  await pressEagerly(page, "Reset scene", "Reset", "Take photo");
  await expect(app.button("Stickers")).toBeVisible();
  await app.seesCamera();
});

test("a refused camera gives a message, until it is allowed", async ({
  app,
  page,
}) => {
  await openWithout(app, page, "NotAllowedError");
  await expect(app.status).toHaveText(
    "fomeprint needs the camera. Please allow it in your browser.",
  );
  await expect(app.status).toBeInViewport({ ratio: 1 });
  await expect(app.button("Take photo")).toBeDisabled();
  await app.keepScreenshot("camera-refused");

  // A button that is held down when the camera starts still does its work.
  await app.button("Mirror picture").hover();
  await page.mouse.down();
  await page.evaluate(() => window.allowCamera());
  await expect(app.button("Take photo")).toBeEnabled();
  await expect(app.status).toBeHidden();
  await page.mouse.up();
  await app.sees((picture) =>
    expectLight(picture.light(), { ...DISC, x: 1 - DISC.x }),
  );
  await app.button("Mirror picture").click();
  await app.takePhoto();
});

test("without a camera there is a message, and a file can be opened", async ({
  app,
  page,
}) => {
  await openWithout(app, page, "NotFoundError");
  await expect(app.status).toHaveText("No camera found.");
  await expect(app.button("Take photo")).toBeDisabled();
  await app.openFile(
    "star.svg",
    await readFile("public/assets/symbols/symbol-1.svg"),
    "image/svg+xml",
  );
  await expect(app.button("Delete sticker")).toBeEnabled();
  await expect(app.status).toBeHidden();
});
