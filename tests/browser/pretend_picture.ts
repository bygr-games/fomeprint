// What the pretend cameras see: a light disc on black. The disc is off-centre, so
// that a mirrored, turned or shifted picture shows.

export const CAMERA_WIDTH = 640;
export const CAMERA_HEIGHT = 480;

type Disc = { x: number; y: number; radius: number };

const FIRST: Disc = { x: 200, y: 144, radius: 60 };
const SECOND: Disc = { x: 200, y: 336, radius: 60 };

export const PRETEND_CAMERAS = [
  { id: "first", label: "Pretend camera 1", disc: FIRST },
  { id: "second", label: "Pretend camera 2", disc: SECOND },
];

/** The first camera's picture as a video file that Chromium can use as a camera. */
export function firstCameraAsY4m(): Uint8Array {
  const header = `YUV4MPEG2 W${CAMERA_WIDTH} H${CAMERA_HEIGHT} F10:1 Ip A1:1 C420\nFRAME\n`;
  const pixels = CAMERA_WIDTH * CAMERA_HEIGHT;
  const file = new Uint8Array(header.length + pixels * 1.5);
  file.set(new TextEncoder().encode(header));
  file.fill(128, header.length + pixels); // no colour

  for (let i = 0; i < pixels; i++) {
    const x = i % CAMERA_WIDTH;
    const y = Math.floor(i / CAMERA_WIDTH);
    const inDisc = Math.hypot(x - FIRST.x, y - FIRST.y) < FIRST.radius;
    file[header.length + i] = inDisc ? 235 : 16;
  }
  return file;
}
