// Opening a file that may be anything.

import { readFile } from "node:fs/promises";
import { collectDownloads } from "./downloads";
import {
  DISC,
  expect,
  expectLight,
  LOW_LEFT,
  test,
  type Fomeprint,
} from "./fomeprint";

const PROBLEM = "Could not open this file";
const SCENE = "scene.fomeprint.red";
const STICKER = "public/assets/symbols/symbol-1.svg";

/** Takes a photo, adds sunglasses, goes to the print screen and saves the scene. */
async function saveScene(app: Fomeprint): Promise<string> {
  await app.open();
  await app.takePhoto();
  await app.addSunglasses();
  const downloads = collectDownloads(app.page);
  await app.button("Next").click();
  await app.button("Download").click();
  const [, scene] = await downloads.pictureAndScene();
  return readFile(await scene.path(), "utf8");
}

type Scene = { assets: Record<string, string> };

/** The scene with other addresses for its pictures. */
function withAddresses(
  scene: string,
  change: (address: string) => string,
): string {
  const { assets, ...others }: Scene = JSON.parse(scene);
  const changed = Object.entries(assets).map(([key, address]) => [
    key,
    change(address),
  ]);
  return JSON.stringify({ ...others, assets: Object.fromEntries(changed) });
}

const isPhoto = (address: string) => address.startsWith("data:");

async function seesPhotoAndSunglasses(app: Fomeprint): Promise<void> {
  const right = { left: 0.65, top: 0, right: 1, bottom: 0.45 };
  await app.sees((picture) => {
    expectLight(picture.light(LOW_LEFT), { x: 0.5, y: 0.5 });
    expectLight(picture.light(right), { x: DISC.x });
  });
}

async function seesProblem(app: Fomeprint): Promise<void> {
  await expect(app.status).toContainText(PROBLEM);
  await expect(app.status).toBeInViewport({ ratio: 1 });
}

test("a file that can't be opened: a message on every screen, and nothing else changes", async ({
  app,
}) => {
  await app.open();
  await app.openFile("notes.txt", "Buy milk", "text/plain");
  await seesProblem(app);
  await app.keepScreenshot("not-opened-1");
  await expect(app.button("Take photo")).toBeEnabled();
  await app.seesCamera();

  await app.takePhoto();
  await expect(app.status).toBeHidden();
  await app.addSunglasses();
  await app.openFile("notes.txt", "Buy milk", "text/plain");
  await seesProblem(app);
  await app.keepScreenshot("not-opened-2");
  await seesPhotoAndSunglasses(app);

  await app.button("Next").click();
  await expect(app.status).toHaveText(app.nothingToSay);
  await app.openFile("notes.txt", "Buy milk", "text/plain");
  await seesProblem(app);
  await app.keepScreenshot("not-opened-3");
  await expect(app.button("Download")).toBeVisible();
  await seesPhotoAndSunglasses(app);

  await app.button("Back").click();
  await app.button("Next").click();
  await expect(app.status).toHaveText(app.nothingToSay);
});

test("damaged and strange files give the message", async ({ app }) => {
  const scene = await saveScene(app);
  const files: [string, string, string?][] = [
    ["empty", ""],
    ["half a scene", scene.slice(0, scene.length / 2)],
    ["other data", '{"name":"something else"}', "application/json"],
    ["nothing", "null"],
    [
      "a scene with a damaged photo",
      withAddresses(scene, (address) =>
        isPhoto(address) ? "data:image/png;base64,AAAA" : address,
      ),
    ],
    ["a damaged picture", "not a picture", "image/png"],
    ["a picture that browsers can't show", "not a picture", "image/heic"],
  ];
  for (const [what, content, type] of files) {
    await test.step(what, async () => {
      await app.openFile("file", content, type);
      await seesProblem(app);
      await expect(app.button("Download")).toBeVisible();
      await seesPhotoAndSunglasses(app);
      // The message goes away, so that the next one is a new one.
      await app.button("Back").click();
      await app.button("Next").click();
      await expect(app.status).toHaveText(app.nothingToSay);
    });
  }

  await app.openFile(SCENE, scene);
  await expect(app.button("Stickers")).toBeVisible();
  await expect(app.status).toBeHidden();
  await seesPhotoAndSunglasses(app);
});

test("a scene can't load anything from elsewhere", async ({ app, page }) => {
  const scene = await saveScene(app);
  const requests: string[] = [];
  await page.route(/elsewhere/, (route) => {
    requests.push(route.request().url());
    return route.abort();
  });
  for (const address of [
    "https://elsewhere.example/a.png",
    "//elsewhere.example/a.png",
    "/\\elsewhere.example/a.png",
    "/{/elsewhere.example/a.png,b}",
    "/elsewhere/a.json",
    "data:application/json,elsewhere",
  ]) {
    await test.step(address, async () => {
      await app.openFile(
        SCENE,
        withAddresses(scene, (old) => (isPhoto(old) ? old : address)),
      );
      await seesProblem(app);
      await app.button("Back").click();
      await app.button("Next").click();
      await expect(app.status).toHaveText(app.nothingToSay);
    });
  }
  expect(requests).toEqual([]);
});

test("a scene from when the site had another address keeps its stickers", async ({
  app,
  page,
}) => {
  const scene = await saveScene(app);
  await page.reload();
  await app.seesCamera();
  await app.openFile(
    SCENE,
    withAddresses(scene, (address) =>
      isPhoto(address) ? address : `/fomeprint${address}`,
    ),
  );
  await expect(app.button("Stickers")).toBeVisible();
  await seesPhotoAndSunglasses(app);
});

test("a picture that is opened becomes a sticker", async ({ app }) => {
  await app.open();
  await app.takePhoto();
  await app.button("Next").click();
  await app.openFile("star.svg", await readFile(STICKER), "image/svg+xml");
  await expect(app.button("Delete sticker")).toBeEnabled();
  await expect(app.status).toBeHidden();
  await app.button("Stickers").click();
  await expect(app.button("Uploaded 1")).toBeVisible();
});

test("a full storage is said when a picture is opened at the top", async ({
  app,
}) => {
  const openPicture = async () =>
    app.openFile("star.svg", await readFile(STICKER), "image/svg+xml");
  const seesFull = async () => {
    await expect(app.status).toContainText("the storage is full");
    await expect(app.status).toBeInViewport({ ratio: 1 });
    await app.status.click({ trial: true }); // nothing covers it
    for (const name of ["Stickers", "Delete sticker", "Next"]) {
      await expect(app.button(name)).toBeEnabled();
      await expect(app.button(name)).toBeInViewport({ ratio: 1 });
    }
  };
  await app.open();
  await app.fillStorage();

  await test.step("on the camera screen", async () => {
    await openPicture();
    await seesFull();
    await app.keepScreenshot("opened-and-not-saved");
  });

  await test.step("on the print screen", async () => {
    await app.button("Next").click();
    await expect(app.status).toHaveText(app.nothingToSay);
    await openPicture();
    await seesFull();
  });

  await test.step("on the screen with the stickers", async () => {
    // A file that can't be used has its own message.
    await app.openFile("notes.txt", "Buy milk", "text/plain");
    await seesProblem(app);
    await openPicture();
    await seesFull();
  });

  await app.button("Stickers").click();
  await expect(app.status).toBeHidden();
  await app.button("Close sticker store").click();
  await expect(app.status).toBeHidden();
});
