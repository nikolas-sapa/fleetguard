#!/usr/bin/env node
import { boatMatrixFor } from "../lib/fleet/boat-matrices";

type SceneName = "quota" | "burst" | "kill" | "containment" | "ttl" | "recovery" | "offline" | "all";
type Cell = { ch: string; fg?: string; bg?: string };

const palette = {
  hull: "#006bff",
  sail: "#f4f8ff",
  sail2: "#8bc4ff",
  wave: "#006bff",
  cyan: "#59c2ff",
  dim: "#123f8f",
  text: "#d7e8ff",
  muted: "#5f8ed6",
  red: "#ff6b7a",
  redDim: "#8f2c3c",
  green: "#39d98a",
  amber: "#ffbd2e",
};
const reset = "\x1b[0m";
const hideCursor = "\x1b[?25l";
const showCursor = "\x1b[?25h";
const noColor = Boolean(process.env.NO_COLOR) || !process.stdout.isTTY;

function rgb(hex: string) {
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}
function fg(hex?: string) {
  if (!hex || noColor) return "";
  const [r, g, b] = rgb(hex);
  return `\x1b[38;2;${r};${g};${b}m`;
}
function optionNumber(name: string, fallback: number) {
  const prefix = `--${name}=`;
  const arg = process.argv.find((value) => value.startsWith(prefix));
  const parsed = arg ? Number(arg.slice(prefix.length)) : NaN;
  return Number.isFinite(parsed) ? parsed : fallback;
}
function optionScene(): SceneName {
  const arg = process.argv.find((value) => value.startsWith("--scene="));
  const value = arg?.slice(8) as SceneName | undefined;
  const valid: SceneName[] = ["quota", "burst", "kill", "containment", "ttl", "recovery", "offline", "all"];
  return value && valid.includes(value) ? value : "all";
}

if (process.stdout.isTTY) {
  const columns = process.stdout.columns ?? 0;
  const rows = process.stdout.rows ?? 0;
  if (columns < 80 || rows < 24) {
    process.stderr.write(`terminal too small: need at least 80x24, have ${columns}x${rows}\n`);
    process.exit(1);
  }
}
const width = Math.min(process.stdout.columns || 96, 108);
const height = 24;
const matrix = boatMatrixFor(6);
const boatH = matrix.length;
const boatW = Math.max(...matrix.map((row) => row.length));
const noMotion = process.argv.includes("--no-motion") || process.env.FLEETGUARD_NO_MOTION === "1";
const once = process.argv.includes("--once") || noMotion || process.env.CI === "true" || !process.stdout.isTTY;
const loop = process.argv.includes("--loop");
const durationSeconds = optionNumber("duration", 6);
const frameMs = 100;
const scene = optionScene();

function blank() {
  return Array.from({ length: height }, () => Array.from({ length: width }, () => ({ ch: " " }) as Cell));
}
function set(grid: Cell[][], x: number, y: number, ch: string, color?: string) {
  if (x >= 0 && x < width && y >= 0 && y < height) grid[y][x] = { ch, fg: color };
}
function text(grid: Cell[][], x: number, y: number, value: string, color = palette.text) {
  [...value].forEach((ch, index) => set(grid, x + index, y, ch, color));
}
function line(grid: Cell[][], x1: number, x2: number, y: number, ch: string, color: string) {
  for (let x = x1; x <= x2; x += 1) set(grid, x, y, ch, color);
}
function box(grid: Cell[][], x: number, y: number, w: number, h: number, color: string, dashed = false) {
  for (let ix = 0; ix < w; ix += 1) {
    if (!dashed || ix % 2 === 0) {
      set(grid, x + ix, y, "─", color);
      set(grid, x + ix, y + h - 1, "─", color);
    }
  }
  for (let iy = 0; iy < h; iy += 1) {
    if (!dashed || iy % 2 === 0) {
      set(grid, x, y + iy, "│", color);
      set(grid, x + w - 1, y + iy, "│", color);
    }
  }
  set(grid, x, y, "┌", color); set(grid, x + w - 1, y, "┐", color);
  set(grid, x, y + h - 1, "└", color); set(grid, x + w - 1, y + h - 1, "┘", color);
}
type BoatTone = "normal" | "red" | "stopping" | "dim" | "ghost" | "unknown";

