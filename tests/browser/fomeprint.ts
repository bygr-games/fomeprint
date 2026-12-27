// What the browser tests share: opening the camera app with pretend devices, and
// doing and seeing what a guest does and sees.

import {
  test as base,
  expect,
  type CDPSession,
  type Locator,
  type Page,
} from "@playwright/test";
import { PARTS, Picture, type Light } from "./picture";

export { expect };

/** Where the first camera's disc is in a square, mirrored picture. */
export const DISC: Light = { x: 0.75, y: 0.3, width: 0.25, height: 0.25 };

/** Where a sticker can be without touching the disc. */
export const LOW_LEFT = { left: 0, top: 0.45, right: 0.6, bottom: 1 };

/** Whether something light is where it should be, give or take a little. */
export function expectLight(light: Light, expected: Partial<Light>): void {
  for (const [key, value] of Object.entries(expected)) {
    const difference = Math.abs(light[key as keyof Light] - value);
    expect(difference, `${key} of ${JSON.stringify(light)}`).toBeLessThan(0.05);
  }
}

type Point = { x: number; y: number };

const bundles = new Map<string, Promise<string>>();

/** A script of this folder and what it imports, ready to run in a page. */
function bundle(name: string): Promise<string> {
  let script = bundles.get(name);
  if (!script) {
    script = Bun.build({
      entrypoints: [`${import.meta.dirname}/${name}.ts`],
      target: "browser",
      format: "iife",
    }).then(({ outputs }) => outputs[0].text());
    bundles.set(name, script);
  }
  return script;
}

/**
 * Runs in the page: draws at most 3 times a second instead of 60. Without a graphics
 * card each drawing is a lot of work, and several tests run at the same time.
 */
function drawLessOften(): void {
  const waitForFrame = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (draw) =>
    window.setTimeout(() => waitForFrame(draw), 300);
  window.cancelAnimationFrame = (id) => window.clearTimeout(id);
}

export class Fomeprint {
  readonly isPhone: boolean;
  readonly isSafari: boolean;
  readonly canvas: Locator;
  readonly status: Locator;
  readonly log: Locator;
  readonly paper: Locator;

  constructor(
    readonly page: Page,
    readonly project: string,
  ) {
    this.isPhone = project !== "chrome-computer";
    this.isSafari = project === "safari-iphone";
    this.canvas = page.locator("#canvasContainer canvas");
    this.status = page.getByRole("status");
    this.log = page.locator(".extra-settings-error-messages");
    this.paper = page.getByLabel("Paper Size");
  }

  /** What the print screen says when there is no news. */
  get nothingToSay(): string {
    return this.isSafari ? "Printing doesn't work here." : "Ready to print.";
  }

  button(name: string) {
    return this.page.getByRole("button", { name, exact: true });
  }

  /** Opens the app and waits until the camera shows. */
  async open({
    hasTwoCameras = false,
    isCameraAllowed = true,
    startsWith = 1 as 1 | 2,
  } = {}) {
    if (startsWith === 2) {
      await this.page.addInitScript(() => (window.startingCameraId = "second"));
    }
    if (isCameraAllowed) {
      await this.page.addInitScript(() => (window.isCameraAllowed = true));
    }
    if (hasTwoCameras && !this.isSafari) {
      await this.page.addInitScript(await bundle("pretend_cameras"));
    }
    await this.addPretendDevices();
    await this.page.goto("./");
    await this.usesCamera(startsWith);
    // Playwright scrolls the page if it has to try again to press a button that is off.
    await expect(this.button("Take photo")).toBeEnabled();
  }

  async addPretendDevices(): Promise<void> {
    await this.page.addInitScript(drawLessOften);
    await this.page.addInitScript(
      await bundle(this.isSafari ? "pretend_cameras" : "pretend_bluetooth"),
    );
    if (this.isPhone) {
      // Phones feel five or more fingers; the browsers here pretend to feel one.
      await this.page.addInitScript(() =>
        Object.defineProperty(navigator, "maxTouchPoints", { value: 5 }),
      );
    }
  }

