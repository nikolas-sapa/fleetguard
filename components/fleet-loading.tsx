import BoatGlyph from "@/components/boat-glyph";

type FleetLoadingProps = {
  compact?: boolean;
};

const bootLines = [
  { label: "provisioning fleet ledger", value: "active" },
  { label: "binding quota envelope", value: "armed" },
  { label: "reconciling machine wake", value: "sync" },
  { label: "sealing audit receipt", value: "ready" },
];

const fleetLoadingCss = `
.fleet-loading {
  --fl-ink: #020817;
  --fl-panel: #04101f;
  --fl-line: #17466f;
  --fl-line-soft: #0e2c49;
  --fl-blue: #006bff;
  --fl-blue-soft: #70b7ff;
  --fl-white: #f4f8ff;
  --fl-muted: #8aa8c9;
  --fl-dim: #547291;
  --fl-sans: var(--font-geist-sans, var(--font-inter-next, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif));
  --fl-mono: var(--font-geist-mono, var(--font-mono-next, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace));
  position: relative;
  display: flex;
  width: 100%;
  height: 100vh;
  height: 100dvh;
  min-height: 600px;
  padding: 20px;
  overflow: hidden;
  box-sizing: border-box;
  background: var(--fl-ink);
  color: var(--fl-white);
  font-family: var(--fl-sans);
}

.fleet-loading--compact {
  height: 320px;
  min-height: 320px;
  padding: 0;
}

.fleet-loading__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}

.fleet-loading .fl-frame {
  position: relative;
  display: grid;
  grid-template-columns: minmax(360px, 500px) minmax(280px, 1fr);
  gap: clamp(24px, 4vw, 64px);
  align-items: center;
  flex: 1;
  min-width: 0;
  min-height: 0;
  padding: clamp(70px, 9vh, 96px) clamp(24px, 4vw, 56px) clamp(56px, 8vh, 84px);
  overflow: hidden;
  box-sizing: border-box;
  border: 1px solid rgba(112, 183, 255, 0.24);
  border-radius: 28px;
  background: var(--fl-panel);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.045), 0 24px 80px rgba(0, 0, 0, 0.36);
}

.fleet-loading .fl-grid,
.fleet-loading .fl-scanlines,
.fleet-loading .fl-waves {
  position: absolute;
  inset: 0;
  width: 100%;
  pointer-events: none;
}

.fleet-loading .fl-grid {
  height: 100%;
  z-index: 0;
}

.fleet-loading .fl-scanlines {
  height: 100%;
  z-index: 5;
  opacity: 0.52;
}

.fleet-loading .fl-waves {
  top: auto;
  height: 150px;
  z-index: 1;
}

.fleet-loading .fl-header {
  position: absolute;
  z-index: 4;
  top: 26px;
  left: 32px;
  right: 32px;
  display: flex;
  align-items: center;
  gap: 13px;
  font-family: var(--fl-mono);
}

.fleet-loading .fl-brand-mark {
  display: grid;
  width: 42px;
  height: 42px;
  place-items: center;
  border: 1px solid rgba(112, 183, 255, 0.36);
  border-radius: 13px;
  background: rgba(4, 16, 31, 0.8);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.22);
}

.fleet-loading .fl-brand {
  color: var(--fl-white);
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.28em;
}

.fleet-loading .fl-kicker {
  margin-top: 4px;
  color: var(--fl-dim);
  font-size: 9px;
  letter-spacing: 0.18em;
}

.fleet-loading .fl-boot-state {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-left: auto;
  color: var(--fl-blue-soft);
  font-size: 10px;
  letter-spacing: 0.18em;
}

.fleet-loading .fl-boot-dot,
.fleet-loading .fl-status-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: var(--fl-blue);
  box-shadow: 0 0 16px rgba(0, 107, 255, 0.7);
  animation: fl-pulse 1.7s ease-in-out infinite;
}

.fleet-loading .fl-terminal {
  position: relative;
  z-index: 3;
  justify-self: end;
  display: flex;
  width: 100%;
  max-width: 510px;
  flex-direction: column;
  min-height: 438px;
  padding: 0 22px 18px;
  overflow: hidden;
  box-sizing: border-box;
  border: 1px solid rgba(112, 183, 255, 0.28);
  border-radius: 24px;
  background: rgba(3, 12, 25, 0.95);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.045), 0 26px 74px rgba(0, 0, 0, 0.34);
  font-family: var(--fl-mono);
}

.fleet-loading .fl-terminal-top {
  display: flex;
  align-items: center;
  height: 54px;
  gap: 10px;
  border-bottom: 1px solid rgba(112, 183, 255, 0.14);
  color: var(--fl-muted);
  font-size: 11px;
  letter-spacing: 0.04em;
}

.fleet-loading .fl-window-dots {
  display: flex;
  gap: 6px;
  margin-right: 3px;
}

.fleet-loading .fl-window-dots span {
  width: 7px;
  height: 7px;
  border-radius: 2px;
  background: var(--fl-line);
}

.fleet-loading .fl-window-dots span:nth-child(2) {
  background: var(--fl-blue);
  opacity: 0.72;
}

.fleet-loading .fl-window-dots span:nth-child(3) {
  background: var(--fl-blue-soft);
  opacity: 0.48;
}

.fleet-loading .fl-terminal-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fleet-loading .fl-terminal-boot {
  margin-left: auto;
  color: var(--fl-dim);
  font-size: 9px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.fleet-loading .fl-hero {
  position: relative;
  display: flex;
  height: 164px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.fleet-loading .fl-hero-ring {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 128px;
  height: 128px;
  border: 1px solid rgba(0, 107, 255, 0.24);
  border-radius: 999px;
  transform: translate(-50%, -50%);
}

.fleet-loading .fl-hero-ring:nth-child(2) {
  width: 190px;
  height: 190px;
  opacity: 0.48;
}

.fleet-loading .fl-hero-ring:nth-child(3) {
  width: 238px;
  height: 238px;
  opacity: 0.22;
  animation: fl-ring-ping 3.8s ease-out infinite;
}

.fleet-loading .fl-hero-boat {
  position: relative;
  z-index: 1;
  margin: 0;
  color: var(--fl-white);
  font-family: var(--fl-mono);
  font-size: 17px;
  line-height: 1.14;
  text-shadow: 1px 1px 0 rgba(0, 107, 255, 0.42), 0 0 22px rgba(0, 107, 255, 0.24);
  animation: fl-hero-float 6s ease-in-out infinite;
}

.fleet-loading .fl-hero-wake {
  position: relative;
  z-index: 1;
  margin: 5px 0 0;
  color: var(--fl-blue-soft);
  font-family: var(--fl-mono);
  font-size: 11px;
  letter-spacing: 0.18em;
  line-height: 1;
  opacity: 0.7;
  animation: fl-wake-slide 4.8s ease-in-out infinite;
}

.fleet-loading .fl-scanbeam {
  position: absolute;
  z-index: 2;
  top: 56px;
  left: 0;
  width: 100%;
  height: 2px;
  background: var(--fl-blue);
  opacity: 0;
  box-shadow: 0 0 18px rgba(0, 107, 255, 0.52);
  animation: fl-scanbeam 4.6s cubic-bezier(0.45, 0, 0.2, 1) infinite;
  pointer-events: none;
}

.fleet-loading .fl-command {
  display: flex;
  gap: 8px;
  padding: 12px 0 8px;
  border-top: 1px solid rgba(112, 183, 255, 0.13);
  color: rgba(244, 248, 255, 0.82);
  font-size: 12px;
}

.fleet-loading .fl-command span:first-child {
  color: var(--fl-blue-soft);
}

.fleet-loading .fl-status-list {
  padding: 2px 0 9px;
}

.fleet-loading .fl-status-row {
  display: grid;
  grid-template-columns: 15px minmax(0, 1fr) auto;
  align-items: center;
  min-height: 28px;
  color: var(--fl-muted);
  font-size: 12px;
  letter-spacing: 0.01em;
  opacity: 0;
  transform: translateY(4px);
  animation: fl-row-in 0.5s cubic-bezier(0.2, 0.8, 0.2, 1) forwards;
}

.fleet-loading .fl-status-row:nth-child(1) {
  animation-delay: 0.12s;
}

.fleet-loading .fl-status-row:nth-child(2) {
  animation-delay: 0.26s;
}

.fleet-loading .fl-status-row:nth-child(3) {
  animation-delay: 0.4s;
}

.fleet-loading .fl-status-row:nth-child(4) {
  animation-delay: 0.54s;
}

.fleet-loading .fl-status-row:nth-child(2) .fl-status-dot {
  animation-delay: -0.4s;
}

.fleet-loading .fl-status-row:nth-child(3) .fl-status-dot {
  animation-delay: -0.8s;
}

.fleet-loading .fl-status-row:nth-child(4) .fl-status-dot {
  animation-delay: -1.2s;
}

.fleet-loading .fl-status-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fleet-loading .fl-status-value {
  color: var(--fl-blue-soft);
  font-size: 10px;
  letter-spacing: 0.15em;
  text-transform: uppercase;
}

.fleet-loading .fl-progress {
  position: relative;
  height: 5px;
  margin: 3px 0 12px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--fl-line-soft);
}

.fleet-loading .fl-progress span {
  position: absolute;
  top: 0;
  left: 0;
  width: 72px;
  height: 100%;
  border-radius: inherit;
  background: var(--fl-blue);
  box-shadow: 0 0 18px rgba(0, 107, 255, 0.62);
  animation: fl-progress-scan 2.25s ease-in-out infinite alternate;
}

.fleet-loading .fl-terminal-footer {
  color: var(--fl-dim);
  font-size: 10px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.fleet-loading .fl-radar-zone {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-width: 0;
  min-height: 430px;
  align-self: center;
}

.fleet-loading .fl-radar {
  display: block;
  width: min(100%, 486px);
  height: auto;
  overflow: visible;
}

.fleet-loading .fl-radar text {
  font-family: var(--fl-mono);
}

.fleet-loading .fl-radar-rotor {
  transform-box: fill-box;
  transform-origin: center;
  animation: fl-radar-sweep 4.8s linear infinite;
  will-change: transform;
}

.fleet-loading .fl-radar-dash {
  animation: fl-radar-dash 12s linear infinite;
}

.fleet-loading .fl-radar-ping {
  transform-box: fill-box;
  transform-origin: center;
  animation: fl-contact-ping 3.1s ease-out infinite;
}

.fleet-loading .fl-radar-ping-two {
  animation-delay: -1.4s;
}

.fleet-loading .fl-radar-ping-three {
  animation-delay: -2.2s;
}

.fleet-loading .fl-radar-blip {
  transform-box: fill-box;
  transform-origin: center;
  animation: fl-pulse 2.4s ease-in-out infinite;
}

.fleet-loading .fl-mini-boat {
  position: absolute;
  z-index: 3;
  margin: 0;
  color: rgba(137, 190, 255, 0.74);
  font-family: var(--fl-mono);
  font-size: 11px;
  line-height: 1.05;
  text-shadow: 0 0 14px rgba(0, 107, 255, 0.25);
  white-space: pre;
  pointer-events: none;
  animation: fl-drift-a 8s ease-in-out infinite;
}

.fleet-loading .fl-mini-boat-one {
  top: 14%;
  left: 5%;
  opacity: 0.58;
}

.fleet-loading .fl-mini-boat-two {
  right: 3%;
  bottom: 18%;
  font-size: 9px;
  opacity: 0.48;
  animation-name: fl-drift-b;
  animation-duration: 9.5s;
  animation-delay: -2.5s;
}

.fleet-loading .fl-mini-boat-three {
  right: 18%;
  top: 6%;
  font-size: 8px;
  opacity: 0.42;
  animation-name: fl-drift-c;
  animation-duration: 10.5s;
  animation-delay: -4s;
}

.fleet-loading .fl-line-boat {
  position: absolute;
  z-index: 4;
  height: auto;
  overflow: visible;
  pointer-events: none;
  animation: fl-line-drift 8.8s ease-in-out infinite;
}

.fleet-loading .fl-line-boat-one {
  right: 13%;
  bottom: 9%;
}

.fleet-loading .fl-line-boat-two {
  top: 29%;
  left: 0;
  opacity: 0.54;
  animation-duration: 10.4s;
  animation-delay: -3.2s;
}

.fleet-loading .fl-corner {
  position: absolute;
  z-index: 6;
  width: 28px;
  height: 28px;
  pointer-events: none;
}

.fleet-loading .fl-corner-tl {
  top: 16px;
  left: 16px;
  border-top: 1px solid var(--fl-blue-soft);
  border-left: 1px solid var(--fl-blue-soft);
}

.fleet-loading .fl-corner-tr {
  top: 16px;
  right: 16px;
  border-top: 1px solid var(--fl-blue-soft);
  border-right: 1px solid var(--fl-blue-soft);
}

.fleet-loading .fl-corner-bl {
  bottom: 16px;
  left: 16px;
  border-bottom: 1px solid var(--fl-blue-soft);
  border-left: 1px solid var(--fl-blue-soft);
}

.fleet-loading .fl-corner-br {
  right: 16px;
  bottom: 16px;
  border-right: 1px solid var(--fl-blue-soft);
  border-bottom: 1px solid var(--fl-blue-soft);
}

.fleet-loading .fl-meta {
  position: absolute;
  z-index: 4;
  bottom: 24px;
  color: rgba(84, 114, 145, 0.86);
  font-family: var(--fl-mono);
  font-size: 9px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  pointer-events: none;
}

.fleet-loading .fl-meta-left {
  left: 34px;
}

.fleet-loading .fl-meta-right {
  right: 34px;
}

.fleet-loading .fl-wave-one {
  animation: fl-wave-one 7s linear infinite;
}

.fleet-loading .fl-wave-two {
  animation: fl-wave-two 10s linear infinite;
}

.fleet-loading .fl-wave-three {
  animation: fl-wave-three 12s linear infinite;
}

.fleet-loading .fl-wave-four {
  animation: fl-wave-four 8.5s linear infinite;
}

@keyframes fl-row-in {
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes fl-pulse {
  0%, 100% {
    opacity: 0.42;
    transform: scale(0.82);
  }
  50% {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes fl-hero-float {
  0%, 100% {
    transform: translate3d(0, 0, 0) rotate(-0.25deg);
  }
  50% {
    transform: translate3d(7px, -4px, 0) rotate(0.45deg);
  }
}

@keyframes fl-wake-slide {
  0%, 100% {
    opacity: 0.42;
    transform: translateX(0);
  }
  50% {
    opacity: 0.86;
    transform: translateX(-18px);
  }
}

@keyframes fl-ring-ping {
  0% {
    opacity: 0.28;
    transform: translate(-50%, -50%) scale(0.76);
  }
  100% {
    opacity: 0;
    transform: translate(-50%, -50%) scale(1.28);
  }
}

@keyframes fl-scanbeam {
  0% {
    opacity: 0;
    transform: translateY(0);
  }
  9% {
    opacity: 0.22;
  }
  58% {
    opacity: 0.12;
  }
  100% {
    opacity: 0;
    transform: translateY(360px);
  }
}

@keyframes fl-progress-scan {
  0% {
    left: 0;
    opacity: 0.46;
  }
  45% {
    opacity: 1;
  }
  100% {
    left: calc(100% - 72px);
    opacity: 0.56;
  }
}

@keyframes fl-radar-sweep {
  to {
    transform: rotate(360deg);
  }
}

@keyframes fl-radar-dash {
  to {
    stroke-dashoffset: -156;
  }
}

@keyframes fl-contact-ping {
  0% {
    opacity: 0.58;
    transform: scale(0.28);
  }
  72% {
    opacity: 0.15;
  }
  100% {
    opacity: 0;
    transform: scale(2.2);
  }
}

@keyframes fl-drift-a {
  0%, 100% {
    transform: translate3d(0, 0, 0);
  }
  50% {
    transform: translate3d(12px, -5px, 0);
  }
}

@keyframes fl-drift-b {
  0%, 100% {
    transform: translate3d(0, 0, 0);
  }
  50% {
    transform: translate3d(-14px, 4px, 0);
  }
}

@keyframes fl-drift-c {
  0%, 100% {
    transform: translate3d(0, 0, 0);
  }
  50% {
    transform: translate3d(9px, 5px, 0);
  }
}

@keyframes fl-line-drift {
  0%, 100% {
    transform: translate3d(0, 0, 0) rotate(-0.5deg);
  }
  50% {
    transform: translate3d(15px, -6px, 0) rotate(0.7deg);
  }
}

@keyframes fl-wave-one {
  to {
    transform: translateX(-96px);
  }
}

@keyframes fl-wave-two {
  to {
    transform: translateX(-128px);
  }
}

@keyframes fl-wave-three {
  from {
    transform: translateX(-96px);
  }
  to {
    transform: translateX(0);
  }
}

@keyframes fl-wave-four {
  to {
    transform: translateX(-144px);
  }
}

.fleet-loading--compact .fl-frame {
  grid-template-columns: minmax(250px, 1.18fr) minmax(150px, 0.82fr);
  gap: 14px;
  padding: 14px 16px;
  border-radius: 20px;
}

.fleet-loading--compact .fl-header,
.fleet-loading--compact .fl-meta {
  display: none;
}

.fleet-loading--compact .fl-terminal {
  justify-self: stretch;
  align-self: stretch;
  height: auto;
  min-height: 0;
  max-width: none;
  padding: 0 14px 12px;
  border-radius: 16px;
}

.fleet-loading--compact .fl-terminal-top {
  height: 38px;
  font-size: 10px;
}

.fleet-loading--compact .fl-terminal-boot,
.fleet-loading--compact .fl-hero-wake,
.fleet-loading--compact .fl-terminal-footer {
  display: none;
}

.fleet-loading--compact .fl-hero {
  height: 96px;
}

.fleet-loading--compact .fl-hero-ring {
  width: 76px;
  height: 76px;
}

.fleet-loading--compact .fl-hero-ring:nth-child(2) {
  width: 112px;
  height: 112px;
}

.fleet-loading--compact .fl-hero-ring:nth-child(3) {
  width: 142px;
  height: 142px;
}

.fleet-loading--compact .fl-hero-boat {
  font-size: 12px;
  line-height: 1.06;
}

.fleet-loading--compact .fl-command {
  padding: 7px 0 4px;
  font-size: 10px;
}

.fleet-loading--compact .fl-status-row {
  min-height: 21px;
  font-size: 10px;
}

.fleet-loading--compact .fl-status-value {
  font-size: 8px;
}

.fleet-loading--compact .fl-status-list {
  padding-bottom: 4px;
}

.fleet-loading--compact .fl-progress {
  margin-top: auto;
  margin-bottom: 0;
}

.fleet-loading--compact .fl-radar-zone {
  align-self: stretch;
  min-height: 0;
  height: auto;
}

.fleet-loading--compact .fl-radar {
  width: min(100%, 248px);
}

.fleet-loading--compact .fl-radar-label {
  display: none;
}

.fleet-loading--compact .fl-mini-boat {
  font-size: 7px;
}

.fleet-loading--compact .fl-mini-boat-one {
  top: 4%;
  left: 0;
}

.fleet-loading--compact .fl-mini-boat-two {
  right: 0;
  bottom: 4%;
}

.fleet-loading--compact .fl-mini-boat-three,
.fleet-loading--compact .fl-line-boat-two {
  display: none;
}

.fleet-loading--compact .fl-line-boat-one {
  right: 3%;
  bottom: 3%;
}

.fleet-loading--compact .fl-corner {
  width: 18px;
  height: 18px;
}

.fleet-loading--compact .fl-corner-tl {
  top: 9px;
  left: 9px;
}

.fleet-loading--compact .fl-corner-tr {
  top: 9px;
  right: 9px;
}

.fleet-loading--compact .fl-corner-bl {
  bottom: 9px;
  left: 9px;
}

.fleet-loading--compact .fl-corner-br {
  right: 9px;
  bottom: 9px;
}

.fleet-loading--compact .fl-waves {
  height: 74px;
}

@media (max-width: 860px) {
  .fleet-loading {
    min-height: 560px;
    padding: 12px;
  }

  .fleet-loading .fl-frame {
    grid-template-columns: minmax(0, 1fr);
    padding: 72px 16px 40px;
  }

  .fleet-loading .fl-terminal {
    justify-self: stretch;
    max-width: none;
  }

  .fleet-loading .fl-radar-zone {
    position: absolute;
    inset: 90px -12% 42px 18%;
    z-index: 1;
    min-height: 0;
    opacity: 0.24;
    pointer-events: none;
  }

  .fleet-loading .fl-radar {
    width: min(100%, 420px);
  }

  .fleet-loading .fl-mini-boat-three,
  .fleet-loading .fl-line-boat-two {
    display: none;
  }

  .fleet-loading .fl-header {
    top: 20px;
    left: 20px;
    right: 20px;
  }

  .fleet-loading .fl-kicker,
  .fleet-loading .fl-meta-right {
    display: none;
  }
}

@media (max-width: 860px) {
  .fleet-loading--compact {
    height: 320px;
    min-height: 320px;
    padding: 0;
  }

  .fleet-loading--compact .fl-frame {
    grid-template-columns: minmax(0, 1fr);
    padding: 12px;
  }

  .fleet-loading--compact .fl-radar-zone {
    inset: 10px -20% 10px 34%;
    opacity: 0.2;
  }
}

@media (max-width: 520px) {
  .fleet-loading .fl-header {
    gap: 10px;
  }

  .fleet-loading .fl-boot-state {
    gap: 0;
    font-size: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .fleet-loading *,
  .fleet-loading *::before,
  .fleet-loading *::after {
    scroll-behavior: auto !important;
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
  }
}
`;

