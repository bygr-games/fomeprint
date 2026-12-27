import jsx from "./jsx";
import {
  DataStore,
  KTUComponent,
  type ShaderLayerState,
} from "fra.ktu.red-component";
import { AdjustmentBrightnessControlComponent } from "./controls/adjustment_brightness_control";
import { AdjustmentContrastControlComponent } from "./controls/adjustment_contrast_control";
import { BayerPixelSizeControlComponent } from "./controls/bayer_pixel_size_control";
import { PosterizeThresholdControlComponent } from "./controls/posterize_threshold_control";
import { choosePaper, isPaperSelected } from "../helpers/paper_choice";
import { PAPER_SIZES } from "../helpers/paper_helper";
import { executeCommand } from "../../ktu/helpers/commands_manager";
import { SetDitherThresholdModeCommand } from "../commands/shaders/set_dither_threshold_mode_command";

class ExtraSettings extends KTUComponent {
  constructor(props: { binding?: string }) {
    super(props);
  }

  render(): Element {
    console.log("ExtraSettings render, binding:", this.bindingData);
    return (
      <div class="extra-settings">
        <div class="extra-settings-content">
          <h3 class="extra-settings-title">Extra Settings</h3>
          <nav class="extra-settings-menu" aria-label="Extra settings menu">
            <div class="stage-control-row">
              <label
                for="paper-size-select"
                class="stage-control-label stage3-paper-size-label"
              >
                Paper Size
              </label>
              <select
                id="paper-size-select"
                class="stage3-paper-size-select"
                onchange={(event: Event) => {
                  const target = event.target as HTMLSelectElement | null;
                  if (!target) {
                    return;
                  }
                  choosePaper(target.value);
                }}
              >
                {PAPER_SIZES.map((paperSize) => (
                  <option
                    value={paperSize.value}
                    selected={isPaperSelected(paperSize.value)}
                  >
                    {paperSize.label}
                  </option>
                ))}
              </select>
            </div>
            <div class="stage-control-row">
              <label for="dither-threshold-toggle" class="stage-control-label">
                Dither/Threshold
              </label>
              <label
                for="dither-threshold-toggle"
                class="extra-settings-switch"
                aria-label="Toggle between dither and threshold modes"
              >
                <input
                  id="dither-threshold-toggle"
                  class="extra-settings-toggle-input"
                  type="checkbox"
                  checked={this.isThresholdMode()}
                  onchange={() => this.toggleDitherThresholdMode()}
                />
                <span class="extra-settings-toggle-track" aria-hidden="true">
                  <span class="extra-settings-toggle-knob"></span>
                </span>
              </label>
            </div>
            <AdjustmentBrightnessControlComponent
              binding={this.bindingOf("adjustment")}
            />
            <AdjustmentContrastControlComponent
              binding={this.bindingOf("adjustment")}
            />
            {!this.isThresholdMode() && (
              <BayerPixelSizeControlComponent
                binding={this.bindingOf("bayer_dithering")}
              />
            )}
            {this.isThresholdMode() && (
              <PosterizeThresholdControlComponent
                binding={this.bindingOf("posterize")}
              />
            )}
          </nav>
          <h3 class="extra-settings-title extra-settings-output-log-title">
            Output Log
          </h3>
          <div class="extra-settings-error-messages">
            {DataStore.getInstance()
              .getStore("fomeprint.errorMessages")
              ?.map((message: string) => (
                <div class="error-message">{message}</div>
              ))}
          </div>
        </div>
      </div>
    );
  }
  private toggleDitherThresholdMode() {
    executeCommand(
      new SetDitherThresholdModeCommand(
        this.isThresholdMode() ? "dither" : "threshold",
        "editorScene",
      ),
    );
    this.reRender();
  }

  private isThresholdMode(): boolean {
    return this.findShader("posterize")?.visible === true;
  }

  /** Looks in the scene that is open now, because another can take its place. */
  private findShader(type: string): ShaderLayerState | undefined {
    const shaders: ShaderLayerState[] | undefined =
      DataStore.getInstance().getStore("editorScene.shaders");
    return shaders?.find((shader) => shader.type === type);
  }

  private bindingOf(type: string): string {
    return `editorScene.shaders.!${this.findShader(type)?.id}`;
  }
}

export function ExtraSettingsComponent(props: { binding?: string }): Element {
  return new ExtraSettings(props);
}

customElements.define("extra-settings", ExtraSettings);
