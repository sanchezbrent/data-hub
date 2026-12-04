// Runs Boardwalk's local install and intake checks on this commit: the source manifest, schemas and
// icon as install reads them, then the built archive as intake reads it. Uses the vendored host code
// in vendor/boardwalk. Needs GNU tar and gzip (Linux or WSL). Writes only dist/plugin.
// Usage: node scripts/check-intake.mjs [path to the active version's boardwalk-plugin.json]
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { compileDatasetSchema } from "./validate-feed.mjs";
import { PluginError, readPluginManifest } from "../vendor/boardwalk/plugins.ts";
import { MAX_PLUGIN_ARCHIVE_BYTES, MAX_PLUGIN_UNPACKED_BYTES, checkPluginArchive, readPluginTar } from "../vendor/boardwalk/plugin-archive.ts";
import iconModule from "../vendor/boardwalk/plugin-icon.cjs";

const { PluginIconError, readPluginIcon } = iconModule;
const MANIFEST = "boardwalk-plugin.json";
const OUT = "dist/plugin";
// Install reads at most 512 KiB per file (MAX_BYTES in functions/lib/election-source-http.js, used by readPinned).
const MAX_SOURCE_BYTES = 512 * 1024;
// The host intake workflow's pack flags (.github/workflows/plugin-intake.yml in the Boardwalk repository).
const TAR_ARGS = ["--format=ustar", "--sort=name", "--owner=0", "--group=0", "--numeric-owner", "--mtime=@0", "-C", OUT, "-cf", "-", "."];

const problems = [];
const report = (path, message) => problems.push(`${path}: ${message}`);
const decoder = new TextDecoder();

/** Boardwalk's sample rule (functions/lib/plugin-intake.js validateSample), with the same messages. */
function validateSample(schema, data) {
  let validate;
  try { validate = compileDatasetSchema(schema); }
  catch (error) {
    if (error.code === "nonlocal-ref") return ["The schema refers to another file or host."];
    return [`The schema is not a strict JSON Schema 2020-12 file: ${String(error.message).slice(0, 200)}`];
  }
  return validate(data) ? [] : validate.errors.slice(0, 5).map(error => `data${error.instancePath}: ${error.message}`.slice(0, 300));
}

/** Install reads the manifest, each schema and the icon from the commit (functions/plugins.js readPinned). */
async function checkSource() {
  if (!existsSync(MANIFEST)) {
    report(MANIFEST, "Boardwalk reads the manifest from the repository root. Add boardwalk-plugin.json there under that exact name.");
    return null;
  }
  let manifest;
  try { manifest = readPluginManifest(readFileSync(MANIFEST)); }
  catch (error) {
    if (!(error instanceof PluginError)) throw error;
    report(MANIFEST, error.message);
    return null;
  }
  for (const dataset of manifest.datasets) {
    if (!existsSync(dataset.schema)) { report(dataset.schema, `The schema for dataset ${dataset.key} is not in the repository.`); continue; }
    if (statSync(dataset.schema).size > MAX_SOURCE_BYTES) {
      report(dataset.schema, `The schema for dataset ${dataset.key} is larger than the ${MAX_SOURCE_BYTES}-byte (512 KiB) limit that install reads.`);
      continue;
    }
    let schema;
    try { schema = JSON.parse(readFileSync(dataset.schema, "utf8")); }
    catch { report(dataset.schema, `The schema for dataset ${dataset.key} is not valid JSON.`); continue; }
    try { compileDatasetSchema(schema); }
    catch (error) {
      if (error.code === "nonlocal-ref") report(dataset.schema, `The schema for dataset ${dataset.key} refers to another file or host.`);
      else report(dataset.schema, `The schema for dataset ${dataset.key} is not a strict JSON Schema 2020-12 file: ${String(error.message).slice(0, 200)}`);
    }
  }
  if (manifest.icon) await checkIcon(manifest.icon, existsSync(manifest.icon) ? readFileSync(manifest.icon) : null);
  return manifest;
}

async function checkIcon(path, bytes) {
  if (!bytes) { report(path, "The icon named in the manifest is not in the repository."); return; }
  try { await readPluginIcon(bytes); }
  catch (error) {
    if (!(error instanceof PluginIconError)) throw error;
    report(path, error.message);
  }
}