function drawBoat(grid: Cell[][], x: number, y: number, shape: string[], tone: BoatTone = "normal", flip = false) {
  const colors = tone === "red"
    ? { L: palette.red, R: palette.redDim, H: palette.red }
    : tone === "stopping"
      ? { L: palette.red, R: palette.redDim, H: palette.redDim }
      : tone === "dim"
        ? { L: palette.muted, R: palette.dim, H: palette.dim }
        : tone === "ghost"
          ? { L: palette.dim, R: palette.dim, H: palette.dim }
          : tone === "unknown"
            ? { L: palette.muted, R: palette.dim, H: palette.amber }
            : { L: palette.sail, R: palette.sail2, H: palette.hull };
  const glyph = tone === "red" ? "▓" : tone === "stopping" ? "▒" : tone === "dim" ? "░" : tone === "ghost" ? "·" : "█";
  const shapeWidth = Math.max(...shape.map((row) => row.length));
  shape.forEach((row, yy) => {
    [...row].forEach((value, xx) => {
      if (value !== "L" && value !== "R" && value !== "H") return;
      const dx = flip ? shapeWidth - 1 - xx : xx;
      set(grid, x + dx, y + yy, glyph, colors[value]);
    });
  });
}
function boat(grid: Cell[][], x: number, y: number, tone: BoatTone = "normal", flip = false) {
  drawBoat(grid, x, y, matrix, tone, flip);
}
function waves(grid: Cell[][], frame: number, top = 19) {
  const waveFrame = Math.floor(frame / 2);
  for (let row = 0; row < 3; row += 1) {
    for (let x = 0; x < width; x += 1) {
      const energy = Math.sin((x + waveFrame * (1 + row * 0.3)) / (6 + row)) + Math.sin((x - waveFrame * 1.7) / 3.2) * 0.35;
      if (energy > 0.85 && grid[top + row]?.[x]?.ch === " ") set(grid, x, top + row, row === 0 ? "≈" : "~", row === 0 ? palette.cyan : row === 1 ? palette.wave : palette.dim);
    }
  }
}
function header(grid: Cell[][], title: string, detail: string, stateColor = palette.cyan) {
  text(grid, 2, 0, "FLEETGUARD · MOCK INCIDENT REPLAY · NO PROVIDER CALLS", palette.muted);
  text(grid, 2, 1, title.toUpperCase(), stateColor);
  text(grid, 2, 2, detail, palette.text);
  line(grid, 0, width - 1, 3, "─", palette.dim);
}
function footer(grid: Cell[][], note: string) {
  line(grid, 0, width - 1, height - 2, "─", palette.dim);
  text(grid, 2, height - 1, ` ${note} · mock visual · evidence /api/state + tests `, palette.muted);
}
function renderQuota(frame: number) {
  const g = blank();
  header(g, "quota gate", "requests enter one at a time; the harbor never overfills", palette.green);
  waves(g, frame);
  const gateX = Math.floor(width * 0.48);
  box(g, gateX - 3, 7, 7, 9, palette.cyan);
  text(g, gateX - 6, 5, "ADMISSION", palette.cyan);
  const slots = [[gateX + 10, 6], [gateX + 26, 6], [gateX + 10, 13], [gateX + 26, 13]];
  const harborShape = boatMatrixFor(3);
  const active = Math.min(4, Math.floor(frame / 12));
  slots.forEach(([x, y], i) => {
    box(g, x - 2, y - 1, 14, 7, palette.dim);
    if (i < active) drawBoat(g, x, y, harborShape, "normal");
  });
  for (let i = 0; i < 8; i += 1) set(g, 4 + i * 2, 15, "·", palette.amber);
  if (active < 4) {
    const step = frame % 12;
    const x = Math.round(3 + (gateX - 8) * Math.min(1, step / 8));
    set(g, x, 11, "•", palette.amber);
  } else {
    text(g, 5, 16, "harbor full · requests wait", palette.amber);
  }
  text(g, 5, 4, `queued requests paced by rolling create budget · active ${active}/4`, palette.text);
  footer(g, "quota gate experiment");
  return g;
}
function renderBurst(frame: number) {
  const g = blank();
  header(g, "failure burst", "explanatory ramp · the mock incident submits 96 machines at once", palette.red);
  waves(g, frame);
  const progress = Math.min(1, frame / 59);
  const count = Math.min(96, 1 + Math.floor(95 * progress ** 2.25));
  for (let i = 0; i < count; i += 1) {
    const col = i % 16;
    const row = Math.floor(i / 16);
    set(g, 5 + col * 2, 7 + row, i === count - 1 ? "◆" : "•", palette.red);
  }
  boat(g, width - boatW - 8, 7, count > 7 ? "red" : "normal");
  text(g, 5, 16, `requested ${count}/96 machines`, palette.red);
  text(g, 5, 17, "result · 7 admitted · 89 blocked", palette.text);
  text(g, 5, 18, "mock only · no real burst/load", palette.muted);
  footer(g, "failure burst experiment");
  return g;
}
function renderKill(frame: number) {
  const g = blank();
  const tripped = frame >= 18;
  header(g, "kill switch", tripped ? "admissions frozen; pending create requests blocked" : "admission velocity rising toward threshold", tripped ? palette.red : palette.amber);
  waves(g, frame);
  const gateX = Math.floor(width * 0.5);
  const motionFrame = tripped ? 18 : frame;
  const startX = 5;
  const endX = gateX + 8;
  const span = endX - startX + 1;
  for (let i = 0; i < 18; i += 1) {
    const x = startX + ((i * 2 + motionFrame * 1.5) % span);
    const column = Math.floor(x);
    const admitted = column > gateX + 2;
    set(g, column, 9 + (i % 5), admitted ? "○" : i === 17 ? "◆" : "•", admitted ? palette.cyan : tripped ? palette.red : palette.amber);
  }
  if (tripped) {
    box(g, gateX - 2, 5, 5, 12, palette.redDim);
    const closeSteps = Math.min(6, frame - 18 + 1);
    for (let step = 0; step < closeSteps; step += 1) {
      line(g, gateX - 1, gateX + 1, 5 + step, "█", palette.red);
      line(g, gateX - 1, gateX + 1, 16 - step, "█", palette.red);
    }
    text(g, gateX - 16, 4, "KILL SWITCH TRIPPED", palette.red);
  } else {
    box(g, gateX - 2, 5, 5, 12, palette.cyan);
    text(g, gateX - 12, 4, `velocity ${Math.min(7, Math.floor((frame * 7) / 18))}/7`, palette.amber);
  }
  boat(g, gateX + 13, 7, tripped ? "red" : "normal");
  text(g, 5, 18, tripped ? "rogue workers stopping · creates blocked" : "fleet still admitting", tripped ? palette.red : palette.text);
  footer(g, "kill switch experiment");
  return g;
}
function renderContainment(frame: number) {
  const g = blank();
  header(g, "containment", "admitted rogue allocations move toward stopping; new demand is blocked", palette.red);
  waves(g, frame);
  const penX = Math.floor(width * 0.52);
  box(g, penX, 5, 34, 13, palette.red, true);
  text(g, penX + 5, 4, frame >= 42 ? "STOPPED 7 · 4 SHOWN" : "STOPPING 7 · 4 SHOWN", palette.red);
  const rogueShape = boatMatrixFor(3);
  const rogueWidth = Math.max(...rogueShape.map((row) => row.length));
  for (let i = 0; i < 4; i += 1) {
    const column = i % 2;
    const row = Math.floor(i / 2);
    const startX = 5 + column * 13;
    const targetX = penX + 4 + column * (rogueWidth + 3);
    const t = Math.min(1, frame / 28);
    const eased = t * t * (3 - 2 * t);
    const x = Math.round(startX + (targetX - startX) * eased);
    const y = 7 + row * 5;
    const tone: BoatTone = frame < 28 ? "red" : frame < 42 ? "stopping" : "dim";
    drawBoat(g, x, y, rogueShape, tone);
    set(g, x + rogueWidth, y, "R", palette.red);
  }
  for (let i = 0; i < 16; i += 1) set(g, 5 + (i % 8) * 3, 17 + Math.floor(i / 8), "·", palette.amber);
  text(g, 5, 4, "89 blocked · rogue labels persist", palette.text);
  footer(g, "containment experiment");
  return g;
}
function renderTtl(frame: number) {
  const g = blank();
  header(g, "ttl cleanup", "expiry requests stop; provider confirmation writes the receipt", palette.cyan);
  waves(g, frame);
  const expiryFrame = 25;
  const confirmFrame = 44;
  const expired = frame >= expiryFrame;
  const confirmed = frame >= confirmFrame;
  const ttlPhase = Math.min(1, frame / expiryFrame);
  const boatX = 9;
  const boatY = 19 - boatH;
  const tone: BoatTone = confirmed ? "ghost" : expired ? "dim" : "normal";

  if (expired && !confirmed) {
    const cx = boatX + Math.floor(boatW / 2);
    const cy = boatY + Math.floor((boatH - 2) / 2);
    const radius = Math.max(1, Math.floor(((frame - expiryFrame) / (confirmFrame - expiryFrame)) * 7));
    for (let a = 0; a < 360; a += 45) {
      const x = cx + Math.round(Math.cos((a * Math.PI) / 180) * radius);
      const y = cy + Math.round(Math.sin((a * Math.PI) / 180) * radius * 0.45);
      if (g[y]?.[x]?.ch === " ") set(g, x, y, "·", palette.cyan);
    }
  }
  boat(g, boatX, boatY, tone);

  const ledgerW = 25;
  const ledgerX = width - ledgerW - 4;
  box(g, ledgerX, 5, ledgerW, 11, palette.dim);
  text(g, ledgerX + 2, 4, "EVENT LEDGER", palette.cyan);
  if (expired) text(g, ledgerX + 2, 7, "01 machine.ttl", palette.amber);
  if (confirmed) text(g, ledgerX + 2, 9, "02 machine.archived", palette.green);

  const laneY = boatY + Math.floor((boatH - 2) / 2);
  const startX = boatX + boatW + 2;
  const endX = ledgerX - 2;
  for (const [eventFrame, color] of [[expiryFrame, palette.amber], [confirmFrame, palette.green]] as const) {
    const progress = (frame - eventFrame) / 8;
    if (progress >= 0 && progress <= 1) {
      const x = Math.round(startX + (endX - startX) * progress);
      set(g, x, laneY, "◆", color);
      if (x - 2 > startX) set(g, x - 2, laneY, "·", color);
      if (x - 4 > startX) set(g, x - 4, laneY, "·", color);
    }
  }

  const status = !expired
    ? `ttl ${Math.floor(ttlPhase * 100)}% elapsed · worker running`
    : !confirmed
      ? "ttl expired · stop requested · provider confirmation pending"
      : "provider confirmed stopped · ledger receipt retained";
  text(g, 8, 18, status, confirmed ? palette.green : expired ? palette.amber : palette.text);
  footer(g, "ttl cleanup experiment");
  return g;
}
function renderRecovery(frame: number) {
  const g = blank();
  header(g, "recovery scan", "restart inventory finds orphans; stop requires provider confirmation", palette.cyan);
  waves(g, frame);
  const scanFrames = 24;
  const stopConfirmFrame = 44;
  const scanFrame = Math.min(frame, scanFrames);
  const found = frame >= scanFrames;
  const stopConfirmed = frame >= stopConfirmFrame;

  const orphanShape = boatMatrixFor(4);
  const orphanWidth = Math.max(...orphanShape.map((row) => row.length));
  const orphanX = width - orphanWidth - 12;
  const orphanY = 7;
  const cx = Math.floor(width * 0.38);
  const cy = 11;
  const scanRow = Math.max(0, Math.min(orphanShape.length - 1, cy - orphanY));
  const firstGlyph = Math.max(0, orphanShape[scanRow]?.search(/[LRH]/) ?? 0);
  const targetX = orphanX + firstGlyph;
  const targetRadius = Math.max(3, targetX - cx);
  const radius = 3 + (targetRadius - 3) * (scanFrame / scanFrames);

  if (frame < scanFrames + 4) {
    for (let a = 0; a < 360; a += 12) {
      const x = cx + Math.round(Math.cos((a * Math.PI) / 180) * radius);
      const y = cy + Math.round(Math.sin((a * Math.PI) / 180) * radius * 0.45);
      if (y >= 4 && y <= 17) set(g, x, y, "·", palette.dim);
    }
    if (!found) line(g, cx, Math.min(targetX, cx + Math.floor(radius)), cy, "─", palette.cyan);
  }

  if (!found) {
    if (frame % 8 < 4) set(g, targetX, cy, "·", palette.dim);
  } else {
    drawBoat(g, orphanX, orphanY, orphanShape, stopConfirmed ? "dim" : "red");
    box(g, orphanX - 3, orphanY - 1, orphanWidth + 7, 10, stopConfirmed ? palette.green : palette.red, true);
  }

  const status = !found
    ? "scanning run-labeled provider inventory…"
    : stopConfirmed
      ? "orphan in ledger · provider confirmed stop"
      : "orphan in ledger · stop requested";
  const statusColor = !found ? palette.muted : stopConfirmed ? palette.green : palette.red;
  text(g, Math.max(2, width - [...status].length - 2), 4, status, statusColor);
  text(g, 5, 18, "restart recovery does not blindly retry create", palette.text);
  footer(g, "recovery scan experiment");
  return g;
}
function renderOffline(frame: number) {
  const g = blank();
  header(g, "provider unreachable", "provider state is unverified; local records are not proof", palette.amber);
  waves(g, frame);

  const warning = "provider unreachable";
  const warningX = Math.max(2, width - [...warning].length - 4);
  text(g, warningX, 4, warning, palette.red);
  set(g, width - 3, 4, "●", palette.red);

  const panelX = 8;
  const panelW = 24;
  box(g, panelX, 6, panelW, 9, palette.amber);
  text(g, panelX + 2, 7, "STATE UNVERIFIED", palette.amber);
  text(g, panelX + 2, 9, "no blind retry", palette.text);
  text(g, panelX + 2, 11, "provider inventory", palette.text);
  text(g, panelX + 2, 13, "is authoritative", palette.text);

  const boatX = Math.max(panelX + panelW + 3, Math.floor((width - boatW) / 2));
  boat(g, boatX, 6, "unknown");
  set(g, boatX + 5, 5, "?", palette.amber);

  const note = "machines may still run; verify provider inventory";
  text(g, Math.max(2, Math.floor((width - [...note].length) / 2)), 18, note, palette.text);
  footer(g, "provider unreachable experiment");
  return g;
}

