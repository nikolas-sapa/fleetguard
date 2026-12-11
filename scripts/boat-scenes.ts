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
const noColor = Boolean(process.env.NO_COLOR);

function rgb(hex: string) {
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}
function fg(hex?: string) {
  if (!hex || noColor) return "";
  const [r, g, b] = rgb(hex);
  return `\x1b[38;2;${r};${g};${b}m`;
}
function paint(cell: Cell) {
  if (noColor || !cell.fg) return cell.ch;
  return `${fg(cell.fg)}${cell.ch}${reset}`;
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

const width = Math.max(72, Math.min(process.stdout.columns || 96, 108));
const height = 24;
const size = Math.max(5, Math.min(10, Math.round(optionNumber("size", 6))));
const matrix = boatMatrixFor(size);
const boatH = matrix.length;
const boatW = Math.max(...matrix.map((row) => row.length));
const once = process.argv.includes("--once") || process.env.CI === "true" || process.env.FLEETGUARD_NO_MOTION === "1";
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
function drawBoat(grid: Cell[][], x: number, y: number, shape: string[], tone: "normal" | "red" | "dim" | "ghost" = "normal", flip = false) {
  const colors = tone === "red"
    ? { L: palette.red, R: palette.redDim, H: palette.red }
    : tone === "dim"
      ? { L: palette.muted, R: palette.dim, H: palette.dim }
      : tone === "ghost"
        ? { L: palette.dim, R: palette.dim, H: palette.hull }
        : { L: palette.sail, R: palette.sail2, H: palette.hull };
  const shapeWidth = Math.max(...shape.map((row) => row.length));
  shape.forEach((row, yy) => {
    [...row].forEach((value, xx) => {
      if (value !== "L" && value !== "R" && value !== "H") return;
      const dx = flip ? shapeWidth - 1 - xx : xx;
      set(grid, x + dx, y + yy, "█", colors[value]);
    });
  });
}
function boat(grid: Cell[][], x: number, y: number, tone: "normal" | "red" | "dim" | "ghost" = "normal", flip = false) {
  drawBoat(grid, x, y, matrix, tone, flip);
}
function waves(grid: Cell[][], frame: number, top = 19) {
  for (let row = 0; row < 4; row += 1) {
    for (let x = 0; x < width; x += 1) {
      const energy = Math.sin((x + frame * (1 + row * 0.3)) / (6 + row)) + Math.sin((x - frame * 1.7) / 3.2) * 0.35;
      if (energy > 0.85) set(grid, x, top + row, row === 0 ? "≈" : "~", row === 0 ? palette.cyan : row === 1 ? palette.wave : palette.dim);
    }
  }
}
function header(grid: Cell[][], title: string, detail: string, stateColor = palette.cyan) {
  text(grid, 2, 0, "FLEETGUARD · MOCK PROVIDER · LOCAL ANIMATION", palette.muted);
  text(grid, 2, 1, title.toUpperCase(), stateColor);
  text(grid, 2, 2, detail, palette.text);
  line(grid, 0, width - 1, 3, "─", palette.dim);
}
function footer(grid: Cell[][], note: string) {
  line(grid, 0, width - 1, height - 2, "─", palette.dim);
  text(grid, 2, height - 1, ` ${note} · animations explain state; evidence remains /api/state + tests `, palette.muted);
}
function renderQuota(frame: number) {
  const g = blank();
  header(g, "quota gate", "requests enter one at a time; the harbor never overfills", palette.green);
  const gateX = Math.floor(width * 0.48);
  box(g, gateX - 3, 7, 7, 9, palette.cyan);
  text(g, gateX - 6, 5, "ADMISSION", palette.cyan);
  const slots = [[gateX + 10, 6], [gateX + 26, 6], [gateX + 10, 13], [gateX + 26, 13]];
  const harborShape = boatMatrixFor(3);
  slots.forEach(([x, y], i) => {
    box(g, x - 2, y - 1, 14, 8, palette.dim);
    if (i < Math.min(4, Math.floor(frame / 8))) drawBoat(g, x, y, harborShape, "normal");
  });
  for (let i = 0; i < 10; i += 1) {
    const progress = (frame * 0.45 + i * 5) % (gateX - 8);
    set(g, Math.floor(progress) + 2, 11 + (i % 3), i % 2 ? "•" : "·", palette.amber);
  }
  text(g, 5, 4, `queued requests paced by rolling create budget · active ${Math.min(4, Math.floor(frame / 8))}/4`, palette.text);
  waves(g, frame);
  footer(g, "quota gate experiment");
  return g;
}
function renderBurst(frame: number) {
  const g = blank();
  header(g, "failure burst", "one broken retry becomes ninety-six create requests", palette.red);
  const count = Math.min(96, Math.floor((frame / 8) ** 2.25) + 1);
  for (let i = 0; i < count; i += 1) {
    const col = i % 16;
    const row = Math.floor(i / 16);
    const drift = Math.min(5, frame / 10);
    set(g, 7 + col * 3 + Math.floor(drift), 7 + row, i % 3 === 0 ? "◆" : "•", i < 8 ? palette.amber : palette.red);
  }
  boat(g, width - boatW - 8, 8, frame > 18 ? "red" : "normal");
  text(g, width - 26, 18, `broken CI loop · requested ${count}/96`, palette.red);
  text(g, 5, 18, "request multiplication is simulated locally — never point this at boat", palette.muted);
  waves(g, frame);
  footer(g, "failure burst experiment");
  return g;
}
function renderKill(frame: number) {
  const g = blank();
  const tripped = frame >= 18;
  header(g, "kill switch", tripped ? "admissions frozen; pending create requests blocked" : "admission velocity rising toward threshold", tripped ? palette.red : palette.amber);
  const gateX = Math.floor(width * 0.5);
  for (let i = 0; i < 18; i += 1) {
    const x = tripped ? Math.min(gateX - 6, 5 + i * 2) : (5 + i * 2 + frame * 1.5) % (gateX - 5);
    set(g, Math.floor(x), 9 + (i % 5), "•", i < 8 ? palette.red : palette.amber);
  }
  if (tripped) {
    for (let y = 5; y < 17; y += 1) line(g, gateX - 1, gateX + 1, y, "█", palette.red);
    text(g, gateX - 16, 4, "KILL SWITCH TRIPPED", palette.red);
  } else {
    box(g, gateX - 2, 5, 5, 12, palette.cyan);
    text(g, gateX - 12, 4, `velocity ${Math.min(7, Math.floor(frame / 3))}/7`, palette.amber);
  }
  boat(g, gateX + 13, 9, tripped ? "red" : "normal");
  text(g, gateX + 8, 17, tripped ? "rogue workers move toward stopping" : "fleet still admitting", tripped ? palette.red : palette.text);
  waves(g, tripped ? 0 : frame);
  footer(g, "kill switch experiment");
  return g;
}
function renderContainment(frame: number) {
  const g = blank();
  header(g, "containment", "rogue workers are pulled into quarantine while demand stays outside", palette.red);
  const penX = Math.floor(width * 0.52);
  box(g, penX, 5, 34, 13, palette.red, true);
  text(g, penX + 8, 4, "QUARANTINE", palette.red);
  for (let i = 0; i < 4; i += 1) {
    const t = Math.min(1, frame / 28);
    const x = Math.floor(8 + (penX + 4 + (i % 2) * 14 - 8) * t);
    const y = 7 + Math.floor(i / 2) * 5;
    boat(g, x, y, frame > 32 ? "dim" : "red");
  }
  for (let i = 0; i < 16; i += 1) set(g, 5 + (i % 4) * 3, 15 + Math.floor(i / 4), "·", palette.amber);
  text(g, 5, 20, "pending demand remains outside the admission boundary", palette.text);
  waves(g, frame);
  footer(g, "containment experiment");
  return g;
}
function renderTtl(frame: number) {
  const g = blank();
  header(g, "ttl cleanup", "expired workers dim into ledger entries; they do not sink", palette.cyan);
  const phase = Math.min(1, frame / 34);
  boat(g, 9, 7, phase > 0.65 ? "ghost" : phase > 0.3 ? "dim" : "normal");
  const cx = 9 + Math.floor(boatW / 2);
  const cy = 8;
  const radius = Math.floor(phase * 8);
  for (let a = 0; a < 360; a += 24) {
    const x = cx + Math.round(Math.cos((a * Math.PI) / 180) * radius);
    const y = cy + Math.round(Math.sin((a * Math.PI) / 180) * radius * 0.45);
    set(g, x, y, "·", palette.cyan);
  }
  for (let i = 0; i < Math.floor(phase * 8); i += 1) {
    const x = width - 25;
    const y = 6 + i;
    box(g, x, y, 17, 1, palette.dim);
    text(g, x + 2, y, `ledger ${String(i + 1).padStart(2, "0")}`, palette.muted);
  }
  text(g, 8, 18, `ttl ${Math.floor(phase * 100)}% elapsed · terminal state must be provider-confirmed`, palette.text);
  waves(g, frame);
  footer(g, "ttl cleanup experiment");
  return g;
}
function renderRecovery(frame: number) {
  const g = blank();
  header(g, "recovery scan", "after restart, inventory reconciliation finds and contains orphans", palette.cyan);
  const cx = Math.floor(width * 0.42);
  const cy = 11;
  const radius = 3 + (frame % 24) / 2;
  for (let a = 0; a < 360; a += 12) {
    const x = cx + Math.round(Math.cos((a * Math.PI) / 180) * radius);
    const y = cy + Math.round(Math.sin((a * Math.PI) / 180) * radius * 0.45);
    set(g, x, y, "·", palette.dim);
  }
  line(g, cx, cx + Math.floor(radius), cy, "─", palette.cyan);
  const found = frame > 24;
  boat(g, width - boatW - 10, 8, found ? "red" : "ghost");
  if (found) {
    box(g, width - boatW - 13, 6, boatW + 7, boatH + 4, palette.red, true);
    text(g, width - 31, 19, "orphan identified · stop requested", palette.red);
  } else {
    text(g, width - 34, 19, "scanning run-labeled provider inventory…", palette.muted);
  }
  text(g, 5, 18, "restart recovery does not blindly retry create", palette.text);
  waves(g, frame);
  footer(g, "recovery scan experiment");
  return g;
}
function renderOffline(frame: number) {
  const g = blank();
  header(g, "provider offline", "local control plane pauses; infrastructure claims stay conservative", palette.amber);
  boat(g, Math.floor((width - boatW) / 2), 8, "normal");
  const pulse = Math.sin(frame / 5) > 0 ? palette.red : palette.redDim;
  set(g, width - 12, 6, "●", pulse);
  text(g, width - 34, 6, "provider unreachable", pulse);
  box(g, 8, 6, 24, 9, palette.dim);
  text(g, 11, 8, "STATE UNKNOWN", palette.amber);
  text(g, 11, 10, "no blind retry", palette.text);
  text(g, 11, 12, "inventory required", palette.text);
  text(g, Math.floor(width / 2) - 17, 18, "boats do not disappear; evidence requirements increase", palette.text);
  waves(g, frame);
  footer(g, "provider offline experiment");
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
function draw(frame: number) {
  const perSceneFrames = Math.max(24, Math.round((durationSeconds * 1000) / frameMs));
  const active = scene === "all" ? order[Math.floor(frame / perSceneFrames) % order.length] : scene;
  const localFrame = scene === "all" ? frame % perSceneFrames : frame;
  return renderers[active](localFrame).map((row) => row.map(paint).join("")).join("\n");
}
function finish() {
  process.stdout.write(`${showCursor}\n`);
}
process.on("SIGINT", () => {
  finish();
  process.exit(130);
});
process.stdout.write(`${hideCursor}\x1b[2J\x1b[H`);
if (once) {
  process.stdout.write(`${draw(30)}\n`);
  finish();
} else {
  const started = Date.now();
  let frame = 0;
  const timer = setInterval(() => {
    process.stdout.write(`\x1b[H${draw(frame)}\x1b[J`);
    frame += 1;
    const totalDuration = scene === "all" ? durationSeconds * order.length : durationSeconds;
    if (!loop && (Date.now() - started) / 1000 >= totalDuration) {
      clearInterval(timer);
      finish();
    }
  }, frameMs);
}