  /** The picture as it is drawn now, stickers and all. */
  async picture(): Promise<Picture> {
    const parts = await this.canvas.evaluate(
      (canvas: HTMLCanvasElement, size) => {
        const { width, height } = canvas;
        const copy = document.createElement("canvas");
        copy.width = width;
        copy.height = height;
        const context = copy.getContext("2d")!;
        context.drawImage(canvas, 0, 0);
        const { data } = context.getImageData(0, 0, width, height);

        const sums = Array.from({ length: size }, () => Array(size).fill(0));
        const counts = Array.from({ length: size }, () => Array(size).fill(0));
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const row = Math.floor((y / height) * size);
            const column = Math.floor((x / width) * size);
            const i = (y * width + x) * 4;
            sums[row][column] += (data[i] + data[i + 1] + data[i + 2]) / 765;
            counts[row][column]++;
          }
        }
        return sums.map((row, y) => row.map((sum, x) => sum / counts[y][x]));
      },
      PARTS,
    );
    return new Picture(parts);
  }

  /** Every dot on the screen: row by row, "#" for black and "." for white. */
  async dots(): Promise<string[]> {
    await this.drawsAgain();
    return this.canvas.evaluate((canvas: HTMLCanvasElement) => {
      const { width, height } = canvas;
      const copy = document.createElement("canvas");
      copy.width = width;
      copy.height = height;
      const context = copy.getContext("2d")!;
      context.drawImage(canvas, 0, 0);
      const { data } = context.getImageData(0, 0, width, height);
      return Array.from({ length: height }, (_, y) =>
        Array.from({ length: width }, (_, x) =>
          data[(y * width + x) * 4] < 128 ? "#" : ".",
        ).join(""),
      );
    });
  }

  /** Waits until the picture is as it should be. */
  async sees(check: (picture: Picture) => void): Promise<void> {
    await expect(async () => check(await this.picture())).toPass({
      timeout: 10_000,
      intervals: [50, 100, 200],
    });
  }

  /** The first camera, mirrored, as guests expect of a selfie. */
  async seesCamera(): Promise<void> {
    await this.usesCamera(1);
  }

  /** Which of the pretend cameras is on: the second has its disc lower. */
  async usesCamera(number: 1 | 2): Promise<void> {
    const y = number === 1 ? DISC.y : 1 - DISC.y;
    await this.sees((picture) => expectLight(picture.light(), { ...DISC, y }));
  }

  /** Takes a photo, and waits until it is there. */
  async takePhoto(): Promise<void> {
    await this.button("Take photo").click();
    await expect(this.button("Stickers")).toBeVisible();
    await this.drawsAgain();
    await this.seesCamera();
  }

  /** Adds a wide sticker in the middle, and waits until it is there. */
  async addSunglasses(): Promise<void> {
    await this.button("Stickers").click();
    await this.button("Accesories").click();
    await this.button("Accesories 5").click();
    await this.button("Close sticker store").click();
    await this.sees((picture) =>
      expectLight(picture.light(LOW_LEFT), { x: 0.5, y: 0.5 }),
    );
  }

  /** Leaves no room in the storage for even one letter. */
  async fillStorage(): Promise<void> {
    await this.page.evaluate(() => {
      for (let size = 2 ** 23, filled = ""; size >= 1; size /= 2) {
        try {
          localStorage.setItem("filled", filled + "x".repeat(size));
          filled += "x".repeat(size);
        } catch {
          // Too much: try half.
        }
      }
    });
  }

  /** Chooses a picture of the guest's own as a sticker. */
  async uploadSticker(): Promise<void> {
    await this.chooseSticker("public/assets/symbols/symbol-1.svg");
  }

  /** Chooses any file as a sticker. */
  async chooseSticker(
    file: Parameters<Locator["setInputFiles"]>[0],
  ): Promise<void> {
    await this.page.getByLabel("Upload sticker image").setInputFiles(file);
  }

  /** Chooses a file with the button at the top. */
  async openFile(
    name: string,
    content: string | Buffer,
    mimeType = "application/octet-stream",
  ): Promise<void> {
    const choosing = this.page.waitForEvent("filechooser");
    await this.button("Open file").click();
    const buffer = Buffer.from(content);
    await (await choosing).setFiles({ name, mimeType, buffer });
  }

  /** Drags from one place in the picture to another; both from 0 to 1. */
  async drag(from: Point, to: Point): Promise<void> {
    if (this.isPhone) {
      await this.moveFingers([[from, to]]);
      return;
    }
    const [start, end] = await this.onScreen([from, to]);
    await this.page.mouse.move(start.x, start.y);
    await this.page.mouse.down();
    await this.page.mouse.move(end.x, end.y, { steps: 5 });
    await this.page.mouse.up();
  }

  /** Turns the chosen sticker a quarter: two fingers, or Ctrl and the wheel. */
  async turnAQuarter(centre: Point): Promise<void> {
    if (this.isPhone) {
      const reach = 0.15;
      const path = (start: number) =>
        Array.from({ length: 10 }, (_, step) => {
          const angle = start + ((step / 9) * Math.PI) / 2;
          return {
            x: centre.x + reach * Math.cos(angle),
            y: centre.y + reach * Math.sin(angle),
          };
        });
      await this.moveFingers([path(0), path(Math.PI)]);
      return;
    }
    const [point] = await this.onScreen([centre]);
    await this.page.mouse.move(point.x, point.y);
    await this.page.keyboard.down("Control");
    await this.page.mouse.wheel(0, (-100 * Math.PI) / 2);
    await this.page.keyboard.up("Control");
  }

  /** Puts down a finger at the start of each path, moves all, and lifts them. */
  private async moveFingers(paths: Point[][]): Promise<void> {
    const fingers = await Promise.all(paths.map((path) => this.onScreen(path)));
    const steps = fingers[0].map((_, step) =>
      fingers.map((path) => path[step]),
    );
    const send = this.isSafari
      ? this.sendPointerEvents
      : await this.touchSender();

    for (let down = 1; down <= fingers.length; down++) {
      await send("touchStart", steps[0].slice(0, down));
    }
    for (const points of steps.slice(1)) {
      await send("touchMove", points);
    }
    for (let left = fingers.length - 1; left >= 0; left--) {
      await send("touchEnd", steps.at(-1)!.slice(0, left));
    }
  }

  private async touchSender() {
    const session: CDPSession = await this.page
      .context()
      .newCDPSession(this.page);
    return (type: "touchStart" | "touchMove" | "touchEnd", points: Point[]) =>
      session.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: points.map((point, id) => ({ ...point, id })),
      });
  }

  /** Playwright can't touch Safari's engine with two fingers, so the page does. */
  private readonly sendPointerEvents = async (
    type: "touchStart" | "touchMove" | "touchEnd",
    points: Point[],
  ): Promise<void> => {
    await this.canvas.evaluate(
      (canvas, { type, points }) => {
        const send = (name: string, { x, y }: Point, id: number) =>
          canvas.dispatchEvent(
            new PointerEvent(name, {
              pointerId: id + 1,
              pointerType: "touch",
              isPrimary: id === 0,
              clientX: x,
              clientY: y,
              bubbles: true,
              cancelable: true,
            }),
          );
        if (type === "touchStart") {
          send("pointerdown", points.at(-1)!, points.length - 1);
        } else if (type === "touchMove") {
          points.forEach((point, id) => send("pointermove", point, id));
        } else {
          send("pointerup", { x: 0, y: 0 }, points.length);
        }
      },
      { type, points },
    );
  };

  private async onScreen(places: Point[]): Promise<Point[]> {
    const box = (await this.canvas.boundingBox())!;
    return places.map(({ x, y }) => ({
      x: box.x + x * box.width,
      y: box.y + y * box.height,
    }));
  }

  /** Waits until what is on the screen was drawn after the last change. */
  private async drawsAgain(): Promise<void> {
    await this.page.evaluate(async () => {
      for (let frame = 0; frame < 3; frame++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
    });
  }

  /** Keeps a picture of the whole screen, to look at after the run. */
  async keepScreenshot(name: string, { fullPage = false } = {}): Promise<void> {
    await this.drawsAgain();
    await this.page.screenshot({
      animations: "disabled",
      path: `browser-results/screens/${this.project}/${name}.png`,
      fullPage,
    });
  }
}

export const test = base.extend<{ app: Fomeprint }>({
  app: async ({ page, baseURL }, use, { project }) => {
    // Photos stay on the phone: nothing is ever sent, and only fonts are fetched
    // from elsewhere.
    const suspicious: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      const isExpected =
        !url.protocol.startsWith("http") ||
        url.origin === new URL(baseURL!).origin ||
        ["fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname);
      if (!isExpected || request.method() !== "GET") {
        suspicious.push(`${request.method()} ${url.origin}${url.pathname}`);
      }
    });

    await use(new Fomeprint(page, project.name));

    expect(suspicious, "requests that might carry a photo").toEqual([]);
  },
});
