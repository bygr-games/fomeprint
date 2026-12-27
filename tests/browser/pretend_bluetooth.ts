// Runs in the page, before the app: a pretend M110 instead of Bluetooth.

import { PretendPrinter } from "../pretend_printer";

const printer = new PretendPrinter();

const bluetooth = {
  printer,
  /** What the app asked for, each time the list of printers opened. */
  lists: [] as unknown[],
  /** The guest closes the list without choosing. */
  isListClosed: false,
  /** What Chrome says then. It uses the same kind of error if there can't be a list. */
  whyClosed: "User cancelled the requestDevice() chooser.",
};

declare global {
  interface Window {
    pretendBluetooth: typeof bluetooth;
  }
}
window.pretendBluetooth = bluetooth;

Object.defineProperty(navigator, "bluetooth", {
  value: {
    requestDevice: async (options: unknown) => {
      bluetooth.lists.push(options);
      if (bluetooth.isListClosed) {
        throw new DOMException(
          bluetooth.whyClosed,
          "NotFoundError",
        );
      }
      return printer.bluetooth.requestDevice(options);
    },
  },
});
