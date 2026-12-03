/**
 * Preview mode: the Leader, Follower and Settings screens with sample data, for checking the UI
 * with no radio connected. Nothing here talks to a radio, sends a notification, or changes the
 * saved group. Set PREVIEW_ENABLED to false, or delete this file and its uses, to remove it.
 */
import { createInitialState, type AppState } from "@/lib/ble/app-client";
import type { RadioSettings } from "@/lib/meshtastic/setup";
import type { useExcursion } from "./use-excursion";

export const PREVIEW_ENABLED = false;

export type PreviewScreen = "leader" | "follower" | "settings" | "setup";

/** Sample nearby radios for the Set up radios section. Not real radios. */
export const PREVIEW_PEERS = [
  { deviceId: "sample-a688", name: "Meshtastic_a688" },
  { deviceId: "sample-19e8", name: "Meshtastic_19e8" },
  { deviceId: "sample-7c21", name: "Meshtastic_7c21" },
];

/** Sample group settings, so the section shows its rows. Never saved or sent. */
export const PREVIEW_GROUP_PROFILE = {
  channel: "Sample",
  region: "US" as const,
  preset: "LONG_TURBO" as const,
  key: Array.from({ length: 32 }, (_, index) => index),
};

type Step = "connecting" | "applying" | "restarting" | "checking";
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Stands in for writing to another radio: connecting, then applying. Touches no radio. */
export async function previewApply(_peer: unknown, _setup: unknown, onStep: (step: Step) => void): Promise<{ nodeId: number }> {
  onStep("connecting");
  await pause(600);
  onStep("applying");
  await pause(900);
  return { nodeId: 0 };
}

/** Stands in for the restart and check, which overlap with the next radio's write. Saves nothing. */
export async function previewConfirm(_peer: unknown, _setup: unknown, onStep: (step: Step) => void): Promise<{ nodeId: number; confirmed: boolean }> {
  onStep("restarting");
  await pause(2500);
  onStep("checking");
  await pause(600);
  return { nodeId: 0, confirmed: true };
}

/** Sample radio ids. Not real radios. */
export const PREVIEW_LEADER = 0x0e0c0001;
export const PREVIEW_FOLLOWERS = [0x1001a688, 0x1002b1c2, 0x1003c3d4, 0x1004d5e6, 0x1005e7f8];
/** Distance limit shown on the sample leader dashboard, so one follower is out of bounds. */
export const PREVIEW_DISTANCE_LIMIT = "500";

const BASE = { lat: 42.2808, lon: -83.743 };
/** A point roughly `meters` north-east of the sample leader. */
function offset(meters: number) {
  const step = meters / Math.SQRT2 / 111_320;
  return { lat: BASE.lat + step, lon: BASE.lon + step / Math.cos((BASE.lat * Math.PI) / 180) };
}

function sampleState(screen: PreviewScreen, now: number): AppState {
  const [ana, ben, cam, dee, eli] = PREVIEW_FOLLOWERS;
  const state = createInitialState();
  return {
    ...state,
    mode: "beacon",
    // Settings shows as not connected, so its Apply button stays off and nothing is saved.
    connection: screen === "settings" ? "disconnected" : "connected",
    deviceName: "Leader (sample)",
    nodeId: screen === "follower" ? ana : PREVIEW_LEADER,
    gpsFix: true,
    gpsLat: BASE.lat,
    gpsLon: BASE.lon,
    gpsAt: now - 10_000,
    radioSettings: screen === "settings" ? sampleRadio : null,
    lastRequest: screen === "follower" ? { sender: PREVIEW_LEADER, at: now - 45_000 } : null,
    followers: [
      { id: ana, name: "Ana", fix: true, ...offset(40), positionAt: now - 20_000, heardAt: now - 20_000 },
      { id: ben, name: "Ben", fix: true, ...offset(120), positionAt: now - 40_000, heardAt: now - 15_000 },
      { id: cam, name: "Cam", fix: true, ...offset(200), positionAt: now - 30_000, heardAt: now - 8_000 },
      { id: dee, name: "Dee", fix: true, ...offset(800), positionAt: now - 25_000, heardAt: now - 25_000 },
      { id: eli, name: "Eli", fix: false, lat: null, lon: null, positionAt: null, heardAt: now - 5 * 60_000 },
    ],
    checkIns: {
      [ana]: { status: "ok", sentAt: now - 90_000, packetId: 1 },
      [ben]: { status: "received", sentAt: now - 30_000, packetId: 2 },
      [cam]: { status: "help", sentAt: now - 90_000, packetId: 3 },
    },
    responses: {
      [ana]: { status: "ok", at: now - 80_000 },
      [cam]: { status: "help", at: now - 60_000 },
    },
    helpCount: { [cam]: 1 },
  };
}

/** A radio that has not had group setup, so Settings shows the setup form without saving it. */
const sampleRadio: RadioSettings = {
  name: "Leader (sample)",
  shortName: "LEAD",
  channel: "Sample",
  key: [],
  region: 0,
  preset: 0,
  positionInterval: 0,
  gpsUpdateInterval: 0,
  gpsMode: 1,
  fixedPosition: false,
  smartPosition: false,
  precision: 0,
  frequencySlot: 0,
  usesPreset: true,
  hopLimit: 3,
};

const nothing = async () => undefined;

/** Stands in for useExcursion(): sample state, and actions that do nothing. */
export function previewApp(screen: PreviewScreen, now: number): ReturnType<typeof useExcursion> {
  return {
    state: sampleState(screen, now),
    applySetup: nothing,
    requestPosition: nothing,
    sendReply: nothing,
    rememberedName: null,
    busy: false,
    sendingCheckIns: false,
    cancelQueuedCheckIns: () => undefined,
    peers: [],
    connectedPeer: null,
    scanning: false,
    scanError: null,
    lookForDevices: nothing,
    connectPeer: nothing,
    connectBeacon: nothing,
    leave: nothing,
    checkIn: nothing,
    dismissError: () => undefined,
  } as unknown as ReturnType<typeof useExcursion>;
}
