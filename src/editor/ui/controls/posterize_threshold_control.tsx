import jsx from "../jsx";
import {
  DataStore,
  KTUComponent,
  type PosterizeShaderState,
} from "fra.ktu.red-component";
import { executeCommand } from "../../../ktu/helpers/commands_manager";
import { SetShaderFieldCommand } from "../../commands/shaders/set_shader_field_command";
import { THRESHOLD_STEPS } from "../../helpers/setting_limits";
import { getThingById } from "../../helpers/active_helper";

class PosterizeThresholdControl extends KTUComponent {
  constructor(props: { binding?: string }) {
    super(props);
  }

  render(): Element {
    const currentIndex = this.getThresholdIndex();
    return (
      <div class="stage-control-row">
        <span class="stage-control-label">Threshold Level</span>
        <button type="button" onclick={() => this.adjustThreshold(-1)}>
          -
        </button>
        <span class="stage-control-value">{currentIndex + 1}</span>
        <button type="button" onclick={() => this.adjustThreshold(1)}>
          +
        </button>
      </div>
    );
  }

  private adjustThreshold(delta: number) {
    const shader = this.getTargetShader();
    if (!shader) {
      return;
    }

    const currentIndex = this.getThresholdIndex();
    const nextIndex = Math.max(
      0,
      Math.min(THRESHOLD_STEPS.length - 1, currentIndex + delta),
    );

    executeCommand(
      new SetShaderFieldCommand(
        shader.id,
        "threshold",
        THRESHOLD_STEPS[nextIndex],
        "editorScene.shaders",
      ),
    );
  }

  private getThresholdIndex(): number {
    const shader = this.getTargetShader();
    if (!shader) {
      return THRESHOLD_STEPS.indexOf(0.5);
    }

    const current = Number(shader.threshold);
    if (!Number.isFinite(current)) {
      return THRESHOLD_STEPS.indexOf(0.5);
    }

    let closestIndex = 0;
    let closestDistance = Math.abs(THRESHOLD_STEPS[0] - current);

    for (let i = 1; i < THRESHOLD_STEPS.length; i++) {
      const distance = Math.abs(THRESHOLD_STEPS[i] - current);
      if (distance < closestDistance) {
        closestDistance = distance;
        closestIndex = i;
      }
    }

    return closestIndex;
  }

  private getTargetShader(): PosterizeShaderState | null {
    const shaderId = DataStore.getInstance().getStore(
      "fomeprint.posterizeShaderId",
    );
    const target = getThingById(shaderId);
    if (!target) {
      return null;
    }

    return target as PosterizeShaderState;
  }
}

export function PosterizeThresholdControlComponent(props: {
  binding?: string;
}): Element {
  return new PosterizeThresholdControl(props);
}

customElements.define("posterize-threshold-control", PosterizeThresholdControl);
