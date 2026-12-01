/* global URL, Response */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createCloudflareDns01Solver } from "../dist/index.js";

/** In-memory Cloudflare DNS API: DELETE of an unknown record fails like the real one. */
function fakeCloudflare() {
  const records = new Map();
  let next = 0;
  globalThis.fetch = async (url, init = {}) => {
    const path = new URL(url).pathname;
    const reply = (result, success = true) =>
      new Response(
        JSON.stringify({
          success,
          result,
          errors: success ? [] : [{ message: "Record not found" }],
        }),
      );
    if (init.method === "POST") {
      const id = `rec-${++next}`;
      records.set(id, JSON.parse(init.body));
      return reply({ id });
    }
    if (init.method === "DELETE") {
      const id = path.split("/").pop();
      return records.delete(id) ? reply({ id }) : reply(null, false);
    }
    throw new Error(`unexpected request ${init.method} ${path}`);
  };
  return records;
}

const apex = { target: "_acme-challenge.example.com", value: "value-apex" };
const wildcard = {
  target: "_acme-challenge.example.com",
  value: "value-wildcard",
};

test("a domain and its wildcard: both records are removed", async () => {
  const records = fakeCloudflare();
  const solver = createCloudflareDns01Solver({ apiToken: "t", zoneId: "z" });
  await solver.setDns(apex);
  await solver.setDns(wildcard);
  assert.deepEqual([...records.values()].map((r) => r.content).sort(), [
    "value-apex",
    "value-wildcard",
  ]);

  await solver.cleanup(apex);
  await solver.cleanup(wildcard);
  assert.equal(records.size, 0);
});

test("cleanupAll after acme-love already ran cleanup does not fail", async () => {
  const records = fakeCloudflare();
  const solver = createCloudflareDns01Solver({ apiToken: "t", zoneId: "z" });
  await solver.setDns(apex);
  await solver.cleanup(apex); // what solveDns01 does
  await solver.cleanupAll();
  assert.equal(records.size, 0);
});
