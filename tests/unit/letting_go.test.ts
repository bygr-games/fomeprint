// A phone lets go of the shared printer as soon as it can, whatever happens.

import { describe, expect, test } from "bun:test";
import {
  describePrinter,
  PrinterError,
  type PrinterOutcome,
} from "../../src/editor/printing/printer_status";
import { BLACK, noise, plain } from "./known_pictures";
import { choosePretendPrinter, settle } from "./print_on_pretend_printer";

const PICTURE = noise(384, 384);
/** 4 commands, 48 x 384 bytes in writes of 128, and the last command. */
const ALL_WRITES = 4 + 144 + 1;

type Setup = Awaited<ReturnType<typeof choosePretendPrinter>>;

/** Starts a print, and gives how it ends. */
function start({ print }: Setup, picture = PICTURE): Promise<PrinterOutcome> {
  return print(picture).then(
    () => "printed",
    (error: unknown) => {
      if (error instanceof PrinterError) return error.outcome;
      throw error;
    },
  );
}

async function printsAgain(setup: Setup): Promise<void> {
  const { pretend } = setup;
  pretend.loseConnection = null;
  pretend.isBusy = false;
  pretend.switchOffAndOn(); // it can be waiting for the rest of a picture
  pretend.writes.length = 0;
  const { stickers } = pretend;
  expect(await start(setup)).toBe("printed");
  expect(pretend.stickers).toBe(stickers + 1);
  expect(pretend.writes.length).toBe(ALL_WRITES);
  expect(pretend.gatt.connected).toBe(false);
}

describe("after a print", () => {
  test("choosing a printer doesn't connect to it", async () => {
    const { pretend, printer } = await choosePretendPrinter({ name: "M220" });
    expect(pretend.tries).toBe(0);
    expect(printer.getWidthDots()).toBe(576);
  });

  test("the phone lets go as soon as the printer says it is done", async () => {
    const setup = await choosePretendPrinter();
    expect(await start(setup)).toBe("printed");
    expect(setup.pretend.gatt.connected).toBe(false);
    expect(setup.pretend.stickers).toBe(1);
    expect(setup.clock.isEmpty).toBe(true);
    await printsAgain(setup); // without choosing again
  });

  for (const saysDoneOn of [0xff01, 0xff03] as const) {
    test(`it waits while the paper moves (${saysDoneOn.toString(16)})`, async () => {
      const setup = await choosePretendPrinter({ saysDoneOn });
      const { pretend, printer, clock } = setup;
      pretend.printMs = Infinity;
      const end = start(setup);
      await clock.pass(1000);
      expect(pretend.writes.length).toBe(ALL_WRITES);
      expect(pretend.gatt.connected).toBe(true); // else the end would be cut off
      expect(printer.getStatus().step).toBe("finishing");

      pretend.say(saysDoneOn, [0x01, 0x01, 0x1a, 0x0f]); // in pieces
      await settle();
      expect(pretend.gatt.connected).toBe(true);
      pretend.say(saysDoneOn, [0x0c]);
      expect(await end).toBe("printed");
      expect(pretend.gatt.connected).toBe(false);
    });
  }

  test("a printer that says nothing is let go after a while", async () => {
    const setup = await choosePretendPrinter({ hasNotifications: false });
    const { pretend, printer, clock } = setup;
    const end = start(setup);
    await clock.pass(6700);
    expect(pretend.gatt.connected).toBe(true);
    await clock.pass(200); // 384 rows, 12.5 ms each, and 2 seconds
    await end;
    expect(pretend.gatt.connected).toBe(false);
    expect(printer.getStatus().outcome).toBe("sent");
  });

  test("news about the print before this one doesn't count", async () => {
    const setup = await choosePretendPrinter();
    const { pretend, clock } = setup;
    pretend.printMs = Infinity;
    const remember = pretend.onWrite;
    pretend.onWrite = (write) => {
      remember(write);
      if (pretend.writes.length === 10) pretend.say(0xff01, [0x1a, 0x0f, 0x0c]);
    };
    const end = start(setup);
    await clock.pass(1000);
    expect(pretend.gatt.connected).toBe(true);
    pretend.say(0xff01, [0x1a, 0x0f, 0x0c]);
    expect(await end).toBe("printed");
  });

  test("a printer that stops by itself", async () => {
    const setup = await choosePretendPrinter();
    setup.pretend.isOutOfPaper = true;
    const end = start(setup);
    await setup.clock.pass(10_000); // it could still print
    expect(await end).toBe("stoppedByPrinter");
    expect(setup.pretend.gatt.connected).toBe(false);
  });

  test("a phone that can't listen prints without it", async () => {
    const setup = await choosePretendPrinter({ failsToNotify: true });
    const { pretend, clock, printer } = setup;
    const end = start(setup);
    await clock.pass(20_000);
    await end;
    expect(printer.getStatus().outcome).toBe("sent");
    expect(pretend.writes.length).toBe(ALL_WRITES);
  });
});

