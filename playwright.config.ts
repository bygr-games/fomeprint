import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { defineConfig } from "@playwright/test";
import { firstCameraAsY4m } from "./tests/browser/pretend_picture";

// On Windows an older Bun waits forever for the browser it started.
if (!Bun.semver.satisfies(Bun.version, ">=1.5.0")) {
  throw new Error(
    `The browser tests need Bun 1.5.0 or later; this is ${Bun.version}.`,
  );
}

// The built site.
const PORT = 4391;
const site = `http://localhost:${PORT}/`;

const camera = `${import.meta.dirname}/browser-results/camera.y4m`;
if (process.env.TEST_WORKER_INDEX === undefined) {
  // Once, not again in every worker.
  mkdirSync(dirname(camera), { recursive: true });
  writeFileSync(camera, firstCameraAsY4m());
}

const chromium = {
  browserName: "chromium" as const,
  launchOptions: {
    args: [
      "--use-fake-ui-for-media-stream", // allows the camera without asking
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-video-capture=${camera}`,
      "--enable-unsafe-swiftshader",
    ],
  },
};

export default defineConfig({
  testDir: "tests/browser",
  outputDir: "browser-results/failures",
  reporter: "list",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: process.env.CI ? 2 : 3,
  timeout: 120_000,
  use: {
    baseURL: site,
    trace: { mode: "retain-on-failure", screenshots: false },
  },
  webServer: {
    command: `"${process.execPath}" --bun node_modules/vite/bin/vite.js preview --port ${PORT} --strictPort`,
    url: site,
  },
  projects: [
    {
      name: "chrome-phone",
      use: {
        ...chromium,
        viewport: { width: 360, height: 640 },
        hasTouch: true,
        // Not isMobile: Playwright then can't press what is off to the side.
      },
    },
    {
      name: "chrome-computer",
      use: { ...chromium, viewport: { width: 1024, height: 600 } },
    },
    {
      name: "safari-iphone",
      // Safari has no Web Bluetooth.
      testIgnore: "printing.spec.ts",
      use: {
        browserName: "webkit",
        viewport: { width: 390, height: 664 },
        hasTouch: true,
        isMobile: true,
      },
    },
  ],
});
