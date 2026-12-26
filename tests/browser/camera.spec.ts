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

test("known bug: swap camera, when the camera was just allowed", async ({
  app,
}) => {
  await app.open({ hasTwoCameras: true, isCameraAllowed: false });
  await app.button("Swap camera").click();
  // The list of cameras was read before the guest allowed the camera.
  test.fail();
  await expect(app.log).not.toContainText("Could not swap camera.", {
    timeout: 1000,
  });
  await app.usesCamera(2);
});

test("known bug: the app starts when the browser blocks storage", async ({
  app,
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "localStorage", {
      get: () => {
        throw new DOMException("Access is denied.", "SecurityError");
      },
    }),
  );
  await app.addPretendDevices();
  await page.goto("./");
  test.fail();
  await expect(app.button("Take photo")).toBeVisible({ timeout: 2000 });
});