describe("a lost connection", () => {
  for (const when of ["between", "during"] as const) {
    test(`${when} writes: it stops, doesn't print again by itself, and can print again`, async () => {
      const setup = await choosePretendPrinter({
        loseConnection: { afterWrites: 10, when },
      });
      const { pretend, clock } = setup;
      expect(await start(setup)).toBe("cutOff");
      await clock.pass(100_000);
      expect(pretend.writes.length).toBe(10);
      expect(pretend.tries).toBe(1);
      await printsAgain(setup);
    });
  }

  test("while the paper moves", async () => {
    const setup = await choosePretendPrinter();
    const { pretend, clock } = setup;
    pretend.printMs = Infinity;
    const end = start(setup);
    await clock.pass(1000);
    pretend.dropConnection();
    expect(await end).toBe("connectionLost");
    pretend.printMs = 0;
    await printsAgain(setup);
  });

  test("before anything is sent: it connects again by itself", async () => {
    const setup = await choosePretendPrinter({
      loseConnection: { afterWrites: 0, when: "during" },
    });
    const { pretend, clock } = setup;
    const end = start(setup);
    await settle();
    expect(pretend.gatt.connected).toBe(false);
    pretend.loseConnection = null;
    await clock.pass(1000);
    expect(await end).toBe("printed");
    expect(pretend.tries).toBe(2);
    expect(pretend.writes.length).toBe(ALL_WRITES);
  });
});

describe("a busy printer", () => {
  for (const isBusy of [true, "silent"] as const) {
    const name = isBusy === "silent" ? "never answers" : "refuses";

    test(`that ${name}: the phone tries until it is free`, async () => {
      const setup = await choosePretendPrinter();
      const { pretend, printer, clock } = setup;
      pretend.isBusy = isBusy;
      const end = start(setup);
      await clock.pass(20_000);
      expect(pretend.tries).toBeGreaterThan(1);
      expect(printer.getStatus().step).toBe("retrying");
      pretend.becomeFree();
      await clock.pass(10_000);
      expect(await end).toBe("printed");
      expect(pretend.stickers).toBe(1);
    });

    test(`that ${name}: the phone gives up in the end`, async () => {
      const setup = await choosePretendPrinter();
      const { pretend, printer, clock } = setup;
      pretend.isBusy = isBusy;
      const end = start(setup);
      await clock.pass(70_000);
      expect(await end).toBe("noAnswer");
      expect(printer.hasPrinter()).toBe(false); // the list shows who answers
      pretend.becomeFree();
      await settle();
      expect(pretend.gatt.connected).toBe(false);
    });

    test(`that ${name}: the guest can stop`, async () => {
      const setup = await choosePretendPrinter();
      const { pretend, printer, clock } = setup;
      pretend.isBusy = isBusy;
      const end = start(setup);
      await clock.pass(10_000);
      printer.stopTrying("stoppedByGuest");
      expect(await end).toBe("stoppedByGuest");
      const { tries } = pretend;
      await clock.pass(100_000);
      expect(pretend.tries).toBe(tries);
      await printsAgain(setup);
    });
  }

  test("a try that was given up doesn't hold the printer later", async () => {
    const setup = await choosePretendPrinter({ cannotCancelConnecting: true });
    const { pretend, printer } = setup;
    pretend.isBusy = "silent";
    const end = start(setup);
    await settle();
    printer.stopTrying("stoppedByGuest");
    await end;
    let wasConnected = false;
    pretend.addEventListener("gattserverdisconnected", () => (wasConnected = true));
    pretend.becomeFree();
    await settle();
    expect(wasConnected).toBe(true);
    expect(pretend.gatt.connected).toBe(false);
    await printsAgain(setup);
  });
});

