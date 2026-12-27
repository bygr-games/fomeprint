// The printer is told how many rows to expect. With fewer it waits for the rest, for
// this phone and the next, so whatever happens the whole picture has to arrive.

import { describe, expect, test } from "bun:test";
import { PrinterError } from "../../src/editor/printing/printer_status";
import type { PretendPrinterOptions } from "../pretend_printer";
import { noise } from "./known_pictures";
import { choosePretendPrinter } from "./print_on_pretend_printer";

const PICTURE = noise(384, 384);
const PIECES = 144;
/** Before the picture: speed, density, paper and the header. */
const COMMANDS = 4;

const PRINTED = [0x1a, 0x0f, 0x0c];
const STOPPED = [0x1a, 0x0b, 0xb8];

/** Slower through the air than the app writes, as a phone far away. */
const AIR = { airMs: 30 };
const ONLY_WITHOUT_RESPONSE = {
  properties: { write: false, writeWithoutResponse: true },
};

const choose = async (options: PretendPrinterOptions = {}) => {
  const setup = await choosePretendPrinter(
    { ...AIR, ...options },
    { isTimed: true },
  );
  setup.pretend.printMs = 2700; // as an M110
  return setup;
};
type Setup = Awaited<ReturnType<typeof choose>>;

/** Prints once, and gives how it ended and how long it took. */
async function printOnce({ print, clock, printer }: Setup) {
  let isOver = false;
  const start = clock.now;
  const end = print(PICTURE)
    .catch((error: unknown) => {
      if (!(error instanceof PrinterError)) throw error;
    })
    .finally(() => (isOver = true));
  while (!isOver && clock.now - start < 120_000) {
    await clock.pass(100);
  }
  expect(isOver, "the print is over").toBe(true);
  await end;
  return {
    outcome: printer.getStatus().outcome,
    seconds: (clock.now - start) / 1000,
  };
}

/** Three stickers in a row, all whole. */
async function printsThree(setup: Setup, outcome = "printed"): Promise<void> {
  const { pretend } = setup;
  for (let sticker = 1; sticker <= 3; sticker++) {
    const end = await printOnce(setup);
    expect(pretend.gatt.connected).toBe(false);
    expect(pretend.overflows).toBe(0);
    expect(pretend.missing).toBe(0);
    expect(pretend.stickers).toBe(sticker);
    expect(end.outcome as string).toBe(outcome);
  }
}

/** Does something each time that this many writes of a print have arrived. */
function whenArrived({ pretend }: Setup, writes: number, run: () => void) {
  const remember = pretend.onWrite;
  pretend.onWrite = (write) => {
    remember(write);
    const perPrint = COMMANDS + PIECES + 1;
    if ((pretend.writes.length - 1) % perPrint === writes - 1) run();
  };
}

describe("a printer that says that it stopped", () => {
  for (const [when, writes] of [
    ["before the picture", 2],
    ["in the middle", 70],
    ["right after the last command", COMMANDS + PIECES + 1],
  ] as const) {
    for (const [how, options] of [
      ["with response", {}],
      ["without response", ONLY_WITHOUT_RESPONSE],
    ] as const) {
      test(`${when}, ${how}: it still gets everything`, async () => {
        const setup = await choose(options);
        whenArrived(setup, writes, () => setup.pretend.say(0xff01, STOPPED));
        await printsThree(setup);
      });
    }
  }

  test("before the picture: that is about another print", async () => {
    const setup = await choose();
    setup.pretend.printMs = Infinity;
    whenArrived(setup, 2, () => setup.pretend.say(0xff01, STOPPED));
    expect((await printOnce(setup)).outcome).toBe("sent");
  });

  test("and never that it is done: the guest hears it after a while", async () => {
    const setup = await choose();
    setup.pretend.printMs = Infinity;
    whenArrived(setup, 70, () => setup.pretend.say(0xff01, STOPPED));
    expect((await printOnce(setup)).outcome).toBe("stoppedByPrinter");
    expect(setup.pretend.missing).toBe(0);
  });
});

describe("a printer that takes the picture slowly", () => {
  const SLOW = { airMs: 5, takeMs: 60, roomForPieces: 16 };

  test("isn't sent more than it has confirmed", async () => {
    await printsThree(await choose({ ...SLOW, confirmsEvery: 1 }));
  });

  test("the same without response", async () => {
    await printsThree(
      await choose({ ...SLOW, ...ONLY_WITHOUT_RESPONSE, confirmsEvery: 1 }),
    );
  });

  test("without confirmations and without response, it gets more time", async () => {
    await printsThree(
      await choose({ ...SLOW, ...ONLY_WITHOUT_RESPONSE, takeMs: 38 }),
    );
  });
});

