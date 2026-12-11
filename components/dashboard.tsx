"use client";

import { useEffect, useMemo, useState } from "react";
import BoatGlyph from "@/components/boat-glyph";
import FleetLoading from "@/components/fleet-loading";
import type { FleetEvent, FleetSnapshot, Job, Machine } from "@/lib/fleet/types";

function money(value: number, digits = 5) {
  return `$${value.toFixed(digits)}`;
}

function secondsAgo(ts: number, now: number) {
  return `${Math.max(0, Math.round((now - ts) / 1000))}s ago`;
}

async function sendAction(action: "normal" | "chaos" | "reset" | "teardown", operatorToken: string) {
  const response = await fetch("/api/action", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(operatorToken ? { "x-fleetguard-token": operatorToken } : {}) },
    body: JSON.stringify({ action }),
  });
  if (!response.ok) throw new Error(`action failed: ${response.status}`);
  return (await response.json()) as FleetSnapshot;
}

export function Dashboard() {
  const [snapshot, setSnapshot] = useState<FleetSnapshot | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);
  const [operatorToken, setOperatorToken] = useState(() => typeof window === "undefined" ? "" : window.localStorage.getItem("fleetguard.operator-token") ?? "");
  const [booted, setBooted] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setBooted(true), 1300);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const response = await fetch("/api/state", { cache: "no-store" });
        if (!response.ok) throw new Error(`state failed: ${response.status}`);
        const data = (await response.json()) as FleetSnapshot;
        if (!active) return;
        setSnapshot(data);
        setClientError(null);
      } catch (error) {
        if (active) setClientError(error instanceof Error ? error.message : "state polling failed");
      } finally {
        if (active) timer = setTimeout(() => void poll(), 300);
      }
    };
    void poll();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, []);

  const run = async (action: "normal" | "chaos" | "reset" | "teardown") => {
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

  const chaos = useMemo(() => {
    if (!snapshot) return { requested: 0, launched: 0, blocked: 0 };
    const jobs = snapshot.jobs.filter((job) => job.kind === "chaos");
    return {
      requested: jobs.reduce((sum, job) => sum + job.requestedMachines, 0),
      launched: jobs.reduce((sum, job) => sum + job.launchedMachines, 0),
      blocked: jobs.reduce((sum, job) => sum + job.blockedMachines, 0),
    };
  }, [snapshot]);

  if (!snapshot || !booted) {
    return <FleetLoading />;
  }

  return (
    <main className="relative min-h-screen overflow-hidden px-5 py-5 text-[#060606] sm:px-8 lg:px-10">
      <div className="wave-field" aria-hidden="true">
        <span>~~~~~~~~ ~~~~ ~~~~~~~~~ ~~~~~ ~~~~~~~~ ~~~~ ~~~~~~~~~ ~~~~~ ~~~~~~~~ ~~~~ ~~~~~~~~~ ~~~~~</span>
      </div>

      <header className="mx-auto flex max-w-7xl items-center justify-between rounded-2xl border border-[#c8dcf7]/70 bg-white/70 px-4 py-3 backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <div className="font-code text-xl font-semibold tracking-tight text-[#006bff]">~/\~</div>
          <div>
            <div className="font-display text-lg font-semibold tracking-tight">fleetguard</div>
            <div className="font-code text-[10px] uppercase tracking-[0.22em] text-[#4f79c7]">unofficial boat fleet control plane</div>
          </div>
        </div>
        <div className="flex items-center gap-3 font-code text-xs">
          {snapshot.provider === "boat" ? (
            <input
              type="password"
              value={operatorToken}
              onChange={(event) => {
                setOperatorToken(event.target.value);
                window.localStorage.setItem("fleetguard.operator-token", event.target.value);
              }}
              placeholder="operator token"
              className="w-36 rounded-full border border-[#c8dcf7] bg-white/80 px-3 py-1 text-[#071f5c] outline-none placeholder:text-[#767676]"
            />
          ) : null}
          <span className="hidden rounded-full border border-[#c8dcf7] px-3 py-1 text-[#0059d1] sm:block">provider: {snapshot.provider}</span>
          <span className={`flex items-center gap-2 rounded-full px-3 py-1 ${snapshot.killSwitch.tripped ? "bg-[#fbe9e7] text-[#b42318]" : "bg-[#e8f3ed] text-[#1d6f48]"}`}>
            <span className="status-dot bg-current" />
            {snapshot.killSwitch.tripped ? "kill switch" : "guard online"}
          </span>
        </div>
      </header>

      {clientError ? <div className="mx-auto mt-3 max-w-7xl rounded-2xl border border-[#b42318]/30 bg-[#fbe9e7] px-4 py-3 font-code text-sm text-[#b42318]">fleet API error: {clientError}</div> : null}

      <section className="relative mx-auto mt-8 grid max-w-7xl gap-6 overflow-hidden rounded-[2rem] border border-[#c8dcf7]/20 bg-[#061a44] p-6 text-white shadow-2xl shadow-[#061a44]/25 lg:grid-cols-[1.05fr_0.95fr] lg:items-end lg:p-8">
        <div className="hero-ocean absolute inset-0" aria-hidden="true">
          <BoatGlyph size={4} pixel={5} tone="soft" className="hero-boat hero-boat-one" />
          <BoatGlyph size={3} pixel={5} tone="faint" className="hero-boat hero-boat-two" />
          <span className="hero-waves">~~~~ ~~~~~~~~ ~~~~ ~~~~~~~~~ ~~~~ ~~~~~~~~ ~~~~ ~~~~~~~~~ ~~~~ ~~~~~~~~ ~~~~ ~~~~~~~~~</span>
        </div>
        <div className="relative z-10 lg:col-start-1 lg:row-start-1">
          <div className="font-code mb-4 inline-flex rounded-full border border-white/15 bg-white/8 px-3 py-1 text-xs text-[#83c0ff]">
            quota-aware admission · hard caps · kill switch · audit ledger
          </div>
          <h1 className="font-display max-w-3xl text-5xl font-semibold leading-[0.95] tracking-[-0.05em] text-white sm:text-7xl">
            Fleet control for agent computers.
          </h1>
          <p className="mt-5 max-w-2xl text-lg leading-8 text-white/72">
            FleetGuard sits between customer jobs and Boat. It paces starts, caps blast radius, stops runaway CI loops, tracks lifecycle state, and leaves an audit receipt.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <button onClick={() => void run("normal")} disabled={pending !== null || snapshot.killSwitch.tripped} title={snapshot.killSwitch.tripped ? "all admissions are frozen until reset" : "run bounded demo jobs"} className="rounded-full bg-[#006bff] px-5 py-3 font-code text-sm font-medium text-white shadow-lg shadow-[#006bff]/20 transition hover:bg-[#0059d1] disabled:opacity-50">
              {pending === "normal" ? "admitting…" : snapshot.killSwitch.tripped ? "admissions frozen" : "run normal fleet"}
            </button>
            <button onClick={() => void run("chaos")} disabled={pending !== null || snapshot.provider !== "mock" || snapshot.killSwitch.tripped} title={snapshot.provider === "mock" ? "run the mock-only incident simulation" : "chaos mode is disabled for real infrastructure"} className="rounded-full border border-[#b42318]/30 bg-white px-5 py-3 font-code text-sm font-medium text-[#b42318] transition hover:bg-[#fbe9e7] disabled:cursor-not-allowed disabled:opacity-50">
              {pending === "chaos" ? "spawning loop…" : snapshot.provider === "mock" ? "simulate broken CI loop" : "chaos locked: real provider"}
            </button>
            <button onClick={() => void run("teardown")} disabled={pending !== null} className="rounded-full border border-[#b42318]/30 bg-white px-5 py-3 font-code text-sm font-medium text-[#b42318] transition hover:bg-[#fbe9e7] disabled:opacity-50">
              teardown fleet
            </button>
            <button onClick={() => void run("reset")} disabled={pending !== null} className="rounded-full border border-[#c8dcf7] bg-white/60 px-5 py-3 font-code text-sm text-[#0059d1] transition hover:bg-white disabled:opacity-50">
              reset ledger
            </button>
          </div>
        </div>

        <div className="terminal-panel scanline relative z-10 rounded-3xl p-5 font-code text-sm lg:col-start-2 lg:row-start-1">
          <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3 text-xs text-white/50">
            <span>fleetguard@control ~ %</span>
            <span>live audit</span>
          </div>
          <BoatGlyph size={6} pixel={5} className="ascii-ship" />
          <div className="mt-5 space-y-2 text-[13px]">
            <TerminalLine ok>$ fleetguard admit --within-limits</TerminalLine>
            <TerminalLine ok>queue paced · headroom {snapshot.metrics.startHeadroomMinute}/{snapshot.config.startsPerMinute} starts</TerminalLine>
            <TerminalLine ok={!snapshot.killSwitch.tripped}>{snapshot.killSwitch.tripped ? "runaway detected · admissions frozen" : "runaway detector armed"}</TerminalLine>
            <TerminalLine>{snapshot.provider === "mock" ? "provider mock · scale simulated safely · real adapter untested" : "provider boat · live adapter · local smoke mode"}</TerminalLine>
          </div>
        </div>
      </section>

      <section className="mx-auto mt-6 grid max-w-7xl gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Metric label="active machines" value={String(snapshot.metrics.activeMachines)} detail={`${snapshot.metrics.startingMachines} starting · ${snapshot.metrics.runningMachines} running · ${snapshot.metrics.stoppingMachines} stopping`} />
        <Metric label="queued machines" value={String(snapshot.metrics.queuedMachines)} detail={`${snapshot.metrics.queuedJobs} jobs waiting`} />
        <Metric label="blocked starts" value={String(snapshot.metrics.blockedBeforeAdmissionTotal)} detail="hard caps + kill switch" tone={snapshot.metrics.blockedBeforeAdmissionTotal ? "warn" : "normal"} />
        <Metric label="mock spend" value={money(snapshot.metrics.costAccrued)} detail="accrued in local simulation" />
        <Metric label="modeled loss avoided" value={money(snapshot.metrics.projectedLossAvoided, 2)} detail="projected at 10 min per blocked VM · not metered" tone={snapshot.metrics.projectedLossAvoided ? "good" : "normal"} />
      </section>

      <section className="mx-auto mt-6 grid max-w-7xl gap-6 xl:grid-cols-[1.35fr_0.65fr]">
        <div className="deep-panel scanline rounded-3xl p-5">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-display text-2xl font-semibold tracking-tight">fleet ocean</div>
              <div className="font-code text-xs text-[#83a7e8]">every tile is one admitted worker, rogue workers tinted red</div>
            </div>
            <div className="font-code rounded-full border border-white/10 px-3 py-1 text-xs text-white/60">
              starts last minute: {snapshot.metrics.startsLastMinute}
            </div>
          </div>
          <MachineOcean machines={snapshot.machines} />
        </div>

        <div className="space-y-6">
          <div className="ocean-panel rounded-3xl p-5">
            <div className="font-display text-2xl font-semibold tracking-tight">blast radius</div>
            <div className="mt-4 grid grid-cols-2 gap-3 font-code">
              <CompareBox label="unguarded request" value={String(chaos.requested)} danger />
              <CompareBox label="admitted" value={String(chaos.launched)} />
              <CompareBox label="blocked" value={String(chaos.blocked)} good={chaos.blocked > 0} />
              <CompareBox label="guard state" value={snapshot.killSwitch.tripped ? "tripped" : "armed"} good={!snapshot.killSwitch.tripped} danger={snapshot.killSwitch.tripped} />
            </div>
            {snapshot.killSwitch.tripped ? (
              <div className="mt-4 rounded-2xl border border-[#b42318]/20 bg-[#fbe9e7] p-3 font-code text-xs leading-5 text-[#b42318]">
                {snapshot.killSwitch.reason}
              </div>
            ) : (
              <div className="mt-4 rounded-2xl border border-[#c8dcf7] bg-white/70 p-3 font-code text-xs leading-5 text-[#0059d1]">
                detector watches start velocity inside a rolling 8 second window
              </div>
            )}
          </div>
          <JobLedger jobs={snapshot.jobs} now={snapshot.now} />
        </div>
      </section>

      <section className="mx-auto mt-6 grid max-w-7xl gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <EventLedger events={snapshot.events} now={snapshot.now} />
        <div className="terminal-panel scanline rounded-3xl p-5 font-code text-sm">
          <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3 text-xs text-white/50">
            <span>incident receipt</span>
            <span>audit trail</span>
          </div>
          <div className="space-y-3 text-[13px] leading-6 text-white/78">
            <ReceiptRow label="policy" value={`max ${snapshot.config.perJobMachineCap} machines per job · ${snapshot.config.maxConcurrentMachines} global concurrent`} />
            <ReceiptRow label="admission" value="rolling minute quota, never blind retry" />
            <ReceiptRow label="runaway rule" value={`${snapshot.config.abnormalStartThreshold} starts inside ${snapshot.config.abnormalWindowMs / 1000}s freezes all admissions`} />
            <ReceiptRow label="receipt" value={`${snapshot.metrics.blockedBeforeAdmissionTotal} starts blocked · ${money(snapshot.metrics.projectedLossAvoided, 2)} modeled loss avoided`} />
            <ReceiptRow label="safety" value="mock provider carries scale demo; real Boat test stays at 1–2 small VMs" />
          </div>
        </div>
      </section>

      <footer className="mx-auto max-w-7xl pb-8 pt-8 text-center font-code text-xs text-[#4f79c7]">
        fleetguard is an unofficial ecosystem artifact. boat gives the compute primitives; this project demonstrates customer-side fleet operations.
      </footer>
    </main>
  );
}

function TerminalLine({ children, ok }: { children: React.ReactNode; ok?: boolean }) {
  return (
    <div className="flex gap-2">
      <span className={ok === false ? "text-[#b42318]" : "text-[#83a7e8]"}>{ok === false ? "!" : "›"}</span>
      <span className="text-white/78">{children}</span>
    </div>
  );
}

function Metric({ label, value, detail, tone = "normal" }: { label: string; value: string; detail: string; tone?: "normal" | "warn" | "good" }) {
  const color = tone === "warn" ? "text-[#b42318]" : tone === "good" ? "text-[#1d6f48]" : "text-[#060606]";
  return (
    <div className="ocean-panel rounded-3xl p-4">
      <div className="font-code text-[11px] uppercase tracking-[0.18em] text-[#4f79c7]">{label}</div>
      <div className={`font-display mt-2 text-3xl font-semibold tracking-tight ${color}`}>{value}</div>
      <div className="mt-1 font-code text-xs text-[#767676]">{detail}</div>
    </div>
  );
}

function MachineOcean({ machines }: { machines: Machine[] }) {
  if (machines.length === 0) {
    return (
      <div className="relative flex min-h-[360px] items-center justify-center overflow-hidden rounded-2xl border border-dashed border-[#83a7e8]/30 font-code text-sm text-[#83a7e8]">
        <BoatGlyph size={3} pixel={4} tone="soft" className="absolute left-[8%] top-[18%]" />
        <BoatGlyph size={4} pixel={4} tone="faint" className="absolute bottom-[16%] right-[10%]" />
        <div className="text-center">
          <div>calm water. no machines admitted yet.</div>
          <div className="mt-2 text-xs text-white/35">run a bounded fleet or simulate the broken loop</div>
        </div>
      </div>
    );
  }
  return (
    <div className="grid min-h-[360px] grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
      {machines.slice(0, 30).map((machine) => (
        <div key={machine.id} className={`machine-tile machine-${machine.status} ${machine.rogue ? "machine-rogue" : ""} rounded-2xl p-3 font-code`}>
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-white/85">{machine.id}</span>
            <span className={machine.status === "running" ? "text-[#7fd7a7]" : machine.status === "stopping" ? "text-[#ff9c92]" : "text-[#aab4dd]"}>{machine.status}</span>
          </div>
          <BoatGlyph size={2} pixel={3} tone="soft" className="mt-4" />
          <div className="mt-4 space-y-1 text-[11px] text-white/50">
            <div>job {machine.jobId.slice(-6)}</div>
            <div>ttl {machine.ttlSeconds}s</div>
            <div>{money(machine.costAccrued, 6)}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

function CompareBox({ label, value, danger, good }: { label: string; value: string; danger?: boolean; good?: boolean }) {
  return (
    <div className="rounded-2xl border border-[#c8dcf7] bg-white/70 p-3">
      <div className="text-[10px] uppercase tracking-[0.16em] text-[#4f79c7]">{label}</div>
      <div className={`font-display mt-1 text-3xl font-semibold ${danger ? "text-[#b42318]" : good ? "text-[#1d6f48]" : "text-[#071f5c]"}`}>{value}</div>
    </div>
  );
}

function JobLedger({ jobs, now }: { jobs: Job[]; now: number }) {
  return (
    <div className="ocean-panel rounded-3xl p-5">
      <div className="font-display text-2xl font-semibold tracking-tight">job queue</div>
      <div className="mt-4 max-h-[320px] space-y-2 overflow-auto pr-1">
        {jobs.length === 0 ? <div className="font-code text-sm text-[#767676]">no jobs yet</div> : null}
        {jobs.slice(0, 12).map((job) => (
          <div key={job.id} className="rounded-2xl border border-[#c8dcf7]/70 bg-white/70 p-3 font-code text-xs">
            <div className="flex items-center justify-between gap-3">
              <span className="truncate font-semibold text-[#071f5c]">{job.key.replace(/-\d+$/, "")}</span>
              <span className={job.status === "killed" || job.status === "failed" ? "text-[#b42318]" : job.status === "completed" ? "text-[#1d6f48]" : "text-[#0059d1]"}>{job.status}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[#767676]">
              <span>{job.launchedMachines}/{job.maxConcurrency} launched</span>
              <span>{job.blockedMachines} blocked</span>
              <span>{secondsAgo(job.createdAt, now)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function EventLedger({ events, now }: { events: FleetEvent[]; now: number }) {
  return (
    <div className="terminal-panel scanline rounded-3xl p-5 font-code text-sm">
      <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3 text-xs text-white/50">
        <span>fleet ledger</span>
        <span>{events.length} events</span>
      </div>
      <div className="max-h-[360px] space-y-3 overflow-auto pr-1">
        {events.length === 0 ? <div className="text-white/40">ledger empty</div> : null}
        {events.slice(0, 24).map((event) => (
          <div key={event.id} className="grid grid-cols-[64px_1fr] gap-3 text-[12px] leading-5">
            <span className="text-white/35">{secondsAgo(event.ts, now)}</span>
            <div>
              <span className={event.level === "critical" ? "text-[#ff9c92]" : event.level === "warn" ? "text-[#ffd39c]" : event.level === "success" ? "text-[#7fd7a7]" : "text-[#aab4dd]"}>{event.type}</span>
              <span className="text-white/70"> · {event.message}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ReceiptRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[110px_1fr] gap-3 border-b border-white/8 pb-3 last:border-0">
      <span className="text-white/35">{label}</span>
      <span>{value}</span>
    </div>
  );
}
