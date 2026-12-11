"use client";

import { useEffect, useRef, useState } from "react";
import BoatGlyph from "@/components/boat-glyph";
import FleetLoading from "@/components/fleet-loading";
import { EventLedger, IncidentPanel, JobQueue, ReceiptPanel } from "@/components/fleet-panels";
import { MachineOcean } from "@/components/machine-ocean";
import { useReducedMotion } from "@/components/use-reduced-motion";
import type { FleetSnapshot } from "@/lib/fleet/types";

type FleetAction = "normal" | "chaos" | "reset" | "teardown";

async function responseError(response: Response, prefix: string) {
  try {
    const body = (await response.clone().json()) as { error?: string };
    if (body.error) return `${prefix}: ${body.error} (${response.status})`;
  } catch {}
  return `${prefix}: ${response.status}`;
}

async function sendAction(action: FleetAction, operatorToken: string) {
  const response = await fetch("/api/action", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(operatorToken ? { "x-fleetguard-token": operatorToken } : {}) },
    body: JSON.stringify({ action }),
  });
  if (!response.ok) throw new Error(await responseError(response, "action failed"));
  return (await response.json()) as FleetSnapshot;
}

function pollDelayFor(snapshot: FleetSnapshot | null, failed: boolean) {
  if (failed) return 3_000;
  if (document.visibilityState === "hidden") return 5_000;
  if (!snapshot) return 500;
  const activeMachine = snapshot.machines.some((machine) => machine.status === "starting" || machine.status === "stopping");
  const activeJob = snapshot.jobs.some((job) => job.status === "queued" || job.status === "admitting" || job.status === "running");
  return activeMachine || activeJob ? 750 : 2_000;
}

function useAnimatedValue(value: number) {
  const reducedMotion = useReducedMotion();
  const [displayValue, setDisplayValue] = useState(value);
  const displayRef = useRef(value);

  useEffect(() => {
    if (reducedMotion || displayRef.current === value) {
      displayRef.current = value;
      setDisplayValue(value);
      return;
    }

    const from = displayRef.current;
    const distance = value - from;
    const startedAt = performance.now();
    const duration = 620;
    let frame = 0;

    const step = (now: number) => {
      const progress = Math.max(0, Math.min(1, (now - startedAt) / duration));
      const eased = 1 - (1 - progress) ** 3;
      const next = from + distance * eased;
      displayRef.current = next;
      setDisplayValue(next);
      if (progress < 1) frame = window.requestAnimationFrame(step);
    };

    frame = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frame);
  }, [value, reducedMotion]);

  return displayValue;
}

function EvidenceCard({ label, value, detail, format, tone }: { label: string; value: number; detail: string; format: (value: number) => string; tone?: "danger" | "success" }) {
  const animatedValue = useAnimatedValue(value);
  return (
    <div className="evidence-card">
      <div className="evidence-label">{label}</div>
      <div className={`evidence-value number ${tone ?? ""}`}>{format(animatedValue)}</div>
      <div className="evidence-detail">{detail}</div>
    </div>
  );
}