describe("a missing sign of the printer", () => {
  test("it never confirms a piece", async () => {
    await printsThree(await choose());
  });

  test("it can't be listened to", async () => {
    await printsThree(await choose({ failsToNotify: true }), "sent");
  });

  test("it confirms only now and then: no wait for each piece", async () => {
    const setup = await choose({ confirmsEvery: 8 });
    const { outcome, seconds } = await printOnce(setup);
    expect(outcome).toBe("printed");
    expect(seconds).toBeLessThan(20);
    await printsThree(await choose({ confirmsEvery: 8 }));
  });
});

describe("a write that goes wrong", () => {
  test("a phone that refuses some writes sends them again", async () => {
    const setup = await choose();
    whenArrived(setup, 50, () => (setup.pretend.refusals = 5));
    await printsThree(setup);
    expect(setup.pretend.writes.length).toBe(3 * (COMMANDS + PIECES + 1));
  });

  test("a write that takes 8 seconds doesn't end the print", async () => {
    const setup = await choose();
    const { pretend } = setup;
    whenArrived(setup, 50, () => (pretend.airMs = 8000));
    whenArrived(setup, 51, () => (pretend.airMs = AIR.airMs));
    await printsThree(setup);
  });

  test("a printer that can't answer writes gets them without response", async () => {
    const setup = await choose({ refusesWithResponse: true });
    await printsThree(setup);
    expect(setup.pretend.writes.some((write) => write.withResponse)).toBe(false);
  });

  test("a printer that can answer writes does", async () => {
    const setup = await choose();
    await printOnce(setup);
    expect(setup.pretend.writes.every((write) => write.withResponse)).toBe(true);
  });
});

test("a picture that was cut off: the guest hears what helps", async () => {
  const setup = await choose({
    loseConnection: { afterWrites: 100, when: "between" },
  });
  const { pretend } = setup;
  expect((await printOnce(setup)).outcome).toBe("cutOff");
  expect(pretend.missing).toBeGreaterThan(0);

  pretend.loseConnection = null;
  pretend.switchOffAndOn();
  expect((await printOnce(setup)).outcome).toBe("printed");
  expect(pretend.stickers).toBe(1);
});

describe("the log of a print", () => {
  test("is short, and has what the printer said", async () => {
    const setup = await choose({ confirmsEvery: 1, takeMs: 1 });
    whenArrived(setup, 70, () => setup.pretend.say(0xff01, STOPPED));
    await printOnce(setup);
    const log = setup.printer.getLog().split("\n");
    expect(log[0]).toBe("Print 1: 384 rows");
    expect(log).toContain("0.1 s connected, listening to ff01 and ff03");
    expect(log).toContain("0.1 s sending with response");
    expect(log).toContain("Pieces: 144 of 144 sent, 144 confirmed");
    expect(log.join("\n")).toMatch(/s end: printed\n/);
    expect(log.join("\n")).toMatch(/ff03: 01 01 \(144 times, [\d.]+ to [\d.]+ s\)/);
    expect(log.join("\n")).toMatch(/ff01: 1a 0b b8 at [\d.]+ s/);
    expect(log.join("\n")).toMatch(/ff01: 1a 0f 0c at [\d.]+ s/);
    expect(log.length).toBeLessThanOrEqual(12);
  });

  test("has no serial number, and stays short whatever the printer says", async () => {
    const setup = await choose();
    let message = 0;
    const remember = setup.pretend.onWrite;
    setup.pretend.onWrite = (write) => {
      remember(write);
      setup.pretend.say(0xff03, [0x1a, 0x08, 0x51, 0x31, 0x39, 0x39]);
      setup.pretend.say(0xff03, [0x1a, 0x40, message++, ...Array(50).fill(7)]);
    };
    await printOnce(setup);
    const log = setup.printer.getLog();
    expect(log).toContain("ff03: 1a 08 ...");
    expect(log).not.toContain("1a 08 51");
    expect(log).toContain("others");
    expect(log.split("\n").length).toBeLessThan(25);
    expect(log.length).toBeLessThan(1200);
  });

  test("says how far a print came", async () => {
    const setup = await choose({
      loseConnection: { afterWrites: COMMANDS + 100, when: "between" },
    });
    await printOnce(setup);
    const log = setup.printer.getLog();
    expect(log).toMatch(/end: cutOff/);
    expect(log).toMatch(/Pieces: 10[01] of 144 sent/);
  });

  test("a printer that stays busy takes one line", async () => {
    const setup = await choose();
    setup.pretend.isBusy = true;
    await printOnce(setup);
    expect(setup.printer.getLog()).toMatch(/0 s connecting \(\d+ times\)\n.*noAnswer/);
  });
});

test("news of the printer in one message or in pieces", async () => {
  const setup = await choose({ confirmsEvery: 1, takeMs: 1 });
  setup.pretend.printMs = Infinity;
  whenArrived(setup, COMMANDS + PIECES + 1, () => {
    setup.pretend.say(0xff01, [0x01, 0x01, ...PRINTED.slice(0, 2)]);
    setup.pretend.say(0xff01, PRINTED.slice(2));
  });
  expect((await printOnce(setup)).outcome).toBe("printed");
});
