"use client";

import { useEffect, useState } from "react";
import { setUpOtherRadio, type OtherSetupStep } from "@/lib/ble/setup-other";
import type { BlePeer } from "@/lib/ble/transport";
import { validateSetup, type MeshProfile, type RadioSetup } from "@/lib/meshtastic/setup";
import { SETUP_STATUS_EVENT, readGroupProfile, recordSetupStatus } from "./radio-setup";

type RowStatus =
  | { kind: "idle" }
  | { kind: "busy"; step: OtherSetupStep }
  | { kind: "done"; confirmed: boolean }
  | { kind: "error"; message: string };

const STEP_TEXT: Record<OtherSetupStep, string> = {
  connecting: "Connecting…",
  applying: "Applying group setup…",
  restarting: "Restarting the radio…",
  checking: "Checking the settings…",
};

/**
 * A short name from a name: the first word's letters and digits, upper case, up to 4.
 * "Ana Lopez" gives "ANA", not the first 4 letters across both words.
 */
export function shortFrom(name: string): string {
  const firstWord = name.trim().split(/\s+/).find((word) => /[A-Za-z0-9]/.test(word)) ?? "";
  return firstWord.replace(/[^A-Za-z0-9]/g, "").slice(0, 4).toUpperCase();
}

/**
 * Set up nearby radios other than the connected one, each over a short second Bluetooth
 * connection, so the connected radio stays connected. Each radio gets the group setup with
 * the name typed for it, is checked after it restarts, and is added to the group.
 */
export function SetUpRadios({
  peers, scanning, connectedPeerId, onScan, onAdded, setUpRadio = setUpOtherRadio, groupProfile,
}: {
  peers: BlePeer[];
  scanning: boolean;
  /** The connected radio's Bluetooth id. It is set up with the panel below, not here. */
  connectedPeerId: string | null;
  onScan: () => void;
  /** Called with the radio's node number once its setup is confirmed. */
  onAdded: (nodeId: number) => void;
  setUpRadio?: typeof setUpOtherRadio;
  /** Preview only: sample group settings instead of the ones saved on this phone. */
  groupProfile?: MeshProfile;
}) {
  // The group profile is saved on this phone. Read it after the page loads, and again whenever a
  // radio's setup is recorded: setting up the first radio is what creates it.
  const [profile, setProfile] = useState<MeshProfile | null | undefined>(undefined);
  useEffect(() => {
    const read = () => setProfile(groupProfile ?? readGroupProfile());
    read();
    window.addEventListener(SETUP_STATUS_EVENT, read);
    return () => window.removeEventListener(SETUP_STATUS_EVENT, read);
  }, [groupProfile]);
  const [names, setNames] = useState<Record<string, { name: string; shortName: string; shortEdited: boolean }>>({});
  const [status, setStatus] = useState<Record<string, RowStatus>>({});
  const [runningAll, setRunningAll] = useState(false);

  const rows = peers.filter((peer) => peer.deviceId !== connectedPeerId);
  const busy = Object.values(status).some((item) => item.kind === "busy");

  function entry(id: string) {
    return names[id] ?? { name: "", shortName: "", shortEdited: false };
  }

  function setName(id: string, name: string) {
    setNames((current) => {
      const old = current[id] ?? { name: "", shortName: "", shortEdited: false };
      return { ...current, [id]: { ...old, name, shortName: old.shortEdited ? old.shortName : shortFrom(name) } };
    });
  }

  function setShort(id: string, shortName: string) {
    setNames((current) => ({ ...current, [id]: { ...entry(id), shortName: shortName.toUpperCase(), shortEdited: true } }));
  }

  /** Sets up one radio. Returns false if it was skipped or failed. */
  async function setUp(peer: BlePeer): Promise<boolean> {
    const group = groupProfile ?? readGroupProfile();
    if (!group) return false;
    const { name, shortName } = entry(peer.deviceId);
    const setup: RadioSetup = { profile: group, name: name.trim(), shortName };
    try {
      validateSetup(setup);
    } catch (error) {
      setStatus((current) => ({ ...current, [peer.deviceId]: { kind: "error", message: (error as Error).message } }));
      return false;
    }
    setStatus((current) => ({ ...current, [peer.deviceId]: { kind: "busy", step: "connecting" } }));
    try {
      const result = await setUpRadio(peer, setup, (step) =>
        setStatus((current) => ({ ...current, [peer.deviceId]: { kind: "busy", step } })));
      recordSetupStatus(result.nodeId, result.confirmed, group);
      if (result.confirmed) onAdded(result.nodeId);
      setStatus((current) => ({ ...current, [peer.deviceId]: { kind: "done", confirmed: result.confirmed } }));
      return result.confirmed;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Setup failed. Keep the radio near the phone and try again.";
      setStatus((current) => ({ ...current, [peer.deviceId]: { kind: "error", message } }));
      return false;
    }
  }

  async function setUpAll() {
    setRunningAll(true);
    try {
      for (const peer of rows) {
        const row = status[peer.deviceId];
        if (row?.kind === "done" && row.confirmed) continue;
        if (!entry(peer.deviceId).name.trim()) {
          setStatus((current) => ({ ...current, [peer.deviceId]: { kind: "error", message: "Add a name first." } }));
          continue;
        }
        await setUp(peer);
      }
    } finally {
      setRunningAll(false);
    }
  }

  if (profile === undefined) return null;

  return (
    <section className="panel">
      <div className="section-heading">
        <h2>Set up radios</h2>
        {profile && rows.length > 1 && (
          <button disabled={busy || runningAll} onClick={() => void setUpAll()}>
            {runningAll ? "Setting up…" : "Set up all"}
          </button>
        )}
      </div>
      {!profile ? (
        <p>Set up one radio first: connect it and use Set up this radio. That creates the group&apos;s channel and key, which every other radio then gets here.</p>
      ) : (
        <>
          <p>Give each nearby radio a name and set it up without disconnecting. The connected radio stays connected. Keep each radio near the phone.</p>
          <button className="secondary" disabled={scanning || busy || runningAll} onClick={onScan}>
            {scanning ? "Looking…" : "Find radios"}
          </button>
          {rows.length === 0 && !scanning && <p>No other radios found yet. Turn them on and tap Find radios.</p>}
          {rows.map((peer) => {
            const row = status[peer.deviceId] ?? { kind: "idle" };
            const { name, shortName } = entry(peer.deviceId);
            const rowBusy = row.kind === "busy";
            return (
              <div key={peer.deviceId} className="setup-row">
                <strong>{peer.name}</strong>
                <div className="setup-row-fields">
                  <label>Name
                    <input value={name} maxLength={39} disabled={rowBusy} placeholder="e.g. Ana"
                      onChange={(event) => setName(peer.deviceId, event.target.value)} />
                  </label>
                  <label>Short
                    <input value={shortName} maxLength={4} disabled={rowBusy} placeholder="ANA" className="short-input"
                      onChange={(event) => setShort(peer.deviceId, event.target.value)} />
                  </label>
                  <button disabled={busy || runningAll || !name.trim()} onClick={() => void setUp(peer)}>
                    {rowBusy ? "Working…" : "Set up"}
                  </button>
                </div>
                {row.kind === "busy" && <p role="status">{STEP_TEXT[row.step]}</p>}
                {row.kind === "done" && (
                  <p className={row.confirmed ? "okay" : "danger"} role="status">
                    {row.confirmed ? "✓ Set up · added to the group"
                      : "Applied, but the check did not match. Connect to this radio to see its settings."}
                  </p>
                )}
                {row.kind === "error" && <p className="danger" role="status">{row.message}</p>}
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
