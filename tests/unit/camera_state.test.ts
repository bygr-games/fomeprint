import { pretendAppForEachTest } from "./pretend_app";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { DataStore } from "fra.ktu.red-component";
import { SnapshotCameraToVideoLayerCommand } from "../../src/editor/commands/layers/snapshot_camera_to_video_layer_command";
import {
  isCameraShowing,
  watchCamera,
} from "../../src/editor/managers/camera_manager";
import { executeCommand } from "../../src/ktu/helpers/commands_manager";

const app = pretendAppForEachTest();

class PretendStream {
  active = true;
  readonly track = new EventTarget();
  getVideoTracks = () => [this.track];
}

/** What the guest or the browser says to the last question for a camera. */
let answer: { resolve(stream: PretendStream): void; reject(error: Error): void };
let frames: (() => void)[];

function pretendDevices(mediaDevices: object | undefined): void {
  Object.defineProperty(navigator, "mediaDevices", {
    value: mediaDevices,
    configurable: true,
  });
}

beforeEach(() => {
  frames = [];
  Object.assign(globalThis, {
    requestAnimationFrame: (look: () => void) => frames.push(look),
  });
  pretendDevices({
    enumerateDevices: async () => [],
    getUserMedia: () =>
      new Promise((resolve, reject) => (answer = { resolve, reject })),
  });
  app().load();
  watchCamera();
});
afterEach(() => {
  Reflect.deleteProperty(navigator, "mediaDevices");
  Reflect.deleteProperty(globalThis, "requestAnimationFrame");
});

const state = () => app().get("fomeprint.cameraState");
const layerId = () => app().get("fomeprint.cameraLayerId");

/** As the component does. */
function ask(): void {
  navigator.mediaDevices.getUserMedia({ video: true }).catch(() => {});
}

function refuse(name: string): void {
  answer.reject(new DOMException("", name));
}

/** What the component draws once it has a stream. */
function draw(srcObject: PretendStream | null, video = {}): void {
  const resource = { srcObject, videoWidth: 640, readyState: 4, ...video };
  DataStore.getInstance().setStore("instances.editorScene.layers", [
    { id: layerId(), mainSprite: { texture: { source: { resource } } } },
  ]);
}

async function nextFrame(): Promise<void> {
  await Bun.sleep(1);
  await Bun.sleep(1); // after what was planned meanwhile
  frames.splice(0).forEach((look) => look());
}

async function show(): Promise<PretendStream> {
  const stream = new PretendStream();
  ask();
  answer.resolve(stream);
  await nextFrame();
  draw(stream);
  await nextFrame();
  expect(state()).toBe("showing");
  return stream;
}

test("the camera shows once its video has a size and a frame", async () => {
  const stream = new PretendStream();
  ask();
  await nextFrame();
  expect(state()).toBe("starting"); // The guest is still being asked.
  expect(frames).toHaveLength(0);

  answer.resolve(stream);
  await nextFrame();
  for (const video of [{ videoWidth: 0 }, { readyState: 1 }]) {
    draw(stream, video);
    await nextFrame();
    expect(state()).toBe("starting");
  }
  draw(stream);
  await nextFrame();
  expect(state()).toBe("showing");
  expect(frames).toHaveLength(0);
});

test("after a reset the camera doesn't show yet", async () => {
  await show();
  expect(isCameraShowing(layerId())).toBe(true);
  app().load();
  expect(isCameraShowing(layerId())).toBe(false);
});

test("nothing is watched any more when the component stops the stream", async () => {
  const stream = new PretendStream();
  ask();
  answer.resolve(stream);
  await nextFrame();
  expect(frames).toHaveLength(1);
  stream.active = false;
  await nextFrame();
  expect(frames).toHaveLength(0);
});

test("tells refused from missing, and works once there is a camera", async () => {
  for (const [name, expected] of [
    ["NotAllowedError", "refused"],
    ["SecurityError", "refused"],
    ["NotFoundError", "missing"],
    ["NotReadableError", "missing"],
  ]) {
    ask();
    refuse(name);
    await nextFrame();
    expect(state()).toBe(expected);
  }
  await show();
});

test("a swap to a camera that can't be used: no message if another one starts", async () => {
  await show();
  const seen: string[] = [];
  const spy = () => seen.push(state());
  navigator.mediaDevices
    .getUserMedia({ video: { deviceId: { exact: "broken" } } })
    .catch(() => {
      ask();
      spy();
    });
  spy();
  refuse("NotReadableError");
  await nextFrame();
  spy();
  expect(seen).toEqual(["starting", "starting", "starting"]);

  const other = new PretendStream();
  answer.resolve(other);
  await nextFrame();
  draw(other);
  await nextFrame();
  expect(state()).toBe("showing");
});

test("a camera that is unplugged is missing", async () => {
  const stream = await show();
  stream.active = false;
  stream.track.dispatchEvent(new Event("ended"));
  expect(state()).toBe("missing");
  expect(isCameraShowing(layerId())).toBe(false);
});

test("a browser without cameras", () => {
  pretendDevices(undefined);
  watchCamera();
  expect(state()).toBe("missing");
});

test("no photo is made without a picture of the camera", () => {
  draw(new PretendStream(), { readyState: 0 });
  executeCommand(new SnapshotCameraToVideoLayerCommand());
  expect(app().get("fomeprint.photographedLayerId")).toBeNull();
});
