import { matchesSetup, type RadioSettings, type RadioSetup } from "../meshtastic/setup";
import { createTransport } from "./create-transport";
import { NativeBleTransport } from "./native-transport";
import type { BlePeer, BleTransport } from "./transport";

/** How long to wait for a radio to send its settings after connecting. */
const READ_TIMEOUT_MS = 25_000;
/** How long to let a radio restart before connecting again to confirm its setup. */
const RESTART_WAIT_MS = 15_000;

export type OtherSetupStep = "connecting" | "applying" | "restarting" | "checking";

/**
 * Set up a radio that is not the connected one, over a short second Bluetooth connection, so
 * the radio the app is connected to stays connected. Applies the same group setup as the
 * setup panel, then connects again after the radio restarts to confirm it took.
 * Resolves with the radio's node number and whether the check matched.
 */
export async function setUpOtherRadio(
  peer: BlePeer,
  setup: RadioSetup,
  onStep: (step: OtherSetupStep) => void,
  options: { makeTransport?: () => BleTransport; restartWaitMs?: number } = {},
): Promise<{ nodeId: number; confirmed: boolean }> {
  const makeTransport = options.makeTransport ?? (() => createTransport("beacon"));
  onStep("connecting");
  const first = await openRadio(peer, makeTransport);
  try {
    onStep("applying");
    if (!first.transport.applySetup) throw new Error("This phone cannot change radio settings.");
    await first.transport.applySetup(setup);
  } finally {
    first.close();
  }

  onStep("restarting");
  await new Promise((resolve) => setTimeout(resolve, options.restartWaitMs ?? RESTART_WAIT_MS));

  onStep("checking");
  const second = await openRadio(peer, makeTransport);
  try {
    const settings = second.settings();
    return {
      // Setting the first region can give the radio a new node number, so use the one read now.
      nodeId: second.nodeId() ?? first.nodeId()!,
      confirmed: settings != null && matchesSetup(settings, setup),
    };
  } finally {
    second.close();
  }
}

/** Connect to one radio without making it the remembered radio, and wait for its settings. */
async function openRadio(peer: BlePeer, makeTransport: () => BleTransport) {
  const transport: BleTransport = makeTransport();
  if (transport instanceof NativeBleTransport) transport.remembers = false;
  let settings: RadioSettings | null = null;
  let nodeId: number | null = null;
  const unsubscribe = transport.subscribe((event) => {
    if (event.type === "radio-ready") settings = event.settings;
    if (event.type === "my-node") nodeId = event.id;
  });
  const close = () => {
    unsubscribe();
    void transport.disconnect().catch(() => undefined);
  };
  try {
    await transport.connect(false, peer);
    const started = Date.now();
    while (settings == null || nodeId == null) {
      if (Date.now() - started > READ_TIMEOUT_MS) {
        throw new Error("Connected, but the radio did not send its settings. Keep it near the phone and try again.");
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  } catch (error) {
    close();
    throw error;
  }
  return { transport, settings: () => settings, nodeId: () => nodeId, close };
}
