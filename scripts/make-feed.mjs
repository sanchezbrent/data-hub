// Writes the published feed: the sample's data with a new generatedAt. A real plugin fetches and
// computes its data here. The starter publishes the sample for the manifest's dataset.
// Usage: node scripts/make-feed.mjs <output path>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { readStarterManifest, samplePath } from "./validate-feed.mjs";

const out = process.argv[2];
if (!out) { console.error("Usage: node scripts/make-feed.mjs <output path>"); process.exit(2); }
const sample = JSON.parse(readFileSync(samplePath(readStarterManifest()), "utf8"));
const feed = { ...sample, generatedAt: new Date().toISOString().replace(/\.\d+Z$/, "Z") };
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(feed, null, 2)}\n`);
console.log(`Wrote ${out} at ${feed.generatedAt}.`);
