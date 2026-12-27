import type { ICommand } from "../icommand";
import { DataStore } from "fra.ktu.red-component";

/** The oldest messages go first: a phone at a party prints many times. */
const MOST_MESSAGES = 20;

export class FireErrorMessageCommand implements ICommand {
  historyLabel = "FireErrorMessageCommand";

  message: string;

  constructor(message: string) {
    this.message = message;
  }

  execute(): void {
    //console.error(this.message);
    const errorMessages: string[] =
      DataStore.getInstance().getStore("fomeprint.errorMessages") || [];
    errorMessages.push(this.message);
    DataStore.getInstance().setStore(
      "fomeprint.errorMessages",
      errorMessages.slice(-MOST_MESSAGES),
    );
  }

  revert(): void {
    // No revert action for error messages
  }

  undoable?: boolean | undefined = false;
}
