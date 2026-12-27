import { DataStore } from "fra.ktu.red-component";

/** Where each screen has its message. */
const MESSAGE_OF_STAGE: Record<number, string> = {
  1: "fomeprint.photoMessage",
  2: "fomeprint.stickerMessage",
  3: "fomeprint.printMessage",
};

/** Shows a message on the screen where the guest is now; empty for none. */
export function tellGuest(message: string): void {
  const store = DataStore.getInstance();
  store.setStore(MESSAGE_OF_STAGE[store.getStore("fomeprint.stage")], message);
  store.setStore("fomeprint.stickerFileMessage", "");
}
