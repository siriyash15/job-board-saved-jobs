import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createApp } from "../server.js";

async function startTestServer(savedJobsPath) {
  const server = createApp({ savedJobsPath });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

async function withTempServer(fn) {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "job-board-test-"));
  const savedJobsPath = path.join(tempDir, "nested", "saved-jobs.json");
  const server = await startTestServer(savedJobsPath);
  try {
    await fn({ baseUrl: server.baseUrl, savedJobsPath, tempDir });
  } finally {
    await server.close();
    await rm(tempDir, { recursive: true, force: true });
  }
}

test("GET /api/saved returns an empty array when nothing is saved", async () => {
  await withTempServer(async ({ baseUrl }) => {
    const res = await fetch(`${baseUrl}/api/saved`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), []);
  });
});

test("POST /api/saved saves a valid job and GET /api/saved returns full job details", async () => {
  await withTempServer(async ({ baseUrl }) => {
    const saveRes = await fetch(`${baseUrl}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: "j1" })
    });
    assert.equal(saveRes.status, 201);
    const saveBody = await saveRes.json();
    assert.equal(saveBody.saved, true);
    assert.equal(saveBody.alreadySaved, false);
    assert.equal(saveBody.job.id, "j1");
    assert.equal(saveBody.job.title, "Data Analyst Intern");

    const listRes = await fetch(`${baseUrl}/api/saved`);
    assert.equal(listRes.status, 200);
    const saved = await listRes.json();
    assert.equal(saved.length, 1);
    assert.deepEqual(saved[0], {
      id: "j1",
      title: "Data Analyst Intern",
      company: "Brightlane Retail",
      location: "Remote",
      stipend: 12000
    });
  });
});

test("POST /api/saved prevents duplicate saved jobs", async () => {
  await withTempServer(async ({ baseUrl, savedJobsPath }) => {
    const first = await fetch(`${baseUrl}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: "j2" })
    });
    assert.equal(first.status, 201);

    const second = await fetch(`${baseUrl}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: "j2" })
    });
    assert.equal(second.status, 200);
    const secondBody = await second.json();
    assert.equal(secondBody.alreadySaved, true);

    const listRes = await fetch(`${baseUrl}/api/saved`);
    const saved = await listRes.json();
    assert.equal(saved.length, 1);
    assert.equal(saved[0].id, "j2");

    const storedIds = JSON.parse(await readFile(savedJobsPath, "utf8"));
    assert.deepEqual(storedIds, ["j2"]);
  });
});

test("DELETE /api/saved/:jobId removes a saved job", async () => {
  await withTempServer(async ({ baseUrl }) => {
    await fetch(`${baseUrl}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: "j3" })
    });
    await fetch(`${baseUrl}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: "j4" })
    });

    const delRes = await fetch(`${baseUrl}/api/saved/j3`, { method: "DELETE" });
    assert.equal(delRes.status, 200);
    assert.deepEqual(await delRes.json(), { removed: true, jobId: "j3" });

    const listRes = await fetch(`${baseUrl}/api/saved`);
    const saved = await listRes.json();
    assert.deepEqual(saved.map((j) => j.id), ["j4"]);
  });
});

test("POST /api/saved returns 404 for an unknown job ID", async () => {
  await withTempServer(async ({ baseUrl }) => {
    for (const unknownId of ["unknown-job", "1"]) {
      const res = await fetch(`${baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: unknownId })
      });
      assert.equal(res.status, 404);
      const body = await res.json();
      assert.ok(body.error);
    }
  });
});

test("POST /api/saved handles Content-Type with charset and UTF-8 BOM", async () => {
  await withTempServer(async ({ baseUrl }) => {
    const res = await fetch(`${baseUrl}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: '\uFEFF{"jobId":"j5"}'
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.saved, true);
    assert.equal(body.job.id, "j5");
  });
});

test("POST /api/saved returns 400 for invalid or missing job IDs and malformed JSON", async () => {
  await withTempServer(async ({ baseUrl }) => {
    const cases = [
      { body: "", headers: { "content-type": "application/json" } },
      { body: "{not-json", headers: { "content-type": "application/json" } },
      { body: JSON.stringify({}), headers: { "content-type": "application/json" } },
      { body: JSON.stringify({ jobId: "" }), headers: { "content-type": "application/json" } },
      { body: JSON.stringify({ jobId: "   " }), headers: { "content-type": "application/json" } },
      { body: JSON.stringify({ jobId: 123 }), headers: { "content-type": "application/json" } }
    ];

    for (const testCase of cases) {
      const res = await fetch(`${baseUrl}/api/saved`, {
        method: "POST",
        headers: testCase.headers,
        body: testCase.body
      });
      assert.equal(res.status, 400);
      const body = await res.json();
      assert.ok(body.error);
    }
  });
});

test("DELETE /api/saved/:jobId returns 404 when job is not saved and 400 for missing ID", async () => {
  await withTempServer(async ({ baseUrl }) => {
    const notSavedRes = await fetch(`${baseUrl}/api/saved/j1`, { method: "DELETE" });
    assert.equal(notSavedRes.status, 404);

    const missingIdRes = await fetch(`${baseUrl}/api/saved/`, { method: "DELETE" });
    assert.equal(missingIdRes.status, 400);
  });
});

test("GET /api/saved handles corrupted storage safely", async () => {
  await withTempServer(async ({ baseUrl, savedJobsPath }) => {
    await fetch(`${baseUrl}/api/saved`);
    await writeFile(savedJobsPath, "{corrupted json", "utf8");

    const res = await fetch(`${baseUrl}/api/saved`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), []);
  });
});

test("saved jobs persist across server restarts", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "job-board-restart-"));
  const savedJobsPath = path.join(tempDir, "saved-jobs.json");

  let server1;
  let server2;
  try {
    server1 = await startTestServer(savedJobsPath);
    const saveRes = await fetch(`${server1.baseUrl}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: "j6" })
    });
    assert.equal(saveRes.status, 201);
    await server1.close();
    server1 = null;

    server2 = await startTestServer(savedJobsPath);
    const listRes = await fetch(`${server2.baseUrl}/api/saved`);
    assert.equal(listRes.status, 200);
    const saved = await listRes.json();
    assert.deepEqual(saved.map((j) => j.id), ["j6"]);
  } finally {
    if (server1) await server1.close();
    if (server2) await server2.close();
    await rm(tempDir, { recursive: true, force: true });
  }
});
