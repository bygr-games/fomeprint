import jsx from "../jsx";
import {
  DataStore,
  EventDispatcher,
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
      binding: `${baseBinding},activeThingId,editorScene.layers,fomeprint.photographedLayerId,fomeprint.photoMessage`,
    });
  }

  defaultBinding(): Record<string, any> {
    return {
      "fomeprint.stage": 1,
    };
  }

  connectedCallback() {
    super.connectedCallback();
    EventDispatcher.getInstance().addEventListener(
      "fomeprint.cameraState",
      "update",
      this.showCameraState,
    );
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    EventDispatcher.getInstance().removeEventListener(
      "fomeprint.cameraState",
      "update",
      this.showCameraState,
    );
  }

  /**
   * Changes only what depends on the camera. Drawing everything again would replace
   * the buttons, and a button that is being pressed at that moment would do nothing.
   */
  private readonly showCameraState = (): void => {
    const button = this.querySelector<HTMLButtonElement>(
      'button[aria-label="Take photo"]',
    );
    if (!button) {
      return; // Another screen.
    }
    button.disabled = !this.canTakePhoto();
    this.querySelector(".stage3-messages")?.remove();
    const messages = this.renderMessages();
    if (messages) {
      this.querySelector(".stage-panel")!.append(messages);
    }
  };

  private isBusy(): boolean {
    return isTakingPhoto(
      DataStore.getInstance().getStore("fomeprint.cameraLayerId"),
    );
  }

  private canTakePhoto(): boolean {
    return (
      !this.isBusy() &&
      isCameraShowing(
        DataStore.getInstance().getStore("fomeprint.cameraLayerId"),
      )
    );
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

    const isBusy = this.isBusy();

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
            disabled={!this.canTakePhoto()}
          >
            {IconCamera()}
          </button>
        </div>
        {this.renderMessages()}
      </div>
    );
  }

  private renderMessages(): Element | null {
    const store = DataStore.getInstance();
    const cameraState: CameraState | undefined = store.getStore(
      "fomeprint.cameraState",
    );
    const messages = [
      store.getStore("fomeprint.photoMessage"),
      cameraState && CAMERA_PROBLEMS[cameraState],
    ].filter(Boolean);
    if (messages.length === 0) {
      return null;
    }
    return (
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
