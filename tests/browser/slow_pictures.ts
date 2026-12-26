// Pictures that load slowly or not at all, and a guest who doesn't wait for them.

import { expect, type Page } from "@playwright/test";

type Loading = {
  /** How long the photo takes; never, if Infinity. */
  delay: number;
  isBroken: boolean;
  /** How many photos were held up, to know that the test tested something. */
  count: number;
};

declare global {
  interface Window {
    photoLoading: Loading;
    /** The lightest that the picture was, from 0 to 1. */
    lightest: number;
  }
}

/** From the next page on. The photo is an address with the picture itself in it. */
export async function slowDownPhotos(
  page: Page,
  { delay = 3000, isBroken = false } = {},
): Promise<void> {
  await page.addInitScript(
    ({ delay, isBroken }) => {
      const loading = { delay: delay ?? Infinity, isBroken, count: 0 };
      window.photoLoading = loading;

      const isPhoto = (address: unknown) =>
        typeof address === "string" && address.startsWith("data:image/png");
      const hold = (go: () => void) => {
        loading.count++;
        if (loading.delay !== Infinity) window.setTimeout(go, loading.delay);
      };
      const address = (wanted: string) =>
        loading.isBroken ? "data:image/png;base64,AAAA" : wanted;

      // Pictures are loaded by a worker, or by the page where that can't be.
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (message, ...rest: unknown[]) {
        const go = () => Reflect.apply(send, this, [message, ...rest]);
        const wanted = message?.data?.[0];
        if (!isPhoto(wanted)) return go();
        message.data[0] = address(wanted);
        hold(go);
      };
      const fetchNow = window.fetch.bind(window);
      window.fetch = Object.assign(
        (wanted: RequestInfo | URL, options?: RequestInit) =>
          isPhoto(wanted)
            ? new Promise<Response>((resolve, reject) =>
                hold(() =>
                  fetchNow(address(wanted as string)).then(resolve, reject),
                ),
              )
            : fetchNow(wanted, options),
        window.fetch,
      );
    },
    // JSON has no Infinity.
    { delay: delay === Infinity ? null : delay, isBroken },
  );
}

export async function photoWasHeldUp(page: Page): Promise<void> {
  expect(await page.evaluate(() => window.photoLoading.count)).toBeGreaterThan(
    0,
  );
}

/** Stickers come from the site. Only the picture itself, not the menu's small one. */
export async function slowDownStickers(
  page: Page,
  { isMissing = false } = {},
): Promise<void> {
  await page.route("**/assets/**/*.svg", async (route) => {
    if (route.request().resourceType() !== "fetch") return route.continue();
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await (isMissing ? route.abort() : route.continue());
  });
}

/**
 * Presses one button after another, each as soon as it can be pressed and the guest
 * could have seen what the press before it did.
 */
export async function pressEagerly(
  page: Page,
  ...names: string[]
): Promise<void> {
  await page.evaluate(async (names) => {
    for (const name of names) {
      const find = () =>
        document.querySelector<HTMLElement>(
          `button[aria-label="${name}"]:not(:disabled)`,
        ) ??
        [...document.querySelectorAll("button")].find(
          (button) => button.textContent === name,
        );
      let button = find();
      while (!button) {
        await new Promise((resolve) => setTimeout(resolve, 5));
        button = find();
      }
      button.click();
      for (let frame = 0; frame < 2; frame++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
    }
  }, names);
}

/** Starts to look, many times a second, at how light the whole picture is. */
export async function watchLightness(page: Page): Promise<void> {
  await page.evaluate(() => {
    const small = document.createElement("canvas");
    small.width = small.height = 20;
    const context = small.getContext("2d", { willReadFrequently: true })!;
    window.lightest = 0;
    window.setInterval(() => {
      const canvas = document.querySelector<HTMLCanvasElement>(
        "#canvasContainer canvas",
      )!;
      context.drawImage(canvas, 0, 0, 20, 20);
      const { data } = context.getImageData(0, 0, 20, 20);
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) sum += data[i];
      window.lightest = Math.max(window.lightest, sum / 400 / 255);
    }, 20);
  });
}

/** The camera shows a small disc on black: much lighter means white. */
export async function wasNeverWhite(page: Page): Promise<void> {
  const lightest = await page.evaluate(() => window.lightest);
  expect(lightest, "it was watched").toBeGreaterThan(0.01);
  expect(lightest, "how light the picture was").toBeLessThan(0.3);
}
