import {
  cacheAsset,
  DataStore,
  type SceneState,
  type CameraLayerState,
  VideoLayer,
} from "fra.ktu.red-component";
import { Rectangle, type Application } from "pixi.js";
import type { ICommand } from "../icommand";
import { touchThingsById } from "../../helpers/active_helper";
import { isCameraShowing } from "../../managers/camera_manager";
import { loadPicture } from "../../managers/picture_loader";
import { executeCommand } from "../../../ktu/helpers/commands_manager";
import { FireErrorMessageCommand } from "../fomeprint/fire_error_message_command";

type RuntimeLayer = {
  id: number;
  mainSprite?: {
    visible?: boolean;
    texture?: {
      source?: {
        resource?: HTMLVideoElement;
      };
    };
  };
};

/** Whether the photo of this camera layer is still being made. */
export const isTakingPhoto = (cameraLayerId: number): boolean =>
  DataStore.getInstance().getStore("fomeprint.photographedLayerId") ===
  cameraLayerId;

export class SnapshotCameraToVideoLayerCommand implements ICommand {
  historyLabel = "SnapshotCameraToVideoLayerCommand";
  undoable?: boolean = false;

  constructor(private readonly sceneStateId: string = "editorScene") {}

  execute(): void {
    void this.captureAndCreateVideoLayer();
  }

  revert(): void {}

  private async captureAndCreateVideoLayer(): Promise<void> {
    let photographedLayerId: number | null = null;
    let video: HTMLVideoElement | undefined;
    try {
      let sceneState = DataStore.getInstance().getStore(this.sceneStateId) as
        | SceneState
        | undefined;
      if (!sceneState) {
        console.warn("[snapshot] scene state not found", this.sceneStateId);
        return;
      }

      const cameraLayer = sceneState.layers.find(
        (layer) => layer.type === "camera",
      ) as CameraLayerState | undefined;
      if (!cameraLayer) {
        console.warn("[snapshot] no camera layer available");
        return;
      }
      if (isTakingPhoto(cameraLayer.id) || !isCameraShowing(cameraLayer.id)) {
        return;
      }

      const runtimeLayers = DataStore.getInstance().getStore(
        `instances.${this.sceneStateId}.layers`,
      ) as RuntimeLayer[] | undefined;

      const runtimeCameraLayer = runtimeLayers?.find(
        (layer) => layer.id === cameraLayer.id,
      );
      if (!runtimeCameraLayer?.mainSprite) {
        console.warn("[snapshot] runtime camera layer is not ready");
        return;
      }

      const application = DataStore.getInstance().getStore("application") as
        | Application
        | undefined;
      if (!application) {
        console.warn("[snapshot] application store not found");
        return;
      }

      photographedLayerId = cameraLayer.id;
      DataStore.getInstance().setStore(
        "fomeprint.photographedLayerId",
        photographedLayerId,
      );
      DataStore.getInstance().setStore("fomeprint.photoMessage", "");

      const capturing = this.captureFullCameraFrame(
        cameraLayer,
        runtimeCameraLayer,
        application,
        runtimeLayers,
      );
      // The camera's last picture stays until the photo can take its place.
      video = runtimeCameraLayer.mainSprite.texture?.source?.resource;
      video?.pause?.();
      const base64Frame = await capturing;
      await loadPicture(base64Frame);

      // Resizing makes another scene of the same layers, and a reset other layers.
      sceneState = DataStore.getInstance().getStore(
        this.sceneStateId,
      ) as SceneState;
      if (!sceneState.layers.includes(cameraLayer)) {
        return;
      }

      const imageHash = cacheAsset(this.sceneStateId, base64Frame);
      const videoLayer = VideoLayer.getDefaultState(this.sceneStateId);
      videoLayer.imageHash = imageHash;
      videoLayer.panX = cameraLayer.panX;
      videoLayer.panY = cameraLayer.panY;
      videoLayer.scale = cameraLayer.scale;
      videoLayer.fillCanvas = cameraLayer.fillCanvas;
      // Flip is baked into the captured pixels, so keep the output layer unflipped.
      videoLayer.hFlip = false;
      videoLayer.vFlip = false;

      const cameraLayerIndex = sceneState.layers.findIndex(
        (layer) => layer.id === cameraLayer.id,
      );
      sceneState.layers.splice(cameraLayerIndex, 1, videoLayer);

      DataStore.getInstance().touch(`${this.sceneStateId}.layers`);
      DataStore.getInstance().touch(
        `${this.sceneStateId}.layers.!${videoLayer.id}`,
      );

      const oldActiveThingId =
        DataStore.getInstance().getStore("activeThingId");
      DataStore.getInstance().setStore("activeThingId", videoLayer.id);
      touchThingsById(oldActiveThingId);
      touchThingsById(videoLayer.id);

      DataStore.getInstance().setStore("fomeprint.cameraLayerId", null);
      DataStore.getInstance().setStore("fomeprint.videoLayerId", videoLayer.id);

      DataStore.getInstance().setStore("fomeprint.stage", 2);
    } catch (error) {
      console.error("[snapshot] failed to capture camera frame", error);
      if (
        photographedLayerId !== null &&
        isTakingPhoto(photographedLayerId) &&
        photographedLayerId ===
          DataStore.getInstance().getStore("fomeprint.cameraLayerId")
      ) {
        const message = "Could not take the photo. Please try again.";
        DataStore.getInstance().setStore("fomeprint.photoMessage", message);
        executeCommand(new FireErrorMessageCommand(message));
        // Without a stream it can't play, and then there is nothing to see either.
        video?.play?.().catch(() => undefined);
      }
    } finally {
      if (photographedLayerId !== null && isTakingPhoto(photographedLayerId)) {
        DataStore.getInstance().setStore("fomeprint.photographedLayerId", null);
      }
    }
  }

