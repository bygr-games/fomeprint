// Runs Playwright with Bun, never with Node: `bun scripts/playwright.ts test`.
//
// Bun 1.3.10, which runs everything else here, can't do it: on Windows it never
// hears back from a browser it started, and nowhere can it download one (it says
// ERR_TLS_CERT_ALTNAME_INVALID). Bun 1.5.0 does both, so that version comes in as
// a package. Once "packageManager" is 1.5.0 or later, this file and the two
// @oven/bun packages can go: `bun --bun playwright test` is then enough.

const packages: Record<string, string> = {
  "win32-x64": "@oven/bun-windows-x64/bin/bun.exe",
  "linux-x64": "@oven/bun-linux-x64/bin/bun",
};

const newerBun = packages[`${process.platform}-${process.arch}`];
const bun = newerBun
  ? Bun.resolveSync(newerBun, import.meta.dir)
  : process.execPath;
const playwright = Bun.resolveSync("@playwright/test/cli", import.meta.dir);

const run = Bun.spawn([bun, "--bun", playwright, ...process.argv.slice(2)], {
  stdio: ["inherit", "inherit", "inherit"],
});
process.exit(await run.exited);
