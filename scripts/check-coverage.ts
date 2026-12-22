import { readFileSync } from "node:fs";

const minimumLineCoverage = 98;

const text = readFileSync("coverage/lcov.info", "utf8");
let file = "";
let linesFound = 0;
let linesHit = 0;
let functionsFound = 0;
let functionsHit = 0;

for (const line of text.split("\n")) {
  if (line.startsWith("SF:")) {
    file = line.slice(3);
    continue;
  }
  if (!isSourceFile(file)) {
    continue;
  }
  if (line.startsWith("DA:")) {
    linesFound += 1;
    if (Number(line.split(",")[1]) > 0) {
      linesHit += 1;
    }
  } else if (line.startsWith("FNF:")) {
    functionsFound += Number(line.slice(4));
  } else if (line.startsWith("FNH:")) {
    functionsHit += Number(line.slice(4));
  }
}

const lineCoverage = linesFound === 0 ? 0 : (linesHit / linesFound) * 100;
const functionCoverage = functionsFound === 0 ? 0 : (functionsHit / functionsFound) * 100;
console.log(
  `source coverage: ${lineCoverage.toFixed(2)}% lines (${linesHit}/${linesFound}), ${functionCoverage.toFixed(2)}% functions (${functionsHit}/${functionsFound})`,
);

if (lineCoverage < minimumLineCoverage || functionsHit !== functionsFound) {
  console.error(
    `source coverage must stay at or above ${minimumLineCoverage}% lines and 100% functions`,
  );
  process.exit(1);
}

function isSourceFile(path: string): boolean {
  return path.startsWith("src/") || path.includes("/src/");
}