  private async captureCameraFrameScaledToViewport(
    application: Application,
    runtimeLayers: RuntimeLayer[] | undefined,
    cameraLayerId: number,
  ): Promise<string> {
    const layerVisibilities = new Map<number, boolean>();
    const stage = application.stage as any;
    const previousStageFilters = stage.filters;

    try {
      for (const runtimeLayer of runtimeLayers ?? []) {
        const sprite = runtimeLayer.mainSprite;
        if (!sprite || typeof sprite.visible !== "boolean") {
          continue;
        }

        layerVisibilities.set(runtimeLayer.id, sprite.visible);
        sprite.visible = runtimeLayer.id === cameraLayerId;
      }

      // Exclude scene/global shader pass while preserving camera layer output.
      stage.filters = [];

      return await application.renderer.extract.base64({
        target: application.stage,
        frame: new Rectangle(
          0,
          0,
          application.screen.width,
          application.screen.height,
        ),
      });
    } finally {
      stage.filters = previousStageFilters;

      for (const runtimeLayer of runtimeLayers ?? []) {
        const sprite = runtimeLayer.mainSprite;
        if (!sprite || typeof sprite.visible !== "boolean") {
          continue;
        }

        const previousVisibility = layerVisibilities.get(runtimeLayer.id);
        if (previousVisibility !== undefined) {
          sprite.visible = previousVisibility;
        }
      }
    }
  }

  private async captureFullCameraFrame(
    cameraLayer: CameraLayerState,
    runtimeCameraLayer: RuntimeLayer,
    application: Application,
    runtimeLayers: RuntimeLayer[] | undefined,
  ): Promise<string> {
    const videoElement =
      runtimeCameraLayer.mainSprite?.texture?.source?.resource;

    const width = Math.max(
      1,
      Math.round(
        Number(
          videoElement?.videoWidth ??
            (videoElement as { naturalWidth?: number } | undefined)
              ?.naturalWidth ??
            videoElement?.width ??
            0,
        ),
      ),
    );
    const height = Math.max(
      1,
      Math.round(
        Number(
          videoElement?.videoHeight ??
            (videoElement as { naturalHeight?: number } | undefined)
              ?.naturalHeight ??
            videoElement?.height ??
            0,
        ),
      ),
    );

    if (!videoElement || width <= 1 || height <= 1) {
      return this.captureCameraFrameScaledToViewport(
        application,
        runtimeLayers,
        cameraLayer.id,
      );
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext("2d");
    if (!context) {
      return this.captureCameraFrameScaledToViewport(
        application,
        runtimeLayers,
        cameraLayer.id,
      );
    }

    context.save();

    if (cameraLayer.hFlip) {
      context.translate(width, 0);
      context.scale(-1, 1);
    }

    if (cameraLayer.vFlip) {
      context.translate(0, height);
      context.scale(1, -1);
    }

    context.drawImage(videoElement, 0, 0, width, height);
    context.restore();

    return canvas.toDataURL("image/png");
  }
}
