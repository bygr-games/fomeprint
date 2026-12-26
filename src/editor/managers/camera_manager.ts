import { executeCommand } from "../../ktu/helpers/commands_manager";
import { FireErrorMessageCommand } from "../commands/fomeprint/fire_error_message_command";
import { DataStore, type CameraLayer } from "fra.ktu.red-component";

export type CameraDeviceOption = {
  id: string;
  label: string;
};

export const refreshAvailableCameras = async () => {
  let availableCameras: CameraDeviceOption[] = [];
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.enumerateDevices !== "function"
  ) {
    executeCommand(
      new FireErrorMessageCommand(
        "Camera access is not supported in this browser.",
      ),
    );
  }

  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    availableCameras = devices
      .filter((device) => device.kind === "videoinput")
      .map((device, index) => ({
        id: device.deviceId,
        label: device.label || `Camera ${index + 1}`,
      }))
      .filter((camera) => camera.id.length > 0);
  } catch {
    availableCameras = [];
    executeCommand(
      new FireErrorMessageCommand("Could not list camera devices."),
    );
  }
  DataStore.getInstance().setStore(
    "fomeprint.availableCameras",
    availableCameras,
  );
};

/** The video that a camera layer draws, once it has one. */
const getCameraVideo = (layerId: number): HTMLVideoElement | undefined => {
  const layers: CameraLayer[] | undefined = DataStore.getInstance().getStore(
    "instances.editorScene.layers",
  );
  return layers?.find(({ id }) => id === layerId)?.mainSprite?.texture?.source
    ?.resource;
};

const getRunningStream = (video?: HTMLVideoElement): MediaStream | undefined => {
  const stream = video?.srcObject as MediaStream | null | undefined;
  return stream?.active ? stream : undefined;
};

/**
 * The camera that a camera layer shows now, which the browser may have chosen.
 * Undefined while none runs. It is read from the video that the layer draws, as the
 * component doesn't tell, and opening the camera again to ask isn't safe on phones.
 */
export const getRunningCameraId = (layerId: number): string | undefined =>
  getRunningStream(getCameraVideo(layerId))
    ?.getVideoTracks()[0]
    ?.getSettings().deviceId;

/** Whether there is a picture of the camera to take a photo of. */
export const isCameraShowing = (layerId: number | null): boolean => {
  const video = layerId === null ? undefined : getCameraVideo(layerId);
  return (
    !!video &&
    !!getRunningStream(video) &&
    video.videoWidth > 0 &&
    video.readyState >= 2 // HAVE_CURRENT_DATA
  );
};

/** While starting, the browser may be asking the guest. */
export type CameraState = "starting" | "showing" | "refused" | "missing";

const setCameraState = (state: CameraState): void =>
  DataStore.getInstance().setStore("fomeprint.cameraState", state);

/**
 * Keeps "fomeprint.cameraState" up to date. The component opens the camera, but tells
 * nobody how that goes, so this listens in on what it asks of the browser. It never
 * opens a camera itself. Call it before the component is made.
 */
export const watchCamera = (): void => {
  const devices = navigator.mediaDevices;
  if (!devices?.getUserMedia) {
    setCameraState("missing");
    return;
  }
  const open = devices.getUserMedia.bind(devices);
  let lastAttempt = 0;

  devices.getUserMedia = async (constraints) => {
    const attempt = ++lastAttempt;
    const isLast = () => attempt === lastAttempt;
    setCameraState("starting");
    try {
      const stream = await open(constraints);
      stream.getVideoTracks()[0]?.addEventListener("ended", () => {
        // Unplugged or taken away. The component may start another one.
        if (isLast()) setCameraState("missing");
      });
      waitForPicture(stream, isLast);
      return stream;
    } catch (error) {
      const isRefusal =
        error instanceof DOMException &&
        ["NotAllowedError", "SecurityError"].includes(error.name);
      // If the chosen camera can't be used, the component tries any other at once.
      setTimeout(() => {
        if (isLast()) setCameraState(isRefusal ? "refused" : "missing");
      }, 0);
      throw error;
    }
  };
};

/**
 * Looks at every frame, only from when the camera is open until its picture is there.
 * The component stops a stream that it doesn't need any more.
 */
const waitForPicture = (stream: MediaStream, isLast: () => boolean): void => {
  const look = () => {
    if (!isLast() || !stream.active) {
      return;
    }
    const store = DataStore.getInstance();
    if (isCameraShowing(store.getStore("fomeprint.cameraLayerId"))) {
      setCameraState("showing");
      return;
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
};
