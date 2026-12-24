// Persistent storage for saved job IDs using a JSON file.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_SAVED_JOBS_PATH = new URL("../data/saved-jobs.json", import.meta.url);

function toFsPath(filePath) {
  return filePath instanceof URL ? fileURLToPath(filePath) : filePath;
}

function normalizeIds(data) {
  if (!Array.isArray(data)) return [];
  const seen = new Set();
  const result = [];
  for (const item of data) {
    if (typeof item === "string") {
      const trimmed = item.trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        result.push(trimmed);
      }
    }
  }
  return result;
}

/** Ensure the storage directory and file exist, returning the saved job IDs. */
export async function loadSavedJobIds(filePath = DEFAULT_SAVED_JOBS_PATH) {
  const fsPath = toFsPath(filePath);
  try {
    const raw = await readFile(fsPath, "utf8");
    if (!raw.trim()) return [];
    const parsed = JSON.parse(raw);
    return normalizeIds(parsed);
  } catch (err) {
    if (err.code === "ENOENT") {
      await mkdir(dirname(fsPath), { recursive: true });
      await writeFile(fsPath, "[]\n", "utf8");
      return [];
    }
    if (err instanceof SyntaxError) {
      return [];
    }
    throw err;
  }
}

/** Persist a deduplicated list of job IDs to the JSON storage file. */
export async function writeSavedJobIds(ids, filePath = DEFAULT_SAVED_JOBS_PATH) {
  const fsPath = toFsPath(filePath);
  const uniqueIds = normalizeIds(ids);
  await mkdir(dirname(fsPath), { recursive: true });
  await writeFile(fsPath, `${JSON.stringify(uniqueIds, null, 2)}\n`, "utf8");
  return uniqueIds;
}

/** Save a job ID if it is not already present. */
export async function saveJobId(jobId, filePath = DEFAULT_SAVED_JOBS_PATH) {
  const ids = await loadSavedJobIds(filePath);
  if (ids.includes(jobId)) {
    return { saved: false, alreadySaved: true, ids };
  }
  const updated = await writeSavedJobIds([...ids, jobId], filePath);
  return { saved: true, alreadySaved: false, ids: updated };
}

/** Remove a saved job ID if present. */
export async function removeSavedJobId(jobId, filePath = DEFAULT_SAVED_JOBS_PATH) {
  const ids = await loadSavedJobIds(filePath);
  if (!ids.includes(jobId)) {
    return { removed: false, ids };
  }
  const updated = await writeSavedJobIds(
    ids.filter((id) => id !== jobId),
    filePath
  );
  return { removed: true, ids: updated };
}
