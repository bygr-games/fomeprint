// Runs in the page, before the app: two pretend cameras. For Safari's engine, which
// has none of its own to pretend with, and for swapping in Chrome, where a camera
// that shows a known picture is always the only one.
//
// Safari's engine on Windows can't even read a picture from a video, so what the
// app gets as a video element is really a canvas.

import {
  CAMERA_HEIGHT,
  CAMERA_WIDTH,
  PRETEND_CAMERAS,
} from "./pretend_picture";

declare global {
  interface Window {
    /** The guest allowed the camera on an earlier visit. */
    isCameraAllowed?: boolean;
    /** The camera that the browser chooses, if not the first. */
    startingCameraId?: string;
  }
}

class PretendStream {
  constructor(readonly camera: (typeof PRETEND_CAMERAS)[number]) {}
  active = true;
  private readonly track = Object.assign(new EventTarget(), {
    stop: () => {
      this.active = false;
    },
    getSettings: () => ({ deviceId: this.camera.id }),
  });
  getTracks = () => [this.track];
  getVideoTracks = () => [this.track];
}

let isAllowed = window.isCameraAllowed === true;

Object.defineProperty(navigator, "mediaDevices", {
  value: {
    // Until the camera is allowed, a browser says only that there is one.
    enumerateDevices: async () =>
      isAllowed
        ? PRETEND_CAMERAS.map(({ id, label }) => ({
            kind: "videoinput",
            deviceId: id,
            label,
          }))
        : [{ kind: "videoinput", deviceId: "", label: "" }],
    getUserMedia: async ({ video }: { video: true | WantedCamera }) => {
      isAllowed = true;
      const id =
        video === true ? window.startingCameraId : video.deviceId.exact;
      return new PretendStream(
        PRETEND_CAMERAS.find((camera) => camera.id === id) ??
          PRETEND_CAMERAS[0],
      );
    },
  },
});

type WantedCamera = { deviceId: { exact?: string } };

const createElement = document.createElement.bind(document);

document.createElement = (name: string, options?: ElementCreationOptions) =>
  name === "video" ? pretendVideo() : createElement(name, options);

function pretendVideo(): HTMLElement {
  const canvas = createElement("canvas");
  let shown: PretendStream | null = null;
  canvas.width = CAMERA_WIDTH;
  canvas.height = CAMERA_HEIGHT;

  return Object.defineProperties(canvas, {
    videoWidth: { value: CAMERA_WIDTH },
    videoHeight: { value: CAMERA_HEIGHT },
    readyState: { get: () => (shown ? 4 : 0) },
    canPlayType: { value: () => "" },
    play: { value: async () => {} },
    pause: { value: () => {} },
    srcObject: {
      get: () => shown,
      set(stream: PretendStream | null) {
        shown = stream;
        const context = canvas.getContext("2d")!;
        context.fillRect(0, 0, CAMERA_WIDTH, CAMERA_HEIGHT);
        if (!stream) return;
        const { x, y, radius } = stream.camera.disc;
        context.fillStyle = "white";
        context.beginPath();
        context.arc(x, y, radius, 0, 2 * Math.PI);
        context.fill();
        context.fillStyle = "black";
      },
    },
  });
}
