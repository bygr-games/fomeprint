import jsx from "../jsx";
import {
  KTUComponent,
  type AdjustmentShaderState,
} from "fra.ktu.red-component";
import { executeCommand } from "../../../ktu/helpers/commands_manager";
import { SetShaderFieldCommand } from "../../commands/shaders/set_shader_field_command";
import { ADJUSTMENT_STEPS } from "../../helpers/setting_limits";

class AdjustmentBrightnessControl extends KTUComponent {
  constructor(props: { binding?: string }) {
    super(props);
  }

  render(): Element {
    const currentIndex = this.getBrightnessIndex();
    return (
      <div class="stage-control-row">
        <span class="stage-control-label">Brightness</span>
        <button type="button" onclick={() => this.adjustBrightness(-1)}>
          -
        </button>
        <span class="stage-control-value">{currentIndex + 1}</span>
        <button type="button" onclick={() => this.adjustBrightness(1)}>
          +
        </button>
      </div>
    );
  }

  private adjustBrightness(delta: number) {
    const target = this.bindingData[
      this.bindingKeys[0]
    ]! as AdjustmentShaderState;
    if (!target) {
      return;
    }

    const currentIndex = this.getBrightnessIndex();
    const nextIndex = Math.max(
      0,
      Math.min(ADJUSTMENT_STEPS.length - 1, currentIndex + delta),
    );
    const nextValue = ADJUSTMENT_STEPS[nextIndex];

    executeCommand(
      new SetShaderFieldCommand(
        target.id,
        "brightness",
        nextValue,
        `editorScene.shaders`,
      ),
    );
  }

  private getBrightnessIndex(): number {
    const target = this.bindingData[
      this.bindingKeys[0]
    ]! as AdjustmentShaderState;
    if (!target) {
      return ADJUSTMENT_STEPS.indexOf(1);
    }

    const current = Number(target.brightness);
    if (!Number.isFinite(current)) {
      return ADJUSTMENT_STEPS.indexOf(1);
    }

    let closestIndex = 0;
    let closestDistance = Math.abs(ADJUSTMENT_STEPS[0] - current);
    for (let i = 1; i < ADJUSTMENT_STEPS.length; i++) {
      const distance = Math.abs(ADJUSTMENT_STEPS[i] - current);
      if (distance < closestDistance) {
        closestDistance = distance;
        closestIndex = i;
      }
    }

    return closestIndex;
  }
}

export function AdjustmentBrightnessControlComponent(props: {
  binding?: string;
}): Element {
  return new AdjustmentBrightnessControl(props);
}

customElements.define(
  "adjustment-brightness-control",
  AdjustmentBrightnessControl,
);
