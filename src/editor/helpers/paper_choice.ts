import { DataStore } from "fra.ktu.red-component";
import { executeCommand } from "../../ktu/helpers/commands_manager";
import { UpdateEditorSceneSizeForAspectRatioCommand } from "../commands/fomeprint/update_editor_scene_size_for_aspect_ratio_command";
import { PAPER_SIZES } from "./paper_helper";

/** What the paper menu shows before anyone has chosen. */
export function startWithDefaultPaper(): void {
  DataStore.getInstance().setStore("fomeprint.selectedPaper", "50x50");
  DataStore.getInstance().setStore("fomeprint.paperAspectRatio", 1);
}

export function choosePaper(value: string): void {
  const selected = PAPER_SIZES.find((paperSize) => paperSize.value === value);
  if (!selected) {
    return;
  }

  DataStore.getInstance().setStore("fomeprint.paperSize", selected.value);

  executeCommand(
    new UpdateEditorSceneSizeForAspectRatioCommand(selected.aspectRatio),
  );
}

/** Whether the paper menu shows this paper as the chosen one. */
export function isPaperSelected(value: string): boolean {
  return value === DataStore.getInstance().getStore("fomeprint.selectedPaper");
}