const renderers = {
  quota: renderQuota,
  burst: renderBurst,
  kill: renderKill,
  containment: renderContainment,
  ttl: renderTtl,
  recovery: renderRecovery,
  offline: renderOffline,
};
const order: Exclude<SceneName, "all">[] = ["quota", "burst", "kill", "containment", "ttl", "recovery", "offline"];
const perSceneFrames = Math.max(1, Math.round((durationSeconds * 1000) / frameMs));
function serialize(grid: Cell[][]) {
  if (noColor) return grid.map((row) => row.map((cell) => cell.ch).join("")).join("\n");
  return grid.map((row) => {
    let line = "";
    let activeFg: string | undefined;
    let initialized = false;
    for (const cell of row) {
      if (!initialized || cell.fg !== activeFg) {
        line += reset;
        if (cell.fg) line += fg(cell.fg);
        activeFg = cell.fg;
        initialized = true;
      }
      line += cell.ch;
    }
    return initialized ? `${line}${reset}` : line;
  }).join("\n");
}
function draw(frame: number) {
  const active = scene === "all" ? order[Math.floor(frame / perSceneFrames) % order.length] : scene;
  const rawLocalFrame = frame % perSceneFrames;
  const localFrame = Math.floor((rawLocalFrame / perSceneFrames) * 60);
  return serialize(renderers[active](localFrame));
}
let cursorHidden = false;
function finish() {
  if (!cursorHidden) return;
  cursorHidden = false;
  process.stdout.write(`${showCursor}\n`);
}
process.on("SIGINT", () => {
  finish();
  process.exit(130);
});
process.on("SIGTERM", () => {
  finish();
  process.exit(143);
});
process.on("SIGHUP", () => {
  finish();
  process.exit(129);
});
process.on("exit", () => {
  if (cursorHidden) process.stdout.write(showCursor);
});
if (process.stdout.isTTY && !once) {
  process.stdout.write(`${hideCursor}\x1b[2J\x1b[H`);
  cursorHidden = true;
}
if (once) {
  const onceFrames: Record<SceneName, number> = { quota: 48, burst: 59, kill: 34, containment: 46, ttl: 52, recovery: 52, offline: 24, all: 48 };
  const stillScene = scene === "all" ? "quota" : scene;
  process.stdout.write(`${serialize(renderers[stillScene](onceFrames[scene]))}\n`);
} else {
  const totalFrames = perSceneFrames * (scene === "all" ? order.length : 1);
  let frame = 0;
  const timer = setInterval(() => {
    process.stdout.write(`\x1b[H${draw(frame)}\x1b[J`);
    frame += 1;
    if (!loop && frame >= totalFrames) {
      clearInterval(timer);
      finish();
    }
  }, frameMs);
}