function wavePath(y: number, amplitude: number, wavelength: number) {
  const half = wavelength / 2;
  const start = -wavelength;
  const end = 1200 + wavelength;
  let path = `M ${start} ${y}`;
  let direction = -1;

  for (let x = start; x < end; x += half) {
    path += ` Q ${x + half / 2} ${y + amplitude * direction} ${x + half} ${y}`;
    direction *= -1;
  }

  return path;
}

export default function FleetLoading({ compact = false }: FleetLoadingProps) {
  const rootClassName = compact ? "fleet-loading fleet-loading--compact" : "fleet-loading";

  return (
    <div className={rootClassName} role="status" aria-live="polite">
      <style href="fleetguard-fleet-loading" precedence="component">{fleetLoadingCss}</style>
      <span className="fleet-loading__sr">FleetGuard is loading. Provisioning fleet ledger.</span>
      <div className="fl-frame" aria-hidden="true">
        <Grid />
        <Scanlines />
        <WaveLines />

        {compact ? null : (
          <header className="fl-header">
            <div className="fl-brand-mark">
              <svg width="27" height="27" viewBox="0 0 44 44" fill="none">
                <path d="M7 29H37L32 36H12L7 29Z" stroke="#70b7ff" strokeWidth="1.7" strokeLinejoin="round" />
                <path d="M22 27V7" stroke="#f4f8ff" strokeWidth="1.7" strokeLinecap="round" />
                <path d="M24 10L24 25L35 25L24 10Z" stroke="#f4f8ff" strokeWidth="1.5" strokeLinejoin="round" />
                <path d="M20 14L20 25L11 25L20 14Z" stroke="#006bff" strokeWidth="1.5" strokeLinejoin="round" />
                <path d="M5 40C10 37.5 14 42 19 39.5C24 37 28 42 33 39.5C35.5 38.3 37.5 38.7 39 40" stroke="#006bff" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            </div>
            <div>
              <div className="fl-brand">FLEETGUARD</div>
              <div className="fl-kicker">UNOFFICIAL BOAT CONTROL-PLANE DEMO</div>
            </div>
            <div className="fl-boot-state">
              <span className="fl-boot-dot" />
              CONTROL PLANE BOOT
            </div>
          </header>
        )}

        <section className="fl-terminal">
          <div className="fl-terminal-top">
            <div className="fl-window-dots">
              <span />
              <span />
              <span />
            </div>
            <span className="fl-terminal-title">fleetguard@boatctl ~ %</span>
            {compact ? null : <span className="fl-terminal-boot">boot / 00</span>}
          </div>

          <div className="fl-hero">
            <span className="fl-hero-ring" />
            <span className="fl-hero-ring" />
            <span className="fl-hero-ring" />
            <BoatGlyph size={6} pixel={compact ? 4 : 6} className="fl-hero-boat" />
            {compact ? null : <pre className="fl-hero-wake">~ ~~~~ ~ ~~~~~~ ~ ~~~~ ~</pre>}
          </div>

          <div className="fl-command">
            <span>$</span>
            <span>fleetguard boot --ledger-first</span>
          </div>

          <div className="fl-status-list">
            {bootLines.map((line) => (
              <div className="fl-status-row" key={line.label}>
                <span className="fl-status-dot" />
                <span className="fl-status-label">{line.label}</span>
                <span className="fl-status-value">{line.value}</span>
              </div>
            ))}
          </div>

          <div className="fl-progress">
            <span />
          </div>
          {compact ? null : <div className="fl-terminal-footer">provider: detecting · blast radius capped · in-memory audit ledger</div>}
          <span className="fl-scanbeam" />
        </section>

        <section className="fl-radar-zone">
          <Radar />
          <BoatGlyph size={3} pixel={3} tone="soft" className="fl-mini-boat fl-mini-boat-one" />
          <BoatGlyph size={2} pixel={3} tone="soft" className="fl-mini-boat fl-mini-boat-two" />
          {compact ? null : <BoatGlyph size={3} pixel={2} tone="faint" className="fl-mini-boat fl-mini-boat-three" />}
          <BoatGlyph size={5} pixel={compact ? 3 : 5} tone="soft" className="fl-line-boat fl-line-boat-one" />
          {compact ? null : <BoatGlyph size={4} pixel={4} tone="faint" className="fl-line-boat fl-line-boat-two" />}
        </section>

        <span className="fl-corner fl-corner-tl" />
        <span className="fl-corner fl-corner-tr" />
        <span className="fl-corner fl-corner-bl" />
        <span className="fl-corner fl-corner-br" />
        {compact ? null : (
          <>
            <div className="fl-meta fl-meta-left">ocean/grid 042 · ledger mode</div>
            <div className="fl-meta fl-meta-right">unofficial boat control-plane demo</div>
          </>
        )}
      </div>
    </div>
  );
}

