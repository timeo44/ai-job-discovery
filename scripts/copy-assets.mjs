// Kopiert die Web-Worker von pdf.js und MapLibre nach public/, damit sie als
// eigenständige Dateien ausgeliefert werden (statischer Export, GitHub Pages).
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const files = [
  ["node_modules/pdfjs-dist/build/pdf.worker.min.mjs", "public/pdf.worker.min.mjs"],
  ["node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs", "public/maplibre-gl-worker.mjs"],
];
mkdirSync(join(root, "public"), { recursive: true });
for (const [from, to] of files) copyFileSync(join(root, from), join(root, to));
console.log(`Worker kopiert: ${files.map((f) => f[1]).join(", ")}`);
