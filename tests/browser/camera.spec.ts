import { DISC, expect, expectLight, test } from "./fomeprint";

test("the camera fills the whole picture, both halves of the diagonal", async ({
  app,
}) => {
  await app.open();
  const picture = await app.picture();
  expect(picture.notDarkAwayFrom(DISC.x, DISC.y, 0.17)).toEqual([]);
  await app.keepScreenshot("1-camera");
});

test("the photo is what the camera showed", async ({ app }) => {
  await app.open();
  await app.takePhoto();
  await app.sees((picture) => {
    expectLight(picture.light(), DISC);
    expect(picture.notDarkAwayFrom(DISC.x, DISC.y, 0.17)).toEqual([]);
  });
});

test("mirror turns the picture round, and back", async ({ app }) => {
  await app.open();
  await app.button("Mirror picture").click();
  await app.sees((picture) =>
    expectLight(picture.light(), { ...DISC, x: 1 - DISC.x }),
  );
  await app.button("Mirror picture").click();
  await app.seesCamera();
});

test("swap camera, when the camera was allowed on an earlier visit", async ({
  app,
}) => {
  await app.open({ hasTwoCameras: true });
  await app.button("Swap camera").click();
  await app.usesCamera(2);
  await app.button("Swap camera").click();
  await app.usesCamera(1);
});

test("swap camera, when the camera was just allowed", async ({ app }) => {
  await app.open({ hasTwoCameras: true, isCameraAllowed: false });
  await app.button("Swap camera").click();
  await app.usesCamera(2);
  await expect(app.log).not.toContainText("Could not swap camera.");
});

test("swap camera, when the browser started with the second one", async ({
  app,
}) => {
  await app.open({ hasTwoCameras: true, startsWith: 2 });
  await app.button("Swap camera").click();
  await app.usesCamera(1);
  await app.button("Swap camera").click();
  await app.usesCamera(2);
});

test("swap camera, pressed quickly: each press counts", async ({ app }) => {
  await app.open({ hasTwoCameras: true });
  const press = (times: number) =>
    app.button("Swap camera").evaluate((button: HTMLElement, times) => {
      for (let i = 0; i < times; i++) button.click();
    }, times);
  await press(3);
  await app.usesCamera(2);
  await press(4);
  await press(1);
  await app.usesCamera(1);
});

for (const kind of ["can't be reached", "isn't there"]) {
  test(`the app works when the browser's storage ${kind}`, async ({
    app,
    page,
  }) => {
    await page.addInitScript((kind) => {
      Object.defineProperty(window, "localStorage", {
        get: () => {
          if (kind === "isn't there") return null;
          throw new DOMException("Access is denied.", "SecurityError");
        },
      });
    }, kind);
    await app.open();
    await app.takePhoto();
    await app.button("Stickers").click();
    await app.uploadSticker();
    await expect(app.button("Uploaded 1")).toBeVisible();
    await expect(app.button("Delete sticker")).toBeEnabled();
    await expect(app.status).toBeHidden();
  });
}
