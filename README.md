# Job board starter

A small job board for an insiderOne work sample. It is made up: the jobs and
companies are not real.

## Run it

You need Node 20 or newer. There are no packages to install.

```
npm start      # then open http://localhost:3000
npm test       # runs the tests in test/
```

## What is here

- `server.js`: the web server. `GET /api/jobs?q=` lists jobs, `GET /` serves the page.
- `lib/jobs.js`: reading and searching the jobs. Pure functions.
- `jobs.json`: the jobs.
- `public/`: the page and its script.
- `test/`: tests, using Node's built-in test runner.

## Your task

See the work sample brief on insiderOne: add saved jobs (save, list, remove),
with tests, and add a short section to this README about what you built.

## Saved Jobs Feature

The Saved Jobs feature lets users bookmark jobs from the job listing into a dedicated **Saved Jobs** section on the same page, remove saved jobs, and keep their saved list across page reloads and server restarts.

### What it does
- Adds a **Save** button to every job card (updating to **Saved** once bookmarked so users can distinguish saved and unsaved jobs).
- Displays a separate **Saved Jobs** section with a live count, job details, a friendly empty state, and a **Remove** button for each saved job.
- Updates the UI immediately without page reloads and displays accessible status/error feedback.

### API endpoints
- `GET /api/saved` — Returns the array of full saved job objects (or `[]` when none are saved).
- `POST /api/saved` — Accepts `{ "jobId": "..." }`, validates the payload (`400` on invalid/missing `jobId`), verifies the job exists (`404` on unknown `jobId`), prevents duplicates, and persists the saved job (`201` when newly saved, `200` if already saved).
- `DELETE /api/saved/:jobId` — Removes a saved job by ID (`200` on success, `404` if not currently saved, `400` on missing/invalid ID).

### Persistent JSON storage
- Saved job IDs are stored in `data/saved-jobs.json` via `lib/saved-jobs.js`.
- The `data/` directory and `saved-jobs.json` file are created automatically on first access if missing, without overwriting existing saved data.
- Duplicate IDs are filtered out, and missing or corrupted JSON files are handled safely by falling back to an empty list instead of crashing.

### How to start and test
```bash
npm start   # starts the server on http://localhost:3000
npm test    # runs all unit and API tests with node --test
```

### Key technical decision
Saved jobs store only an array of `jobId` strings in `data/saved-jobs.json` rather than duplicating full job objects, and `GET /api/saved` joins those IDs against `jobs.json`. This keeps `jobs.json` as the single source of truth so any updates to job details are automatically reflected in saved jobs, while `createApp({ savedJobsPath })` allows tests to inject isolated temporary files without touching production data.

### What I would improve next
- Serialize concurrent file writes with a per-file async queue (or atomic temp-file + rename) to prevent race conditions under simultaneous requests.
- Support multi-user or per-browser sessions so different users do not share a single global saved list.
