"use client";

import { useEffect, useState } from "react";
import { BROADCAST_ID } from "@/lib/ble/constants";
import type { AppState } from "@/lib/ble/app-client";
import { isNativeShell } from "@/lib/ble/create-transport";
import { webBluetoothAvailable } from "@/lib/ble/web-bluetooth-transport";
import { BLE_NAME_PREFIX } from "@/lib/ble/uuids";
import { useExcursion } from "./use-excursion";

export function ExcursionApp() {
  const app = useExcursion();
  const { state } = app;
  const linked = state.connection === "connected";
  const onLink = state.mode !== "idle";
  const [ble, setBle] = useState<boolean | null>(null);
  const [nativeShell, setNativeShell] = useState(false);
  const [looked, setLooked] = useState(false);
  const answer = answerView(state);

  useEffect(() => {
    const native = isNativeShell();
    setNativeShell(native);
    setBle(native || webBluetoothAvailable());
  }, []);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 py-6">
      <h1 className="text-xl font-semibold">Excursion</h1>

      {!onLink ? (
        <div className="mt-6 flex flex-col gap-4">
          <p className="text-sm text-neutral-600">
            Pick the {BLE_NAME_PREFIX} board that should be the leader. The other board is the follower.
          </p>
          {(state.error || app.scanError) && (
            <p className="text-sm text-red-700" role="alert">
              {state.error || app.scanError}
            </p>
          )}
          {nativeShell ? (
            <>
              <button
                type="button"
                className="h-11 border border-black bg-black text-white disabled:opacity-40"
                disabled={ble === false || app.busy || app.scanning}
                onClick={() => {
                  setLooked(true);
                  void app.lookForDevices();
                }}
              >
                {app.scanning ? "Looking" : "Find devices"}
              </button>
              {app.scanning && app.peers.length === 0 && (
                <p className="text-sm text-neutral-600">Looking for Excursion boards…</p>
              )}
              {app.peers.length > 0 && (
                <ul className="flex flex-col gap-2">
                  {app.peers.map((peer) => (
                    <li key={peer.deviceId}>
                      <button
                        type="button"
                        className="flex h-14 w-full items-center justify-between border border-neutral-300 bg-white px-3 text-left disabled:opacity-40"
                        disabled={app.busy}
                        onClick={() => void app.connectPeer(peer)}
                      >
                        <span className="font-medium">{peer.name}</span>
                        <span className="text-sm text-neutral-600">{app.busy ? "Connecting" : "Make leader"}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {looked && !app.scanning && app.peers.length === 0 && !app.scanError && (
                <p className="text-sm text-neutral-600">No boards in range. Power both on, then look again.</p>
              )}
            </>
          ) : (
            <button
              type="button"
              className="h-11 border border-black bg-black text-white disabled:opacity-40"
              disabled={ble === false || app.busy}
              onClick={() => void app.connectBeacon(false)}
            >
              {app.busy ? "Connecting" : "Connect"}
            </button>
          )}
          {app.rememberedName && (
            <button
              type="button"
              className="h-11 border border-neutral-300 bg-white disabled:opacity-40"
              disabled={app.busy}
              onClick={() => void app.connectBeacon(true)}
            >
              Reconnect {app.rememberedName}
            </button>
          )}
          {ble === false && (
            <p className="text-sm text-neutral-600">
              {nativeShell ? "Bluetooth is unavailable." : "This browser has no Bluetooth. On iPhone, run the Xcode app."}
            </p>
          )}
        </div>
      ) : (
        <div className="mt-6 flex flex-col gap-6">
          <p className="text-sm text-neutral-600">
            {linked ? "Leader connected" : state.connection === "scanning" ? "Connecting" : "Disconnected"}
            {state.deviceName ? ` · ${state.deviceName}` : ""}
          </p>
          {state.error && (
            <p className="text-sm text-red-700" role="alert">
              {state.error}{" "}
              <button type="button" className="underline" onClick={app.dismissError}>
                Dismiss
              </button>
            </p>
          )}

          <section>
            <p className={`text-4xl font-semibold ${answer.tone}`}>{answer.title}</p>
            <p className="mt-2 text-sm text-neutral-600">{answer.detail}</p>
            <button
              type="button"
              className="mt-4 h-11 w-full border border-black bg-black text-white disabled:opacity-40"
              disabled={!linked || app.busy}
              onClick={() => void app.checkIn(BROADCAST_ID)}
            >
              Check in
            </button>
          </section>

          <button
            type="button"
            className="h-11 border border-neutral-300 bg-white"
            onClick={() => void app.leave()}
          >
            Disconnect
          </button>
        </div>
      )}
    </main>
  );
}

function answerView(state: AppState): { title: string; detail: string; tone: string } {
  if (state.followerReport === "help") {
    return {
      title: "Needs help",
      detail: "The follower pressed S2.",
      tone: "text-red-700",
    };
  }
  if (state.followerReport === "ok") {
    return {
      title: "OK",
      detail: "The follower pressed S1.",
      tone: "text-black",
    };
  }
  if (state.groupCheckInAt) {
    return {
      title: "Waiting",
      detail: "Check-in is out. S1 on the follower means OK. S2 means needs help.",
      tone: "text-black",
    };
  }
  return {
    title: "No answer yet",
    detail: "Press check in, then the follower answers on the board.",
    tone: "text-black",
  };
}