function Grid() {
  const verticals = Array.from({ length: 25 }, (_, index) => 40 + index * 48);
  const horizontals = Array.from({ length: 14 }, (_, index) => 72 + index * 48);

  return (
    <svg className="fl-grid" viewBox="0 0 1200 720" preserveAspectRatio="none">
      <rect width="1200" height="720" fill="#020817" />
      <circle cx="934" cy="274" r="292" fill="#006bff" opacity="0.022" />
      <circle cx="934" cy="274" r="190" fill="#006bff" opacity="0.026" />
      <circle cx="934" cy="274" r="96" fill="#006bff" opacity="0.032" />
      <circle cx="300" cy="340" r="230" fill="#70b7ff" opacity="0.014" />
      <g stroke="#0e345c" strokeWidth="1" opacity="0.58">
        {verticals.map((x) => (
          <line key={`v-${x}`} x1={x} y1="42" x2={x} y2="678" vectorEffect="non-scaling-stroke" />
        ))}
        {horizontals.map((y) => (
          <line key={`h-${y}`} x1="40" y1={y} x2="1160" y2={y} vectorEffect="non-scaling-stroke" />
        ))}
      </g>
      <g fill="none" stroke="#164a7a" strokeLinecap="round">
        <path d="M-20 502C164 476 292 532 486 506C680 480 794 526 968 501C1064 488 1132 493 1220 510" strokeWidth="1.2" opacity="0.32" />
        <path d="M-20 548C132 526 294 568 456 546C618 524 742 566 916 542C1038 525 1128 534 1220 552" strokeWidth="1" opacity="0.24" />
        <path d="M-20 592C150 572 282 612 456 590C630 568 770 610 944 588C1056 574 1138 581 1220 596" strokeWidth="1" opacity="0.18" />
      </g>
    </svg>
  );
}

