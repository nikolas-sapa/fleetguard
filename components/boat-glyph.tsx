type BoatGlyphProps = {
  size?: number;
  pixel?: number;
  tone?: "bright" | "soft" | "faint";
  className?: string;
  title?: string;
};

const fixedMatrices: Record<number, string[]> = {
  2: ["...L....", "..LL.R..", ".HHHHHH.", "........"],
  3: [".....L....", "....LL....", "...LLL.R..", "..LLLL.RR.", ".HHHHHHHHH", ".........."],
  4: ["......L.....", ".....LL.....", "....LLL.R...", "...LLLL.RR..", "..LLLLL.RRR.", "HHHHHHHHHHHH", ".HHHHHHHHHH.", "............"],
};

const palettes = {
  bright: { left: "#f4f8ff", right: "#8bc4ff", hull: "#006bff" },
  soft: { left: "rgba(244, 248, 255, 0.72)", right: "rgba(139, 196, 255, 0.62)", hull: "rgba(0, 107, 255, 0.78)" },
  faint: { left: "rgba(244, 248, 255, 0.38)", right: "rgba(139, 196, 255, 0.34)", hull: "rgba(0, 107, 255, 0.44)" },
} as const;

function generatedMatrix(size: number) {
  const height = 2 * size - 3;
  const rightStart = Math.round(0.7 * height);
  const rightMast = height + 3 + rightStart;
  const width = rightMast + 3;
  const rows: string[] = [];

  for (let rowIndex = 0; rowIndex < height; rowIndex += 1) {
    const row = Array<string>(width).fill(".");
    const leftWidth = Math.max(0, Math.round((height - 1) * (((rowIndex + 1) / height) ** 0.78)));
    for (let column = height - leftWidth; column <= height; column += 1) row[column] = "L";

    const rightWidth = rowIndex - (height - rightStart);
    if (rightWidth >= 0) {
      for (let column = rightMast - rightWidth; column <= rightMast; column += 1) row[column] = "R";
    }
    rows.push(row.join(""));
  }

  rows.push("H".repeat(width), `..${"H".repeat(width - 4)}..`, ".".repeat(width));
  return rows;
}

function matrixFor(size: number) {
  return fixedMatrices[size] ?? generatedMatrix(size);
}

function runsFor(row: string, y: number) {
  const runs: Array<{ key: string; x: number; y: number; width: number; label: string }> = [];
  let start = -1;
  let label = "";

  for (let index = 0; index <= row.length; index += 1) {
    const current = row[index] ?? ".";
    if (current === "." || current !== label) {
      if (start >= 0) runs.push({ key: `${y}-${start}`, x: start / 2, y, width: (index - start) / 2, label });
      start = current === "." ? -1 : index;
      label = current;
    }
  }
  return runs;
}

export default function BoatGlyph({ size = 4, pixel = 4, tone = "bright", className, title }: BoatGlyphProps) {
  const matrix = matrixFor(size);
  const width = Math.max(...matrix.map((row) => row.length)) / 2;
  const height = matrix.length;
  const palette = palettes[tone];
  const colors = { L: palette.left, R: palette.right, H: palette.hull } as const;

  return (
    <svg
      className={className}
      width={width * pixel}
      height={height * pixel}
      viewBox={`0 0 ${width} ${height}`}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      shapeRendering="crispEdges"
    >
      {matrix.flatMap((row, y) =>
        runsFor(row, y).map((run) => (
          <rect key={run.key} x={run.x} y={run.y} width={run.width} height="1" fill={colors[run.label as keyof typeof colors]} />
        )),
      )}
    </svg>
  );
}