export function Dashboard() {
  const [snapshot, setSnapshot] = useState<FleetSnapshot | null>(null);
  const [pending, setPending] = useState<FleetAction | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);
  const [operatorToken, setOperatorToken] = useState(() => typeof window === "undefined" ? "" : window.localStorage.getItem("fleetguard.operator-token") ?? "");
  const [showToken, setShowToken] = useState(false);
  const [booted, setBooted] = useState(false);
  const [pollMs, setPollMs] = useState(500);

  useEffect(() => {
    const timer = window.setTimeout(() => setBooted(true), 950);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      let nextPollMs = 500;
      try {
        const response = await fetch("/api/state", { cache: "no-store" });
        if (!response.ok) throw new Error(await responseError(response, "state failed"));
        const data = (await response.json()) as FleetSnapshot;
        if (!active) return;
        nextPollMs = pollDelayFor(data, false);
        setSnapshot(data);
        setClientError(null);
        setPollMs(nextPollMs);
      } catch (error) {
        if (active) {
          nextPollMs = pollDelayFor(null, true);
          setClientError(error instanceof Error ? error.message : "state polling failed");
          setPollMs(nextPollMs);
        }
      } finally {
        if (active) timer = setTimeout(() => void poll(), nextPollMs);
      }
    };

    void poll();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, []);

  const run = async (action: FleetAction) => {
    setPending(action);
    try {
      setSnapshot(await sendAction(action, operatorToken));
      setClientError(null);
    } catch (error) {
      setClientError(error instanceof Error ? error.message : "action failed");
    } finally {
      setPending(null);
    }
  };

  if (!snapshot || !booted) {
    return <FleetLoading error={clientError} />;
  }

  const admissionsFrozen = snapshot.killSwitch.tripped;
  const chaosLocked = snapshot.provider !== "mock";
  const tokenControlVisible = snapshot.provider === "boat" || clientError?.includes("401") === true;

  return (
    <main className="fleet-shell">
      <header className="topline">
        <div className="brand-lockup">
          <div className="brand-sigil" aria-hidden="true"><BoatGlyph size={4} pixel={4} tone="bright" /></div>
          <div>
            <div className="brand-name">fleetguard</div>
            <div className="brand-subtitle">tidal ledger · unofficial boat control plane</div>
          </div>
        </div>
        <div className="topline-status">
          {tokenControlVisible ? (
            <div className="token-control" title="Stored in this browser and sent only with fleet mutations.">
              <label htmlFor="operator-token">token</label>
              <input
                id="operator-token"
                className="token-input"
                type={showToken ? "text" : "password"}
                value={operatorToken}
                title="Operator token for authenticated fleet mutations"
                onChange={(event) => {
                  setOperatorToken(event.target.value);
                  window.localStorage.setItem("fleetguard.operator-token", event.target.value);
                }}
                placeholder="operator token"
                autoComplete="off"
                spellCheck={false}
              />
              <button className="token-toggle" type="button" onClick={() => setShowToken((visible) => !visible)} aria-label={showToken ? "hide operator token" : "show operator token"}>
                {showToken ? "hide" : "show"}
              </button>
            </div>
          ) : null}
          <span className="status-chip">provider {snapshot.provider}</span>
          <span className={`status-chip ${admissionsFrozen ? "danger" : "safe"}`}>{admissionsFrozen ? "kill switch tripped" : "guard armed"}</span>
        </div>
      </header>

      {clientError ? <div className="error-banner" role="alert">fleet API error: {clientError}. last known state remains visible while polling continues.</div> : null}

      <section className="command-deck" aria-labelledby="command-title">
        <div className="command-main">
          <div>
            <div className="kicker">quota-aware admission · hard caps · lifecycle evidence</div>
            <h1 id="command-title" className="command-title">fleet control for agent computers.</h1>
            <p className="command-copy">
              FleetGuard sits between customer jobs and Boat. It paces starts, caps blast radius, stops runaway CI loops, tracks lifecycle state, and leaves an audit receipt.
            </p>
          </div>
        </div>

        <aside className="invariant-panel" aria-label="safety invariants">
          <div className="panel-heading">
            <span>fleetguard@control ~ % <span className="term-cursor" aria-hidden="true">▮</span></span>
            <span>invariants</span>
          </div>
          <div className="invariant-lines">
            <div className="invariant-line">hard caps enforced before provider allocation</div>
            <div className={admissionsFrozen ? "invariant-line bad" : "invariant-line"}>{admissionsFrozen ? "runaway detected · all admissions frozen" : "runaway detector armed"}</div>
            <div className="invariant-line">mock scale is simulation only · live one-machine lifecycle verified</div>
            <div className="invariant-line">cost and loss avoidance are modelled, not measured</div>
          </div>
          <div className="telemetry-rows" aria-label="live telemetry">
            <div className="telemetry-row"><span>poll</span><span>{pollMs}ms · adaptive</span></div>
            <div className="telemetry-row"><span>ledger</span><span>{snapshot.events.length} events · {snapshot.machines.length} machines</span></div>
            <div className="telemetry-row"><span>admission</span><span>{admissionsFrozen ? "frozen · kill switch" : `${snapshot.metrics.startHeadroomMinute}/${snapshot.config.startsPerMinute} starts open`}</span></div>
          </div>
          <div className="invariant-boat boat-motion">
            <BoatGlyph size={5} pixel={6} tone="soft" />
          </div>
        </aside>
      </section>


      <section className="command-strip" aria-label="fleet actions">
          <div className="control-cluster">
            <button
              type="button"
              className="control-button primary"
              onClick={() => void run("normal")}
              disabled={pending !== null || admissionsFrozen}
              title={admissionsFrozen ? "all admissions are frozen until reset" : "run bounded demo jobs"}
            >
              {pending === "normal" ? "admitting…" : admissionsFrozen ? "admissions frozen" : "run normal fleet"}
            </button>
            <button
              type="button"
              className="control-button warning"
              onClick={() => void run("chaos")}
              disabled={pending !== null || chaosLocked || admissionsFrozen}
              title={chaosLocked ? "chaos mode is disabled for real infrastructure" : admissionsFrozen ? "all admissions are frozen until reset" : "run the mock-only incident simulation"}
            >
              {pending === "chaos" ? "spawning loop…" : chaosLocked ? "chaos locked: real provider" : "simulate broken CI loop"}
            </button>
            <button type="button" className="control-button teardown" onClick={() => void run("teardown")} disabled={pending !== null} title="stop admissions and running machines without erasing evidence">
              {pending === "teardown" ? "tearing down…" : "teardown fleet"}
            </button>
            <button type="button" className="control-button ghost" onClick={() => void run("reset")} disabled={pending !== null} title="stop current machines, confirm cleanup, then clear the local ledger">
              {pending === "reset" ? "resetting…" : "reset ledger"}
            </button>
            <div className="control-note">
              {admissionsFrozen
                ? "admissions are frozen because the kill switch tripped — reset the ledger to re-arm the fleet"
                : "teardown preserves evidence · reset clears after confirmed cleanup"}
            </div>
          </div>
      </section>

      <section className="evidence-grid" aria-label="fleet evidence">
        <EvidenceCard label="active machines" value={snapshot.metrics.activeMachines} detail={`${snapshot.metrics.startingMachines} starting · ${snapshot.metrics.runningMachines} running · ${snapshot.metrics.stoppingMachines} stopping`} format={(value) => String(Math.round(value))} />
        <EvidenceCard label="start headroom" value={snapshot.metrics.startHeadroomMinute} detail={admissionsFrozen ? `raw quota headroom · admissions frozen · ${snapshot.metrics.queuedMachines} queued` : `of ${snapshot.config.startsPerMinute} starts this minute · ${snapshot.metrics.queuedMachines} machines queued`} format={(value) => String(Math.round(value))} tone={snapshot.metrics.startHeadroomMinute === 0 || admissionsFrozen ? "danger" : undefined} />
        <EvidenceCard label="blocked before admission" value={snapshot.metrics.blockedBeforeAdmissionTotal} detail="hard caps + kill switch · never touched provider" format={(value) => String(Math.round(value))} tone={snapshot.metrics.blockedBeforeAdmissionTotal > 0 ? "danger" : undefined} />
        <EvidenceCard label="modelled cost" value={snapshot.metrics.costAccrued} detail="local simulation assumption · not measured billing" format={(value) => `$${value.toFixed(5)}`} />
        <EvidenceCard label="modelled loss avoided" value={snapshot.metrics.projectedLossAvoided} detail="10 min per blocked VM · modelled, not measured" format={(value) => `$${value.toFixed(2)}`} tone={snapshot.metrics.projectedLossAvoided > 0 ? "success" : undefined} />
      </section>

      <section className="ops-grid">
        <MachineOcean machines={snapshot.machines} />
        <div className="side-stack">
          <IncidentPanel snapshot={snapshot} />
          <JobQueue jobs={snapshot.jobs} now={snapshot.now} />
        </div>
      </section>

      <section className="ledger-grid">
        <EventLedger events={snapshot.events} now={snapshot.now} />
        <ReceiptPanel snapshot={snapshot} />
      </section>

      <footer className="boundary-strip">
        <div className="boundary-left">
          <span>mock-only scale boundary</span>
          <span>one-machine live lifecycle verified</span>
          <span>cost and loss avoidance modelled, not measured</span>
        </div>
        <div>fleetguard is an evidence-first unofficial ecosystem artifact</div>
      </footer>
    </main>
  );
}
