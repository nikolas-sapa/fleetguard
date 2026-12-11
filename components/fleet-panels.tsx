import type { FleetEvent, FleetSnapshot, Job } from "@/lib/fleet/types";

function money(value: number, digits = 2) {
  return `$${value.toFixed(digits)}`;
}

function secondsAgo(ts: number, now: number) {
  return `${Math.max(0, Math.round((now - ts) / 1000))}s ago`;
}

function jobName(job: Job) {
  return job.key.replace(/-\d+$/, "");
}

export function IncidentPanel({ snapshot }: { snapshot: FleetSnapshot }) {
  const chaosJobs = snapshot.jobs.filter((job) => job.kind === "chaos");
  const requested = chaosJobs.reduce((sum, job) => sum + job.requestedMachines, 0);
  const launched = chaosJobs.reduce((sum, job) => sum + job.launchedMachines, 0);
  const blocked = chaosJobs.reduce((sum, job) => sum + job.blockedMachines, 0);
  const tripped = snapshot.killSwitch.tripped;

  return (
    <section className="incident-panel" aria-labelledby="incident-title">
      <div className="incident-topline">
        <div>
          <div className="kicker">chaos incident</div>
          <h2 id="incident-title" className="panel-title">
            {tripped ? "the loop hit the wall" : requested > 0 ? "incident evidence retained" : "runaway detector armed"}
          </h2>
        </div>
        <div className={`incident-badge ${tripped ? "tripped" : ""}`}>{tripped ? "tripped" : "armed"}</div>
      </div>

      <div className="incident-compare number">
        <div className="compare-cell danger">
          <div className="compare-label">requested</div>
          <div className="compare-value">{requested}</div>
        </div>
        <div className="compare-cell">
          <div className="compare-label">admitted</div>
          <div className="compare-value">{launched}</div>
        </div>
        <div className="compare-cell success">
          <div className="compare-label">blocked</div>
          <div className="compare-value">{blocked}</div>
        </div>
      </div>

      <div className="incident-copy">
        {tripped ? (
          <>
            {snapshot.killSwitch.reason}
            <br />
            every requested machine remains accounted for: admitted, stopped, or blocked before provider allocation.
          </>
        ) : requested > 0 ? (
          "the chaos ledger is present, but the detector has not tripped in the current evidence window."
        ) : (
          "no chaos run yet. the detector watches start velocity inside the rolling window and freezes admissions when the threshold is crossed."
        )}
      </div>
    </section>
  );
}

export function JobQueue({ jobs, now }: { jobs: Job[]; now: number }) {
  const visibleJobs = jobs.slice(0, 14);

  return (
    <section className="queue-panel" aria-labelledby="queue-title">
      <div className="panel-heading queue-panel-heading">
        <span id="queue-title">flight strips · job queue</span>
        <span>{jobs.length} jobs</span>
      </div>
      <div className="queue-list">
        <div className="queue-table" role="table" aria-label="job admission queue">
          <div className="queue-row queue-head number" role="row">
            <span role="columnheader">job</span>
            <span role="columnheader">state</span>
            <span role="columnheader">fleet</span>
            <span role="columnheader">blocked</span>
            <span role="columnheader">age</span>
          </div>
          {visibleJobs.map((job) => {
            const badState = job.status === "killed" || job.status === "failed" || job.status === "blocked";
            const stateClass = badState ? "chip-bad" : job.status === "completed" ? "chip-completed" : job.status === "running" ? "chip-running" : "chip-pending";
            return (
              <div className={`queue-row number strip-${job.status}`} role="row" key={job.id}>
                <span className="job-id" role="cell" title={job.key}>{jobName(job)}</span>
                <span role="cell"><span className={`job-badge ${stateClass}`}>{job.status}</span></span>
                <span className="queue-metric" role="cell" title={`${job.launchedMachines} launched of ${job.maxConcurrency} concurrent`}>{job.launchedMachines}/{job.maxConcurrency}</span>
                <span className="queue-metric" role="cell" title={`${job.blockedMachines} blocked before admission`}>{job.blockedMachines}</span>
                <span className="queue-age" role="cell" title={secondsAgo(job.createdAt, now)}>{secondsAgo(job.createdAt, now).replace(" ago", "")}</span>
              </div>
            );
          })}
          {visibleJobs.length === 0 ? (
            <>
              {[0, 1, 2].map((row) => (
                <div className="queue-row skeleton-row" aria-hidden="true" key={row}>
                  <span><i style={{ width: row === 1 ? "72%" : "88%" }} /></span>
                  <span><i className="skeleton-chip" /></span>
                  <span><i style={{ width: "58%" }} /></span>
                  <span><i style={{ width: "46%" }} /></span>
                  <span><i style={{ width: "62%" }} /></span>
                </div>
              ))}
              <div className="empty-copy queue-empty-copy">no jobs yet. admissions will appear here before they become machines.</div>
            </>
          ) : null}
        </div>
      </div>
      <div className="queue-footnote">idempotent submissions fold into the existing bounded job; duplicates do not multiply fleet pressure.</div>
    </section>
  );
}