/** Builds with build:plugin and packs dist/plugin the way the intake workflow does, in memory. */
function buildArchive() {
  const build = spawnSync("npm", ["run", "build:plugin"], { stdio: "inherit" });
  if (build.status !== 0) { report("build:plugin", "The build failed. See its output above."); return null; }
  if (!existsSync(`${OUT}/${MANIFEST}`)) { report(`${OUT}/${MANIFEST}`, "The build made no dist/plugin/boardwalk-plugin.json."); return null; }
  // Boardwalk refuses more than twice the unpacked limit before it reads the tar headers.
  const tar = spawnSync("tar", TAR_ARGS, { maxBuffer: 2 * MAX_PLUGIN_UNPACKED_BYTES });
  if (tar.error?.code === "ENOBUFS") { report("plugin.tgz", "Use a gzip ustar archive within the size limits."); return null; }
  if (tar.error || tar.status !== 0) {
    report("plugin.tgz", `tar failed. Use GNU tar on Linux or WSL. ${tar.error?.message ?? decoder.decode(tar.stderr)}`.trim());
    return null;
  }
  const gzip = spawnSync("gzip", ["-n"], { input: tar.stdout, maxBuffer: 2 * MAX_PLUGIN_UNPACKED_BYTES });
  if (gzip.error || gzip.status !== 0) {
    report("plugin.tgz", `gzip failed. ${gzip.error?.message ?? decoder.decode(gzip.stderr)}`.trim());
    return null;
  }
  if (gzip.stdout.length > MAX_PLUGIN_ARCHIVE_BYTES) {
    report("plugin.tgz", `The archive is ${gzip.stdout.length} bytes; the limit is 5 MB.`);
    return null;
  }
  return gzip.stdout;
}

/** Intake checks 2, 3, 4 and 6 and the icon check on the archive bytes (functions/lib/plugin-intake.js checkBuild). */
async function checkArchive(archive, installedId, active) {
  let files;
  try { files = readPluginTar(gunzipSync(archive, { maxOutputLength: 2 * MAX_PLUGIN_UNPACKED_BYTES })); }
  catch (error) {
    if (!(error instanceof PluginError) && error.code !== "ERR_BUFFER_TOO_LARGE" && !/^Z_/.test(error.code ?? "")) throw error;
    report("plugin.tgz", error instanceof PluginError ? error.message : "Use a gzip ustar archive within the size limits.");
    return [];
  }
  const result = checkPluginArchive(files, installedId, active, validateSample);
  for (const { check, path, message } of result.problems) report(`${OUT}/${path}`, `${message} (${check} check)`);
  // Boardwalk reads the built icon only after every other archive check passes.
  if (!result.problems.length && result.manifest.icon) await checkIcon(`${OUT}/${result.manifest.icon}`, files.get(result.manifest.icon));
  return result.accessIncrease;
}

function readActive(path) {
  try { return readPluginManifest(readFileSync(path)); }
  catch (error) {
    if (error.code !== "ENOENT" && !(error instanceof PluginError)) throw error;
    console.error(`${path}: Could not read the active manifest. ${error.message}`);
    process.exit(2);
  }
}

let active = process.argv[2] ? readActive(process.argv[2]) : null;
const source = await checkSource();
if (active && source && active.id !== source.id) {
  report(process.argv[2], `The active manifest id is ${active.id}, but ${MANIFEST} has id ${source.id}. Pass the active manifest of this plugin.`);
  active = null;
}
const archive = source && buildArchive();
const increase = archive ? await checkArchive(archive, source.id, active) : [];

if (problems.length) {
  console.error(`The intake check found ${problems.length} problem${problems.length === 1 ? "" : "s"}:`);
  for (const problem of problems) console.error(`- ${problem}`);
  process.exitCode = 1;
} else {
  console.log(`The source and the ${archive.length}-byte archive pass Boardwalk's local install and intake checks.`);
}
if (increase.length) {
  console.log("Compared with the active version, this build adds access. An admin must approve it:");
  for (const item of increase) console.log(`- ${item}`);
} else if (active && archive) {
  console.log("This build adds no access compared with the active version.");
}
