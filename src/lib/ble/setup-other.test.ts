import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Config } from "@meshtastic/protobufs";
import { Protobuf } from "@meshtastic/core";
import {
  GPS_BROADCAST_SECONDS, GPS_UPDATE_SECONDS, HOP_LIMIT, type RadioSettings, type RadioSetup,
} from "../meshtastic/setup.ts";
import { setUpOtherRadio, type OtherSetupStep } from "./setup-other.ts";
import type { BleEvent, BlePeer, BleTransport } from "./transport.ts";

const setup: RadioSetup = {
  profile: { channel: "Excursion", region: "US", preset: "LONG_TURBO", key: Array.from({ length: 32 }, (_, i) => i) },
  name: "Ana",
  shortName: "ANA",
};

/** What a radio reports once it has the group setup. */
function setUpSettings(overrides: Partial<RadioSettings> = {}): RadioSettings {
  return {
    name: "Ana",
    shortName: "ANA",
    channel: "Excursion",
    key: setup.profile.key,
    region: Protobuf.Config.Config_LoRaConfig_RegionCode.US,
    preset: Config.Config_LoRaConfig_ModemPreset.LONG_TURBO,
    positionInterval: GPS_BROADCAST_SECONDS,
    gpsUpdateInterval: GPS_UPDATE_SECONDS,
    gpsMode: Config.Config_PositionConfig_GpsMode.ENABLED,
    fixedPosition: false,
    smartPosition: true,
    precision: 32,
    frequencySlot: 0,
    usesPreset: true,
    hopLimit: HOP_LIMIT,
    ...overrides,
  };
}

/** A stand-in radio connection: reports a node number and settings, records what was done. */
function fakeRadio(log: string[], nodeId: number, settings: RadioSettings): BleTransport {
  let listener: ((event: BleEvent) => void) | null = null;
  return {
    async connect() {
      log.push(`connect ${nodeId.toString(16)}`);
      listener?.({ type: "my-node", id: nodeId });
      listener?.({ type: "radio-ready", settings });
    },
    async disconnect() { log.push(`disconnect ${nodeId.toString(16)}`); },
    async writeCommand() { /* not used */ },
    async applySetup(applied: RadioSetup) { log.push(`apply ${applied.name}/${applied.shortName}`); },
    subscribe(next) {
      listener = next;
      return () => { listener = null; };
    },
  } as BleTransport;
}

const peer: BlePeer = { deviceId: "ble-a688", name: "Meshtastic_a688" };

describe("setUpOtherRadio", () => {
  it("connects, applies the setup, lets go, and connects again to confirm it", async () => {
    const log: string[] = [];
    const steps: OtherSetupStep[] = [];
    // Before setup the radio is unconfigured; after its restart it reports the group setup.
    const radios = [fakeRadio(log, 0x1001a688, setUpSettings({ channel: "", region: 0 })),
      fakeRadio(log, 0x1001a688, setUpSettings())];
    const result = await setUpOtherRadio(peer, setup, (step) => steps.push(step),
      { makeTransport: () => radios.shift()!, restartWaitMs: 0 });
    assert.deepEqual(result, { nodeId: 0x1001a688, confirmed: true });
    assert.deepEqual(steps, ["connecting", "applying", "restarting", "checking"]);
    assert.deepEqual(log, ["connect 1001a688", "apply Ana/ANA", "disconnect 1001a688", "connect 1001a688", "disconnect 1001a688"]);
  });

  it("uses the node number read after the restart, since setting the first region can change it", async () => {
    const log: string[] = [];
    const radios = [fakeRadio(log, 0x1001a688, setUpSettings({ region: 0 })), fakeRadio(log, 0x77c3d4e5, setUpSettings())];
    const result = await setUpOtherRadio(peer, setup, () => undefined, { makeTransport: () => radios.shift()!, restartWaitMs: 0 });
    assert.equal(result.nodeId, 0x77c3d4e5);
    assert.equal(result.confirmed, true);
  });

  it("reports an unconfirmed setup when the radio reads back different settings", async () => {
    const log: string[] = [];
    const radios = [fakeRadio(log, 0x1001a688, setUpSettings()), fakeRadio(log, 0x1001a688, setUpSettings({ hopLimit: 3 }))];
    const result = await setUpOtherRadio(peer, setup, () => undefined, { makeTransport: () => radios.shift()!, restartWaitMs: 0 });
    assert.equal(result.confirmed, false);
  });

  it("lets go of the radio when applying the setup fails", async () => {
    const log: string[] = [];
    const failing = fakeRadio(log, 0x1001a688, setUpSettings());
    failing.applySetup = async () => { throw new Error("The radio refused the settings."); };
    await assert.rejects(
      setUpOtherRadio(peer, setup, () => undefined, { makeTransport: () => failing, restartWaitMs: 0 }),
      /refused/,
    );
    assert.deepEqual(log, ["connect 1001a688", "disconnect 1001a688"]);
  });
});
