import BoatGlyph from "@/components/boat-glyph";

export default function FleetLoading({ error }: { error?: string | null }) {
  return (
    <main className="loading-screen">
      <div className="loading-dither" aria-hidden="true" />
      <section className="loading-card" aria-live="polite">
        <div className="loading-topline">
          <span>fleetguard boot</span>
          <span>reading tide tables</span>
        </div>
        <h1 className="loading-title">raising the fleet ledger</h1>
        <div className="sail-track" aria-hidden="true">
          <div className="boat-sail">
            <BoatGlyph size={6} pixel={7} tone="bright" />
          </div>
        </div>
        <div className="loading-lines font-code">
          <div className="boot-line">opening /api/state</div>
          <div className="boot-line">checking kill-switch evidence</div>
          <div className="boot-line">aligning machine ocean with audit ledger</div>
        </div>
        {error ? <div className="loading-error">fleet API error: {error}. polling continues in the background.</div> : null}
        <div className="loading-wave" aria-hidden="true">
          <span>~~~~ ~~~~ ~~~~ ~~~~ ~~~~ ~~~~ ~~~~ ~~~~ ~~~~ ~~~~ ~~~~ ~~~~ ~~~~ ~~~~</span>
        </div>
      </section>
    </main>
  );
}
