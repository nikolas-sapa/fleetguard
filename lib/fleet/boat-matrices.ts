const fixedMatrices: Record<number, string[]> = {
  2: ["...L....", "..LL.R..", ".HHHHHH.", "........"],
  3: [".....L....", "....LL....", "...LLL.R..", "..LLLL.RR.", ".HHHHHHHHH", ".........."],
  4: ["......L.....", ".....LL.....", "....LLL.R...", "...LLLL.RR..", "..LLLLL.RRR.", "HHHHHHHHHHHH", ".HHHHHHHHHH.", "............"],
};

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

export function boatMatrixFor(size: number) {
  return fixedMatrices[size] ?? generatedMatrix(size);
}
