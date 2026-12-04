// A sample must pass the host's own feed rules and the plugin's schema.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkFeed, readStarterManifest, samplePath } from "../scripts/validate-feed.mjs";

const manifest = readStarterManifest();
const sample = JSON.parse(readFileSync(samplePath(manifest), "utf8"));
const check = (feed) => checkFeed(JSON.stringify(feed), manifest);

test("the sample passes the host validators and its schema", () => {
  assert.doesNotThrow(() => check(sample));
});

test("an extra field fails, in the envelope and in data", () => {
  assert.throws(() => check({ ...sample, note: "x" }), /Unknown field/);
  assert.throws(() => check({ ...sample, data: { ...sample.data, note: "x" } }), /Unknown field/);
});

test("an impossible date fails", () => {
  assert.throws(() => check({ ...sample, data: { ...sample.data, releasedOn: "2026-02-30" } }), /date/i);
});
