import { pretendAppForEachTest } from "./pretend_app";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { DataStore } from "fra.ktu.red-component";
import { SwapCameraCommand } from "../../src/editor/commands/fomeprint/swap_camera_command";
import { executeCommand } from "../../src/ktu/helpers/commands_manager";

const app = pretendAppForEachTest();

let cameraIds: string[];

beforeEach(() => {
  Object.defineProperty(navigator, "mediaDevices", {
    value: {
      enumerateDevices: async () =>
        cameraIds.map((deviceId) => ({ kind: "videoinput", deviceId })),
    },
    configurable: true,
  });
});
afterEach(() => {
  Reflect.deleteProperty(navigator, "mediaDevices");
});

/** What the component draws while a camera runs. */
function run(deviceId: string): void {
  const track = { getSettings: () => ({ deviceId }) };
  const srcObject = { active: true, getVideoTracks: () => [track] };
  DataStore.getInstance().setStore("instances.editorScene.layers", [
    {
      id: app().get("fomeprint.cameraLayerId"),
      mainSprite: { texture: { source: { resource: { srcObject } } } },
    },
  ]);
}

const chosen = () =>
  app()
    .get("editorScene.layers")
    .find(({ type }: { type: string }) => type === "camera").cameraId;

async function press(times = 1): Promise<void> {
  for (let i = 0; i < times; i++) executeCommand(new SwapCameraCommand());
  await Bun.sleep(0);
}

test("goes round all cameras, from the one the browser started", async () => {
  cameraIds = ["front", "back", "wide"];
  app().load();
  run("back");
  const seen: string[] = [];
  for (let i = 0; i < 4; i++) {
    await press();
    seen.push(chosen());
    run(chosen());
  }
  expect(seen).toEqual(["wide", "front", "back", "wide"]);
});

test("each quick press counts, also before the next camera runs", async () => {
  cameraIds = ["front", "back", "wide"];
  app().load();
  run("front");
  await press(2);
  expect(chosen()).toBe("wide");
});

test("gets past a camera that can't be used", async () => {
  cameraIds = ["front", "broken", "wide"];
  app().load();
  run("front");
  await press();
  expect(chosen()).toBe("broken");
  run("front"); // The component then takes any other.
  await press();
  expect(chosen()).toBe("wide");
});

test("with one camera, it stays on", async () => {
  cameraIds = ["only"];
  app().load();
  run("only");
  await press(3);
  expect(chosen()).toBe("only");
  expect(app().messages).toEqual([]);
});

test("does nothing if the photo is taken meanwhile", async () => {
  cameraIds = ["front", "back"];
  app().load();
  run("front");
  const pressed = press();
  DataStore.getInstance().setStore("fomeprint.cameraLayerId", null);
  await pressed;
  expect(chosen()).toBe("");
  expect(app().messages).toEqual([]);
});

test("does nothing while a photo is being taken", async () => {
  cameraIds = ["front", "back"];
  app().load();
  run("front");
  const before = chosen();
  DataStore.getInstance().setStore(
    "fomeprint.photographedLayerId",
    app().get("fomeprint.cameraLayerId"),
  );
  await press();
  expect(chosen()).toBe(before);
});