function Scanlines() {
  const lines = Array.from({ length: 77 }, (_, index) => 28 + index * 9);

  return (
    <svg className="fl-scanlines" viewBox="0 0 1200 720" preserveAspectRatio="none">
      <g stroke="#ffffff" strokeWidth="1" opacity="0.026">
        {lines.map((y) => (
          <line key={y} x1="0" y1={y} x2="1200" y2={y} vectorEffect="non-scaling-stroke" />
        ))}
      </g>
    </svg>
  );
}

function WaveLines() {
  return (
    <svg className="fl-waves" viewBox="0 0 1200 160" preserveAspectRatio="none">
      <g fill="none" strokeLinecap="round">
        <path className="fl-wave-one" d={wavePath(34, 5, 96)} stroke="#0f5a97" strokeWidth="1.5" opacity="0.58" vectorEffect="non-scaling-stroke" />
        <path className="fl-wave-two" d={wavePath(66, 7, 128)} stroke="#006bff" strokeWidth="1.2" opacity="0.42" vectorEffect="non-scaling-stroke" />
        <path className="fl-wave-three" d={wavePath(98, 5, 96)} stroke="#70b7ff" strokeWidth="1" opacity="0.25" vectorEffect="non-scaling-stroke" />
        <path className="fl-wave-four" d={wavePath(130, 8, 144)} stroke="#0e345c" strokeWidth="1.7" opacity="0.5" vectorEffect="non-scaling-stroke" />
      </g>
    </svg>
  );
}

