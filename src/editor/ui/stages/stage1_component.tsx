import jsx from "../jsx";
import {
  DataStore,
  KTUComponent,
  type CameraLayerState,
} from "fra.ktu.red-component";
import { executeCommand } from "../../../ktu/helpers/commands_manager";
import {
  isTakingPhoto,
  SnapshotCameraToVideoLayerCommand,
} from "../../commands/layers/snapshot_camera_to_video_layer_command";
import { SetLayerFieldCommand } from "../../commands/layers/set_layer_field_command";
import { getThingById } from "../../helpers/active_helper";
import {
  IconSwap,
  IconMirror,
  IconCamera,
} from "../../helpers/icons";
import { SwapCameraCommand } from "../../commands/fomeprint/swap_camera_command";
import {
  isCameraShowing,
  type CameraState,
} from "../../managers/camera_manager";

const CAMERA_PROBLEMS: Partial<Record<CameraState, string>> = {
  refused: "fomeprint needs the camera. Please allow it in your browser.",
  missing: "No camera found.",
};

class Stage1 extends KTUComponent {
  constructor(props: { binding?: string }) {
    const baseBinding = props.binding ?? "fomeprint.stage";
    super({
      binding: `${baseBinding},activeThingId,editorScene.layers,fomeprint.photographedLayerId,fomeprint.photoMessage,fomeprint.cameraState`,
    });
  }

  defaultBinding(): Record<string, any> {
    return {
      "fomeprint.stage": 1,
    };
  }

  private currentStage(): number {
    const stage = Number(this.bindingData["fomeprint.stage"]);
    if (stage === 1 || stage === 2 || stage === 3) {
      return stage;
    }
    return 1;
  }

  render(): Element {
    if (this.currentStage() !== 1) {
      return <div></div>;
    }

    const cameraLayerId = DataStore.getInstance().getStore(
      "fomeprint.cameraLayerId",
    );
    const isBusy = isTakingPhoto(cameraLayerId);
    const cameraState: CameraState | undefined =
      this.bindingData["fomeprint.cameraState"];
    const messages = [
      this.bindingData["fomeprint.photoMessage"],
      cameraState && CAMERA_PROBLEMS[cameraState],
    ].filter(Boolean);

    return (
      <div class="panel-container left-ui stage-panel">
        <div class="stage-actions stage1-actions">
          <button
            type="button"
            class="ui-square-action-button"
            aria-label="Swap camera"
            onclick={() => this.swapCamera()}
            disabled={isBusy}
          >
            {IconSwap()}
          </button>
          <button
            type="button"
            class="ui-square-action-button"
            aria-label="Mirror picture"
            onclick={() => this.toggleFlip()}
            disabled={isBusy}
          >
            {IconMirror()}
          </button>
          <button
            type="button"
            class="ui-square-action-button"
            aria-label="Take photo"
            onclick={() => this.snapshotCameraLayer()}
            disabled={isBusy || !isCameraShowing(cameraLayerId)}
          >
            {IconCamera()}
          </button>
        </div>
        {messages.length > 0 && (
          <div class="stage3-messages">
            {messages.map((message) => (
              <div class="stage3-status">
                <span
                  class="stage3-status-dot stage3-status-warn"
                  aria-hidden="true"
                ></span>
                <span class="stage3-status-text" role="status">
                  {message}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  private swapCamera() {
    executeCommand(new SwapCameraCommand());
  }

  private toggleFlip() {
    const layer = getThingById(
      DataStore.getInstance().getStore("fomeprint.cameraLayerId"),
    )! as CameraLayerState;
    executeCommand(new SetLayerFieldCommand(layer.id, "hFlip", !layer.hFlip));
  }

  private snapshotCameraLayer() {
    executeCommand(new SnapshotCameraToVideoLayerCommand("editorScene"));
  }
}

export function Stage1Component(props: { binding?: string }): Element {
  return new Stage1(props);
}

customElements.define("stage-1-component", Stage1);