export function EventLedger({ events, now }: { events: FleetEvent[]; now: number }) {
  const visibleEvents = events.slice(0, 28);

  return (
    <section className="audit-panel" aria-labelledby="audit-title">
      <div className="panel-heading audit-panel-heading">
        <span id="audit-title">audit ledger</span>
        <span>{events.length} events</span>
      </div>
      <div className="audit-list">
        <div className="audit-table" role="table" aria-label="fleet audit ledger">
          <div className="audit-row audit-head number" role="row">
            <span role="columnheader">time</span>
            <span role="columnheader">event</span>
            <span role="columnheader">message</span>
          </div>
          {visibleEvents.map((event) => (
            <div className={`audit-row lvl-${event.level}`} role="row" key={event.id}>
              <span className="audit-time number" role="cell">{secondsAgo(event.ts, now)}</span>
              <span role="cell"><span className={`audit-type ${event.level}`}>{event.type}</span></span>
              <span className="audit-message" role="cell" title={event.message}>{event.message}</span>
            </div>
          ))}
          {visibleEvents.length === 0 ? (
            <>
              {[0, 1, 2].map((row) => (
                <div className="audit-row skeleton-row" aria-hidden="true" key={row}>
                  <span><i style={{ width: "58%" }} /></span>
                  <span><i className="skeleton-chip wide" /></span>
                  <span><i style={{ width: row === 1 ? "64%" : "82%" }} /></span>
                </div>
              ))}
              <div className="empty-copy audit-empty-copy">ledger open. the first admission, refusal, stop, or cleanup confirmation will be written here.</div>
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}

export function ReceiptPanel({ snapshot }: { snapshot: FleetSnapshot }) {
  return (
    <section className="receipt-panel" aria-labelledby="receipt-title">
      <div className="panel-heading light">
        <span id="receipt-title">incident receipt</span>
        <span>model boundary</span>
      </div>
      <div className="receipt-rows number">
        <div className="receipt-row">
          <span>policy</span>
          <span>max {snapshot.config.perJobMachineCap} machines per job · {snapshot.config.maxConcurrentMachines} global concurrent</span>
        </div>
        <div className="receipt-row">
          <span>admission</span>
          <span>{snapshot.metrics.startHeadroomMinute}/{snapshot.config.startsPerMinute} starts available this minute · rolling quota, never blind retry</span>
        </div>
        <div className="receipt-row">
          <span>runaway rule</span>
          <span>{snapshot.config.abnormalStartThreshold} starts inside {snapshot.config.abnormalWindowMs / 1000}s freezes all admissions</span>
        </div>
        <div className="receipt-row">
          <span>receipt</span>
          <span>{snapshot.metrics.blockedBeforeAdmissionTotal} starts blocked · {money(snapshot.metrics.projectedLossAvoided)} modelled loss avoided</span>
        </div>
        <div className="receipt-row">
          <span>provider truth</span>
          <span>{snapshot.provider === "mock" ? "mock scale demo · live one-machine lifecycle verified" : "boat adapter connected locally · real-path validation remains limited"}</span>
        </div>
        <div className="receipt-row">
          <span>recovery</span>
          <span>{snapshot.recovery.restored ? `restored from durable state · ${snapshot.recovery.unknownCreateOutcomes} unknown create outcome${snapshot.recovery.unknownCreateOutcomes === 1 ? "" : "s"}` : snapshot.recovery.persistenceEnabled ? "durable recovery armed · no interruption restored" : "in-memory local mock · no durable recovery"}</span>
        </div>
        <div className="receipt-row">
          <span>cost truth</span>
          <span>cost and loss avoidance are modelled from local timing assumptions, not measured provider billing</span>
        </div>
      </div>
    </section>
  );
}