function Radar() {
  const round = (value: number) => Math.round(value * 100) / 100;
  const ticks = Array.from({ length: 48 }, (_, index) => {
    const angle = (index / 48) * Math.PI * 2;
    const inner = index % 4 === 0 ? 190 : 199;
    const outer = 210;

    return {
      key: index,
      x1: round(240 + Math.cos(angle) * inner),
      y1: round(240 + Math.sin(angle) * inner),
      x2: round(240 + Math.cos(angle) * outer),
      y2: round(240 + Math.sin(angle) * outer),
      major: index % 4 === 0,
    };
  });

  return (
    <svg className="fl-radar" viewBox="0 0 480 480">
      <circle cx="240" cy="240" r="226" fill="#041322" opacity="0.86" stroke="#17466f" strokeWidth="1.4" />
      <circle cx="240" cy="240" r="214" fill="none" stroke="#006bff" strokeWidth="1" opacity="0.16" />

      <g transform="translate(240 240)">
        <g className="fl-radar-rotor">
          <circle r="211" fill="none" opacity="0" />
          <path d="M-72 204L72 -204" fill="none" stroke="transparent" />
          <path d="M0 0L0 -204A204 204 0 0 1 72 -191Z" fill="#006bff" opacity="0.16" />
          <path d="M0 0L0 -204" stroke="#70b7ff" strokeWidth="2.4" strokeLinecap="round" opacity="0.9" />
        </g>
      </g>

      <g fill="none" stroke="#17466f">
        <circle cx="240" cy="240" r="168" strokeWidth="1" opacity="0.72" />
        <circle cx="240" cy="240" r="126" strokeWidth="1" opacity="0.62" />
        <circle cx="240" cy="240" r="84" strokeWidth="1" opacity="0.52" />
        <circle cx="240" cy="240" r="42" strokeWidth="1" opacity="0.46" />
        <line x1="30" y1="240" x2="450" y2="240" strokeWidth="1" opacity="0.4" />
        <line x1="240" y1="30" x2="240" y2="450" strokeWidth="1" opacity="0.4" />
      </g>

      <circle className="fl-radar-dash" cx="240" cy="240" r="181" fill="none" stroke="#70b7ff" strokeWidth="1.2" strokeDasharray="3 10" opacity="0.52" />

      <g strokeLinecap="round">
        {ticks.map((tick) => (
          <line key={tick.key} x1={tick.x1} y1={tick.y1} x2={tick.x2} y2={tick.y2} stroke={tick.major ? "#70b7ff" : "#17466f"} strokeWidth={tick.major ? 1.5 : 1} opacity={tick.major ? 0.64 : 0.5} />
        ))}
      </g>

      <g transform="translate(159 186)">
        <circle className="fl-radar-ping" r="13" fill="none" stroke="#006bff" strokeWidth="1.4" />
        <circle className="fl-radar-blip" r="4" fill="#70b7ff" />
      </g>
      <g transform="translate(319 294)">
        <circle className="fl-radar-ping fl-radar-ping-two" r="13" fill="none" stroke="#006bff" strokeWidth="1.4" />
        <circle className="fl-radar-blip" r="4" fill="#f4f8ff" opacity="0.9" />
      </g>
      <g transform="translate(292 156)">
        <circle className="fl-radar-ping fl-radar-ping-three" r="12" fill="none" stroke="#006bff" strokeWidth="1.2" />
        <circle className="fl-radar-blip" r="3.5" fill="#006bff" />
      </g>

      <circle cx="240" cy="240" r="7" fill="#006bff" opacity="0.95" />
      <circle cx="240" cy="240" r="15" fill="none" stroke="#70b7ff" strokeWidth="1" opacity="0.5" />

      <g fontFamily="var(--fl-mono)" fontSize="10" letterSpacing="1.6">
        <text className="fl-radar-label" x="240" y="24" textAnchor="middle" fill="#70b7ff">SONAR / FLEET WAKE</text>
        <text className="fl-radar-label" x="438" y="244" textAnchor="end" fill="#547291">RANGE 04</text>
        <text className="fl-radar-label" x="42" y="244" fill="#547291">12 KN</text>
        <text className="fl-radar-label" x="240" y="466" textAnchor="middle" fill="#547291">LEDGER LOCKED</text>
      </g>
    </svg>
  );
}
