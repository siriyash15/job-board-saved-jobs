import { test } from "node:test";
import assert from "node:assert/strict";

function createMockElement(tagName = "div", id = "") {
  const el = {
    tagName: tagName.toUpperCase(),
    id,
    className: "",
    textContent: "",
    hidden: false,
    disabled: false,
    type: "",
    value: "",
    children: [],
    attributes: new Map(),
    listeners: new Map(),
    set innerHTML(val) {
      if (val === "") {
        this.children = [];
      }
    },
    get innerHTML() {
      return "";
    },
    append(...nodes) {
      this.children.push(...nodes);
    },
    setAttribute(name, value) {
      this.attributes.set(name, String(value));
    },
    getAttribute(name) {
      return this.attributes.get(name) ?? null;
    },
    addEventListener(event, handler) {
      if (!this.listeners.has(event)) {
        this.listeners.set(event, []);
      }
      this.listeners.get(event).push(handler);
    },
    async trigger(event) {
      const handlers = this.listeners.get(event) ?? [];
      for (const handler of handlers) {
        await handler({ target: this });
      }
    }
  };
  return el;
}

async function withMockBrowser({ jobs, initialSavedIds = [], postOverride = null }, fn) {
  const savedIds = [...initialSavedIds];
  const fetchCalls = [];

  const elements = new Map([
    ["jobs", createMockElement("ul", "jobs")],
    ["jobs-empty", createMockElement("p", "jobs-empty")],
    ["search", createMockElement("input", "search")],
    ["saved-jobs", createMockElement("ul", "saved-jobs")],
    ["saved-empty", createMockElement("p", "saved-empty")],
    ["saved-count", createMockElement("span", "saved-count")],
    ["feedback", createMockElement("p", "feedback")]
  ]);

  const prevDocument = globalThis.document;
  const prevFetch = globalThis.fetch;

  globalThis.document = {
    getElementById(id) {
      return elements.get(id) ?? null;
    },
    createElement(tag) {
      return createMockElement(tag);
    }
  };

  globalThis.fetch = async (url, options = {}) => {
    const method = (options.method ?? "GET").toUpperCase();
    fetchCalls.push({ url, method, body: options.body ?? null });

    if (method === "GET" && url.startsWith("/api/jobs")) {
      return { ok: true, status: 200, json: async () => jobs };
    }

    if (method === "GET" && url === "/api/saved") {
      const list = savedIds
        .map((id) => jobs.find((j) => j.id === id))
        .filter(Boolean);
      return { ok: true, status: 200, json: async () => list };
    }

    if (method === "POST" && url === "/api/saved") {
      if (postOverride) {
        return postOverride();
      }
      const { jobId } = JSON.parse(options.body);
      const job = jobs.find((j) => j.id === jobId);
      const alreadySaved = savedIds.includes(jobId);
      if (!alreadySaved) {
        savedIds.push(jobId);
      }
      return {
        ok: true,
        status: alreadySaved ? 200 : 201,
        json: async () => ({ saved: true, alreadySaved, job })
      };
    }

    if (method === "DELETE" && url.startsWith("/api/saved/")) {
      const jobId = decodeURIComponent(url.slice("/api/saved/".length));
      const idx = savedIds.indexOf(jobId);
      if (idx === -1) {
        return { ok: false, status: 404, json: async () => ({ error: "Saved job not found" }) };
      }
      savedIds.splice(idx, 1);
      return { ok: true, status: 200, json: async () => ({ removed: true, jobId }) };
    }

    throw new Error(`Unexpected fetch: ${method} ${url}`);
  };

  try {
    const cacheBust = `${Date.now()}-${Math.random()}`;
    await import(`../public/app.js?t=${cacheBust}`);
    await fn({ elements, fetchCalls, savedIds });
  } finally {
    globalThis.document = prevDocument;
    globalThis.fetch = prevFetch;
  }
}

const sampleJobs = [
  { id: "j1", title: "Data Analyst Intern", company: "Brightlane Retail", location: "Remote", stipend: 12000 },
  { id: "j2", title: "Frontend Developer Intern", company: "Kite Learning", location: "Pune", stipend: 15000 }
];

test("Save button updates to Saved ✓, stays clickable, prevents duplicate POST, and restores on Remove", async () => {
  await withMockBrowser({ jobs: sampleJobs }, async ({ elements, fetchCalls }) => {
    const jobsList = elements.get("jobs");
    const savedList = elements.get("saved-jobs");
    const savedCount = elements.get("saved-count");
    const feedback = elements.get("feedback");

    // Initially unsaved -> "Save"
    let firstButton = jobsList.children[0].children[1];
    assert.equal(firstButton.textContent, "Save");
    assert.equal(firstButton.className, "");
    assert.equal(firstButton.disabled, false);

    // Click Save -> POST /api/saved, button becomes "Saved ✓" and clickable
    await firstButton.trigger("click");
    firstButton = jobsList.children[0].children[1];
    assert.equal(firstButton.textContent, "Saved ✓");
    assert.equal(firstButton.className, "saved");
    assert.equal(firstButton.disabled, false);
    assert.equal(savedCount.textContent, "1");
    assert.equal(savedList.children.length, 1);
    assert.equal(feedback.textContent, 'Saved "Data Analyst Intern".');

    // Click already-saved button -> no duplicate POST, shows info message
    const postCountBefore = fetchCalls.filter((c) => c.method === "POST").length;
    await firstButton.trigger("click");
    const postCountAfter = fetchCalls.filter((c) => c.method === "POST").length;
    assert.equal(postCountAfter, postCountBefore);
    assert.equal(feedback.textContent, "This job is already saved.");

    // Click Remove in Saved Jobs -> restores "Save" button in main list
    const removeButton = savedList.children[0].children[1];
    await removeButton.trigger("click");
    firstButton = jobsList.children[0].children[1];
    assert.equal(firstButton.textContent, "Save");
    assert.equal(firstButton.className, "");
    assert.equal(savedCount.textContent, "0");
    assert.equal(savedList.children.length, 0);
  });
});

test("Reload restores Saved ✓ state from GET /api/saved", async () => {
  await withMockBrowser({ jobs: sampleJobs, initialSavedIds: ["j2"] }, async ({ elements }) => {
    const jobsList = elements.get("jobs");
    const savedCount = elements.get("saved-count");

    const j1Btn = jobsList.children[0].children[1];
    const j2Btn = jobsList.children[1].children[1];

    assert.equal(j1Btn.textContent, "Save");
    assert.equal(j2Btn.textContent, "Saved ✓");
    assert.equal(j2Btn.className, "saved");
    assert.equal(j2Btn.disabled, false);
    assert.equal(savedCount.textContent, "1");
  });
});

test("API error on Save does not change button state to Saved ✓", async () => {
  await withMockBrowser(
    {
      jobs: sampleJobs,
      postOverride: async () => ({
        ok: false,
        status: 500,
        json: async () => ({ error: "Server error" })
      })
    },
    async ({ elements }) => {
      const jobsList = elements.get("jobs");
      const feedback = elements.get("feedback");
      const firstButton = jobsList.children[0].children[1];

      await firstButton.trigger("click");
      assert.equal(firstButton.textContent, "Save");
      assert.equal(firstButton.className, "");
      assert.equal(firstButton.disabled, false);
      assert.equal(feedback.textContent, "Server error");
    }
  );
});
