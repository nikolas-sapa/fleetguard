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

function matrixPixels(matrix: string[]): Cell[][] {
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

function flutterMatrix(matrix: string[], frame: number) {
  return matrix.map((row, y) => {
    if (y >= matrix.length - 3) return row;
    const sailEnergy = Math.sin(frame * 0.42 + y * 0.48) + Math.sin(frame * 0.19 + y * 0.17) * 0.5;
    const shift = Math.max(-2, Math.min(2, Math.round(sailEnergy * 1.1)));
    if (shift === 0) return row;
    const next = Array<string>(row.length).fill(".");
    for (let x = 0; x < row.length; x += 1) {
      const value = row[x];
      if (value !== "L" && value !== "R") continue;
      const target = x + shift;
      if (target >= 0 && target < row.length) next[target] = value;
    }
    return next.join("");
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
const baseMatrix = boatMatrixFor(size);
const boatWidth = matrixPixels(baseMatrix)[0]?.length ?? 0;
const boatHeight = Math.ceil(baseMatrix.length / 2);
const terminalWidth = Math.max(56, Math.min(process.stdout.columns || 88, 112));
const sceneHeight = boatHeight + 5;
const frameMs = 75;

function renderedBoatLine(pixels: Cell[][], rowIndex: number) {
  const upper = pixels[rowIndex * 2] ?? [];
  const lower = pixels[rowIndex * 2 + 1] ?? [];
  return Array.from({ length: boatWidth }, (_, x) => pixel(upper[x] ?? null, lower[x] ?? null));
}

function boatLinesFor(frame: number) {
  const pixels = matrixPixels(flutterMatrix(baseMatrix, frame));
  return Array.from({ length: boatHeight }, (_, index) => renderedBoatLine(pixels, index));
}

function waveCells(width: number, frame: number, phase: number, layer: number) {
  const output: string[] = [];
  for (let x = 0; x < width; x += 1) {
    const longSwell = Math.sin((x + frame * (1.15 + layer * 0.24) + phase) / 6.8);
    const chop = Math.sin((x - frame * (1.9 - layer * 0.22)) / 2.7) * 0.42;
    const cross = Math.sin((x + frame * 0.55 + phase * 2) / 11.3) * 0.28;
    const crest = longSwell + chop + cross;
    if (layer === 0) {
      if (crest > 1.18) output.push(colorize("#d9f4ff", "≈"));
      else if (crest > 1.02) output.push(colorize(waveCyan, "≈"));
      else if (crest > 0.34) output.push(colorize(waveBlue, "~"));
      else if (crest > -0.2) output.push(colorize(dimBlue, "~"));
      else output.push(" ");
    } else if (layer === 1) {
      if (crest > 0.82) output.push(colorize(waveBlue, "~"));
      else if (crest > 0.1) output.push(colorize(dimBlue, "~"));
      else output.push(" ");
    } else if (crest > 0.68) output.push(colorize(dimBlue, "·"));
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
  const boatLines = boatLinesFor(frame);

  boatLines.forEach((line, y) => {
    line.forEach((cell, x) => {
      const sceneX = rawX + x;
      const sceneY = boatTop + y;
      if (sceneX >= 0 && sceneX < terminalWidth && sceneY >= 0 && sceneY < sceneHeight) scene[sceneY][sceneX] = cell;
    });
  });

  const hullY = boatTop + boatHeight - 1;
  const bowX = rawX + boatWidth;
  const sternX = rawX + 1;
  for (let distance = 0; distance < 22; distance += 1) {
    const x = sternX - distance;
    if (x < 0 || x >= terminalWidth) continue;
    const fade = 1 - distance / 22;
    const shimmer = Math.sin(frame * 0.9 + distance * 1.7) > -0.2;
    if (!shimmer) continue;
    const foamColor = fade > 0.62 ? "#d9f4ff" : fade > 0.3 ? waveCyan : waveBlue;
    const foamChar = distance % 3 === 0 ? "≈" : distance % 2 === 0 ? "~" : "·";
    if (hullY >= 0 && hullY < sceneHeight) scene[hullY][x] = colorize(foamColor, foamChar);
    const lowerY = hullY + 1 + (distance % 2);
    if (lowerY >= 0 && lowerY < sceneHeight && distance % 2 === 0) scene[lowerY][x] = colorize(fade > 0.35 ? waveBlue : dimBlue, "·");
  }

  const reflectionY = boatTop + boatHeight;
  if (reflectionY < sceneHeight) {
    for (let x = Math.max(0, sternX); x < Math.min(terminalWidth, bowX); x += 1) {
      const shimmer = Math.sin(frame * 1.1 + x * 0.8) > 0;
      scene[reflectionY][x] = colorize(shimmer ? waveBlue : dimBlue, shimmer ? "▄" : "~");
    }
  }

  const waterTop = boatTop + boatHeight;
  for (let row = 0; row < 3; row += 1) {
    const y = waterTop + row;
    if (y >= sceneHeight) continue;
    const line = waveCells(terminalWidth, frame, row * 11, row);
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
