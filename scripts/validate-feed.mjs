// Validate with Boardwalk's manifest and feed readers, then apply the pinned JSON Schema to data.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { readPluginFeed, readPluginManifest } from "../vendor/boardwalk/plugins.ts";

function hasNonlocalRef(value) {
  if (!value || typeof value !== "object") return false;
  return Object.entries(value).some(([key, item]) => {
    if (key === "$ref") return typeof item !== "string" || !item.startsWith("#");
    return hasNonlocalRef(item);
  });
}

export function readStarterManifest() {
  const manifest = readPluginManifest(readFileSync("boardwalk-plugin.json"));
  const [dataset] = manifest.datasets;
  if (manifest.datasets.length !== 1 || dataset.kind !== "dataset-release" || !manifest.permissions.includes("datasets:connect")) {
    throw new Error("Use one dataset-release dataset and request datasets:connect in the manifest.");
  }
  return manifest;
}

export function samplePath(manifest) {
  return `samples/${manifest.datasets[0].key}.json`;
}

/**
 * Compiles a dataset schema the way Boardwalk does: local references only, strict JSON Schema
 * 2020-12 with formats. A nonlocal reference throws an error with code "nonlocal-ref".
 */
export function compileDatasetSchema(schema) {
  if (hasNonlocalRef(schema)) {
    throw Object.assign(new Error("Use only local schema references beginning with #."), { code: "nonlocal-ref" });
  }
  const ajv = new Ajv2020({ strict: true });
  addFormats(ajv);
  return ajv.compile(schema);
}

export function checkFeed(rawFeed, manifest = readStarterManifest()) {
  const [dataset] = manifest.datasets;
  const feed = readPluginFeed(rawFeed, manifest);
  const validate = compileDatasetSchema(JSON.parse(readFileSync(dataset.schema, "utf8")));
  // The same text as Ajv's errorsText().
  if (!validate(feed.data)) throw new Error(validate.errors.map(error => `data${error.instancePath} ${error.message}`).join(", "));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const manifest = readStarterManifest();
    const path = process.argv[2] ?? samplePath(manifest);
    checkFeed(readFileSync(path), manifest);
    console.log(`${path} passes Boardwalk’s manifest, feed and schema checks.`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
