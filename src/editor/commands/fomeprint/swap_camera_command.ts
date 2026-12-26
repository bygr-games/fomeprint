import { DataStore, type CameraLayerState } from "fra.ktu.red-component";
import type { ICommand } from "../icommand";
import {
  getRunningCameraId,
  refreshAvailableCameras,
  type CameraDeviceOption,
} from "../../managers/camera_manager";
import { getThingById } from "../../helpers/active_helper";
import { executeCommand } from "../../../ktu/helpers/commands_manager";
import { SetLayerFieldCommand } from "../layers/set_layer_field_command";
import { isTakingPhoto } from "../layers/snapshot_camera_to_video_layer_command";
import { FireErrorMessageCommand } from "./fire_error_message_command";

export class SwapCameraCommand implements ICommand {
  historyLabel = "Swap Camera";

  execute(): void {
    void this.swap();
  }

  revert(): void {}

  undoable?: boolean = false;

  private async swap(): Promise<void> {
    try {
      // Browsers give the list only once the camera is allowed.
      await refreshAvailableCameras();

      // From here on nothing waits, so that each of several quick presses goes on
      // from the camera that the one before it chose.
      const layerId: number | null = DataStore.getInstance().getStore(
        "fomeprint.cameraLayerId",
      );
      if (layerId === null || isTakingPhoto(layerId)) {
        return; // The photo was taken meanwhile.
      }
      const cameras: CameraDeviceOption[] = DataStore.getInstance().getStore(
        "fomeprint.availableCameras",
      );
      const indexOf = (cameraId?: string) =>
        cameras.findIndex(({ id }) => id === cameraId);

      // The chosen one goes first: it may still be starting. If it can't be used,
      // another runs, and going on from that could choose the same one for ever.
      const { cameraId } = getThingById(layerId) as CameraLayerState;
      const chosen = indexOf(cameraId);
      const current =
        chosen >= 0 ? chosen : indexOf(getRunningCameraId(layerId));

      const next = cameras[(current + 1) % cameras.length];
      executeCommand(new SetLayerFieldCommand(layerId, "cameraId", next.id));
    } catch (error) {
      console.error("Error swapping camera:", error);
      executeCommand(new FireErrorMessageCommand("Could not swap camera."));
    }
  }
}
