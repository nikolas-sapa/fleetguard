#!/usr/bin/env node
import { boatMatrixFor } from "../lib/fleet/boat-matrices";

type Cell = "L" | "R" | "H" | null;

const colors: Record<Exclude<Cell, null>, string> = {
  L: "#f4f8ff",
  R: "#8bc4ff",
  H: "#006bff",
};
const waveBlue = "#006bff";
const waveCyan = "#59c2ff";
const dimBlue = "#123f8f";
const reset = "\x1b[0m";
const hideCursor = "\x1b[?25l";
const showCursor = "\x1b[?25h";

function hexToRgb(hex: string) {
  return [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16)) as [number, number, number];
}

function fg(hex: string) {
  const [r, g, b] = hexToRgb(hex);
  return `\x1b[38;2;${r};${g};${b}m`;
}

function bg(hex: string) {
  const [r, g, b] = hexToRgb(hex);
  return `\x1b[48;2;${r};${g};${b}m`;
}

function colorize(hex: string, text: string) {
  return process.env.NO_COLOR ? text : `${fg(hex)}${text}${reset}`;
}

function pixel(upper: Cell, lower: Cell) {
  if (process.env.NO_COLOR) return upper && lower ? "▀" : upper ? "▀" : lower ? "▄" : " ";
  if (upper && lower) return `${fg(colors[upper])}${bg(colors[lower])}▀${reset}`;
  if (upper) return `${fg(colors[upper])}▀${reset}`;
  if (lower) return `${fg(colors[lower])}▄${reset}`;
  return " ";
}

function matrixPixels(size: number): Cell[][] {
  const matrix = boatMatrixFor(size);
  const matrixWidth = Math.max(...matrix.map((row) => row.length));
  const width = Math.ceil(matrixWidth / 2);
  return matrix.map((row) => {
    const padded = row.padEnd(matrixWidth, ".");
    return Array.from({ length: width }, (_, x) => {
      const pair = [padded[x * 2], padded[x * 2 + 1]].filter((value) => value && value !== ".");
      const value = pair.find((entry) => entry === "H") ?? pair.find((entry) => entry === "L") ?? pair[0];
      return (value === "L" || value === "R" || value === "H" ? value : null) as Cell;
    });
  });
}

function optionNumber(name: string, fallback: number) {
  const prefix = `--${name}=`;
  const value = process.argv.find((argument) => argument.startsWith(prefix));
  if (!value) return fallback;
  const parsed = Number(value.slice(prefix.length));
  return Number.isFinite(parsed) ? parsed : fallback;
}

const loop = process.argv.includes("--loop");
const once = process.argv.includes("--once") || process.env.CI === "true" || process.env.FLEETGUARD_NO_MOTION === "1";
const durationSeconds = optionNumber("duration", 8);
const size = Math.max(6, Math.min(20, Math.round(optionNumber("size", 14))));
const boat = matrixPixels(size);
const boatWidth = boat[0]?.length ?? 0;
const boatHeight = Math.ceil(boat.length / 2);
const terminalWidth = Math.max(56, Math.min(process.stdout.columns || 88, 112));
const sceneHeight = boatHeight + 5;
const frameMs = 75;

function renderedBoatLine(rowIndex: number) {
  const upper = boat[rowIndex * 2] ?? [];
  const lower = boat[rowIndex * 2 + 1] ?? [];
  return Array.from({ length: boatWidth }, (_, x) => pixel(upper[x] ?? null, lower[x] ?? null));
}

const boatLines = Array.from({ length: boatHeight }, (_, index) => renderedBoatLine(index));

function waveCells(width: number, frame: number, phase: number, bright: boolean) {
  const output: string[] = [];
  for (let x = 0; x < width; x += 1) {
    const crest = Math.sin((x + frame * 1.7 + phase) / 3.2) + Math.sin((x - frame * 0.9) / 7.1) * 0.45;
    if (crest > 0.92) output.push(colorize(bright ? waveCyan : waveBlue, "≈"));
    else if (crest > 0.34) output.push(colorize(bright ? waveBlue : dimBlue, "~"));
    else output.push(" ");
  }
  return output;
}

function render(frame: number) {
  const travel = terminalWidth + boatWidth * 2;
  const rawX = once ? Math.floor((terminalWidth - boatWidth) / 2) : Math.floor(((frame * 0.72) + boatWidth + 2) % travel) - boatWidth;
  const bob = once ? 0 : Math.round(Math.sin(frame / 4) * 0.55);
  const scene = Array.from({ length: sceneHeight }, () => Array<string>(terminalWidth).fill(" "));
  const boatTop = 1 + bob;

  boatLines.forEach((line, y) => {
    line.forEach((cell, x) => {
      const sceneX = rawX + x;
      const sceneY = boatTop + y;
      if (sceneX >= 0 && sceneX < terminalWidth && sceneY >= 0 && sceneY < sceneHeight) scene[sceneY][sceneX] = cell;
    });
  });

  const hullY = boatTop + boatHeight - 1;
  for (let x = Math.max(0, rawX - 9); x < Math.min(terminalWidth, rawX + 2); x += 1) {
    if (hullY >= 0 && hullY < sceneHeight) scene[hullY][x] = colorize(dimBlue, x % 2 === 0 ? "·" : " ");
  }

  const waterTop = boatTop + boatHeight;
  for (let row = 0; row < 3; row += 1) {
    const y = waterTop + row;
    if (y >= sceneHeight) continue;
    const line = waveCells(terminalWidth, frame, row * 11, row === 0);
    for (let x = 0; x < terminalWidth; x += 1) {
      if (scene[y][x] === " ") scene[y][x] = line[x] ?? " ";
    }
  }

  const status = ` FleetGuard sail check · exact Boat glyph · mock-safe animation · Ctrl+C to exit `;
  const statusLine = colorize(waveCyan, status.padEnd(Math.min(terminalWidth, status.length + 2), " ").slice(0, terminalWidth));
  return `${scene.map((line) => line.join("")).join("\n")}\n${statusLine}`;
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
  process.stdout.write(`${render(0)}\n`);
  finish();
} else {
  const started = Date.now();
  let frame = 0;
  const timer = setInterval(() => {
    process.stdout.write(`\x1b[H${render(frame)}\x1b[J`);
    frame += 1;
    if (!loop && (Date.now() - started) / 1000 >= durationSeconds) {
      clearInterval(timer);
      finish();
    }
  }, frameMs);
}
