import { DEV_SITE } from "../../playwright.config";
import { test } from "./fomeprint";

test.use({ baseURL: DEV_SITE });

test("the dev server starts the app", async ({ app }) => {
  await app.open();
});
