// Compare the local copies with the public Boardwalk source. Run the validators locally from the
// checked-in files so publishing never has to execute code fetched from another repository.
import { readFile } from "node:fs/promises";

const upstream = "https://raw.githubusercontent.com/CenterCoopMedia/njpbs/main/";
// Each vendored file and its path in the Boardwalk repository.
const files = {
  "datasets.ts": "packages/content-core/src/datasets.ts",
  "plugins.ts": "packages/content-core/src/plugins.ts",
  "plugin-archive.ts": "packages/content-core/src/plugin-archive.ts",
  "plugin-icon.cjs": "functions/lib/plugin-icon.js",
};

for (const [name, path] of Object.entries(files)) {
  const response = await fetch(new URL(path, upstream), { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error("Could not read Boardwalk's " + path + " (HTTP " + response.status + ").");
  const current = Buffer.from(await response.arrayBuffer());
  const vendored = await readFile(new URL("../vendor/boardwalk/" + name, import.meta.url));
  if (!vendored.equals(current)) {
    console.error(name + " differs from " + path + " on CenterCoopMedia/njpbs main. Refresh vendor/boardwalk and run npm test and npm run check:intake.");
    process.exitCode = 1;
  }
}

if (!process.exitCode) console.log("The vendored Boardwalk files match Boardwalk main.");
