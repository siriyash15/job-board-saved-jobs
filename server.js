// A small job board: a JSON API and one page. Run with `npm start`.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { findJob, loadJobs, searchJobs } from "./lib/jobs.js";
import {
  DEFAULT_SAVED_JOBS_PATH,
  loadSavedJobIds,
  removeSavedJobId,
  saveJobId
} from "./lib/saved-jobs.js";

const PORT = Number(process.env.PORT ?? 3000);
const DEFAULT_JOBS_PATH = new URL("./jobs.json", import.meta.url);
const MAX_BODY_BYTES = 1024 * 64;

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function readJsonBody(req) {
  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), "utf8");
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      const err = new Error("Request body too large");
      err.status = 400;
      throw err;
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString("utf8").replace(/^\uFEFF/, "").trim();
  if (!raw) {
    const err = new Error("Request body is required");
    err.status = 400;
    throw err;
  }

  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error("Invalid JSON body");
    err.status = 400;
    throw err;
  }
}

export function createApp({
  jobsPath = DEFAULT_JOBS_PATH,
  savedJobsPath = DEFAULT_SAVED_JOBS_PATH
} = {}) {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");

      if (req.method === "GET" && url.pathname === "/api/jobs") {
        const jobs = await loadJobs(jobsPath);
        return sendJson(res, 200, searchJobs(jobs, url.searchParams.get("q")));
      }

      if (req.method === "GET" && url.pathname === "/api/saved") {
        const [jobs, savedIds] = await Promise.all([
          loadJobs(jobsPath),
          loadSavedJobIds(savedJobsPath)
        ]);
        const savedJobs = savedIds
          .map((id) => findJob(jobs, id))
          .filter((job) => job !== null);
        return sendJson(res, 200, savedJobs);
      }

      if (req.method === "POST" && url.pathname === "/api/saved") {
        let body;
        try {
          body = await readJsonBody(req);
        } catch (err) {
          return sendJson(res, err.status ?? 400, { error: err.message });
        }

        if (!body || typeof body !== "object" || Array.isArray(body) || typeof body.jobId !== "string") {
          return sendJson(res, 400, { error: "Invalid request body: jobId must be a non-empty string" });
        }

        const jobId = body.jobId.trim();
        if (!jobId) {
          return sendJson(res, 400, { error: "Invalid request body: jobId must not be empty" });
        }

        const jobs = await loadJobs(jobsPath);
        const job = findJob(jobs, jobId);
        if (!job) {
          return sendJson(res, 404, { error: "Job not found" });
        }

        const result = await saveJobId(jobId, savedJobsPath);
        if (result.alreadySaved) {
          return sendJson(res, 200, {
            saved: true,
            alreadySaved: true,
            message: "Job is already saved",
            job
          });
        }

        return sendJson(res, 201, {
          saved: true,
          alreadySaved: false,
          message: "Job saved",
          job
        });
      }

      if (req.method === "DELETE" && (url.pathname === "/api/saved" || url.pathname.startsWith("/api/saved/"))) {
        if (url.pathname === "/api/saved" || url.pathname === "/api/saved/") {
          return sendJson(res, 400, { error: "Job ID is required" });
        }

        const rawId = url.pathname.slice("/api/saved/".length);
        let jobId;
        try {
          jobId = decodeURIComponent(rawId).trim();
        } catch {
          return sendJson(res, 400, { error: "Invalid job ID" });
        }

        if (!jobId || jobId.includes("/")) {
          return sendJson(res, 400, { error: "Invalid job ID" });
        }

        const result = await removeSavedJobId(jobId, savedJobsPath);
        if (!result.removed) {
          return sendJson(res, 404, { error: "Saved job not found" });
        }

        return sendJson(res, 200, { removed: true, jobId });
      }

      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/app.js")) {
        const file = url.pathname === "/" ? "index.html" : "app.js";
        const type = file.endsWith(".html") ? "text/html" : "text/javascript";
        const body = await readFile(new URL(`./public/${file}`, import.meta.url));
        res.writeHead(200, { "content-type": `${type}; charset=utf-8` });
        return res.end(body);
      }

      sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      console.error(err);
      sendJson(res, 500, { error: "Something went wrong" });
    }
  });
}

// Started directly (npm start), not imported by a test.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApp().listen(PORT, () => console.log(`Job board on http://localhost:${PORT}`));
}
