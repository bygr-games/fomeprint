import { DISC, LOW_LEFT, expect, expectLight, test } from "./fomeprint";

test("add a sticker, move it, turn it and delete it", async ({ app }) => {
  await app.open();
  await app.takePhoto();
  await app.keepScreenshot("2-decorate");

  await app.button("Stickers").click();
  await app.button("Accesories").click();
  await app.keepScreenshot("3-stickers");
  await app.button("Close sticker store").click();

  await app.addSunglasses();

  await app.drag({ x: 0.5, y: 0.5 }, { x: 0.3, y: 0.7 });
  await app.sees((picture) => {
    const sticker = picture.light(LOW_LEFT);
    expectLight(sticker, { x: 0.3, y: 0.7 });
    expect(sticker.width).toBeGreaterThan(2 * sticker.height);
  });
  // The box around it goes along.
  const box = (await app.page.locator(".selection-box").boundingBox())!;
  const picture = (await app.canvas.boundingBox())!;
  expect((box.x + box.width / 2 - picture.x) / picture.width).toBeCloseTo(0.3, 1);
  expect((box.y + box.height / 2 - picture.y) / picture.height).toBeCloseTo(0.7, 1);

  await app.turnAQuarter({ x: 0.3, y: 0.7 });
  await app.sees((picture) => {
    const sticker = picture.light(LOW_LEFT);
    expectLight(sticker, { x: 0.3, y: 0.7 });
    expect(sticker.height).toBeGreaterThan(2 * sticker.width);
  });
  await app.keepScreenshot("4-sticker");

  await app.button("Delete sticker").click();
  await app.sees((picture) => expectLight(picture.light(), DISC));
});

test("going back keeps the photo and its stickers", async ({ app, page }) => {
  await app.open();
  await app.takePhoto();
  await app.addSunglasses();
  const seesSticker = () =>
    app.sees((picture) => {
      expectLight(picture.light(LOW_LEFT), { x: 0.5, y: 0.5 });
      expectLight(
        picture.light({ ...LOW_LEFT, left: 0.65, top: 0, right: 1 }),
        {
          x: DISC.x,
        },
      );
    });

  await app.button("Next").click();
  await expect(app.button("Print")).toBeVisible();
  await app.button("Back").click();
  await expect(app.button("Stickers")).toBeVisible();
  await seesSticker();

  // The phone's own back button does the same.
  await app.button("Next").click();
  await page.goBack();
  await expect(app.button("Stickers")).toBeVisible();
  await seesSticker();
});

test("going back to the camera asks first", async ({ app, page }) => {
  await app.open();
  await app.takePhoto();

  await page.goBack();
  await expect(page.getByRole("dialog")).toContainText("Reset scene?");
  await app.button("Cancel").click();
  await expect(app.button("Stickers")).toBeVisible();

  await page.goBack();
  await app.button("Reset").click();
  await expect(app.button("Take photo")).toBeVisible();
  await app.seesCamera();
});

test("reset throws the photo away, but not when cancelled", async ({
  app,
  page,
}) => {
  await app.open();
  await app.takePhoto();
  await app.addSunglasses();

  await app.button("Reset scene").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await app.keepScreenshot("8-reset");
  await app.button("Cancel").click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await app.sees((picture) =>
    expectLight(picture.light(LOW_LEFT), { x: 0.5, y: 0.5 }),
  );

  await app.button("Reset scene").click();
  await app.button("Reset").click();
  await expect(app.button("Take photo")).toBeVisible();
  await app.seesCamera();
});

test("a full storage is said where the guest sees it", async ({ app }) => {
  await app.open();
  await app.takePhoto();
  await app.fillStorage();

  await app.button("Stickers").click();
  await app.uploadSticker();
  await expect(app.log).toContainText("Could not save uploaded stickers");
  await expect(app.status).toContainText("the storage is full");
  await app.status.click({ trial: true }); // nothing covers it
  await app.keepScreenshot("sticker-not-saved");

  // The sticker can be used now.
  await expect(app.button("Uploaded 1")).toBeVisible();
  await expect(app.button("Delete sticker")).toBeEnabled();

  await app.button("Close sticker store").click();
  await expect(app.status).toBeHidden();
  await app.button("Stickers").click();
  await expect(app.status).toBeHidden();
});