describe("leaving", () => {
  test("a print that has started goes on", async () => {
    const setup = await choosePretendPrinter();
    const { pretend, printer } = setup;
    const remember = pretend.onWrite;
    pretend.onWrite = (write) => {
      remember(write);
      if (pretend.writes.length === 10) printer.stopTrying("stoppedWhenHidden");
    };
    expect(await start(setup)).toBe("printed");
    expect(pretend.stickers).toBe(1);
  });

  test("a page that closes lets go at once", async () => {
    const setup = await choosePretendPrinter();
    const { pretend, printer } = setup;
    const remember = pretend.onWrite;
    pretend.onWrite = (write) => {
      remember(write);
      if (pretend.writes.length !== 10) return;
      printer.abandon();
      expect(pretend.gatt.connected).toBe(false);
    };
    expect(await start(setup)).toBe("cutOff");
    expect(pretend.writes.length).toBe(10);
  });
});

test("one print at a time", async () => {
  const setup = await choosePretendPrinter();
  const first = start(setup);
  expect(setup.print(plain(8, 8, BLACK))).rejects.toThrow("already printing");
  expect(await setup.choose()).toBe(false);
  expect(await first).toBe("printed");
  expect(setup.pretend.writes.length).toBe(ALL_WRITES);
});

test("a device that isn't a printer", async () => {
  const setup = await choosePretendPrinter({ service: 0x180f });
  expect(await start(setup)).toBe("notAPrinter");
  expect(setup.pretend.tries).toBe(1);
  expect(setup.pretend.gatt.connected).toBe(false);
  expect(setup.printer.hasPrinter()).toBe(false);
});

describe("choosing", () => {
  const refuses = (message: string, name = "NotFoundError") => ({
    asked: [] as any[],
    async requestDevice(options: unknown) {
      this.asked.push(options);
      throw new DOMException(message, name);
    },
  });

  test("closing the list doesn't open another, and keeps the last printer", async () => {
    const { choose, printer } = await choosePretendPrinter();
    const closed = refuses("User cancelled the requestDevice() chooser.");
    expect(await choose(closed)).toBe(false);
    expect(closed.asked).toHaveLength(1);
    expect(closed.asked[0].acceptAllDevices).toBeUndefined();
    expect(printer.getStatus().outcome).toBe("listClosed");
    expect(printer.hasPrinter()).toBe(true);

    await choose(closed, true); // only when the guest asks for it
    expect(closed.asked[1].acceptAllDevices).toBe(true);
    expect(closed.asked[1].filters).toBeUndefined();
  });

  for (const [message, outcome] of [
    ["Bluetooth adapter not available.", "bluetoothOff"],
    ["User denied the browser permission to scan for Bluetooth devices.", "notAllowed"],
  ] as const) {
    test(message, async () => {
      const { choose, printer } = await choosePretendPrinter();
      await choose(refuses(message));
      expect(printer.getStatus().outcome).toBe(outcome);
    });
  }
});

test("no message has the words of a program", () => {
  const { text } = describePrinter({ step: "idle", progress: 0, outcome: "connectionLost" });
  expect(text).toBe("Lost the printer. Check your sticker, then print again.");
  expect(describePrinter({ step: "idle", progress: 0 }).text).toBe("Ready to print.");
});
