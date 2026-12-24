const list = document.getElementById("jobs");
const jobsEmpty = document.getElementById("jobs-empty");
const search = document.getElementById("search");
const savedList = document.getElementById("saved-jobs");
const savedEmpty = document.getElementById("saved-empty");
const savedCount = document.getElementById("saved-count");
const feedback = document.getElementById("feedback");

let currentJobs = [];
let savedJobs = [];
const inFlightSaveIds = new Set();

function showFeedback(message, type = "success") {
  feedback.textContent = message;
  feedback.className = `feedback visible ${type}`;
}

function createJobContent(job) {
  const info = document.createElement("div");
  info.className = "job-info";

  const title = document.createElement("span");
  title.className = "job-title";
  title.textContent = job.title;

  const meta = document.createElement("span");
  meta.className = "job-meta";
  meta.textContent = `${job.company} · ${job.location} · Rs ${job.stipend.toLocaleString("en-IN")}/month`;

  info.append(title, meta);
  return info;
}

function renderJobs() {
  const savedIds = new Set(savedJobs.map((job) => job.id));
  list.innerHTML = "";
  jobsEmpty.hidden = currentJobs.length > 0;

  for (const job of currentJobs) {
    const li = document.createElement("li");
    const isSaved = savedIds.has(job.id);

    const button = document.createElement("button");
    button.type = "button";
    button.className = isSaved ? "saved" : "";
    button.textContent = isSaved ? "Saved ✓" : "Save";
    button.setAttribute("aria-pressed", String(isSaved));
    button.setAttribute("aria-label", isSaved ? `${job.title} is already saved` : `Save ${job.title}`);
    button.addEventListener("click", () => handleSave(job, button));

    li.append(createJobContent(job), button);
    list.append(li);
  }
}

function renderSavedJobs() {
  savedList.innerHTML = "";
  savedCount.textContent = String(savedJobs.length);
  savedEmpty.hidden = savedJobs.length > 0;

  for (const job of savedJobs) {
    const li = document.createElement("li");

    const button = document.createElement("button");
    button.type = "button";
    button.className = "remove-btn";
    button.textContent = "Remove";
    button.setAttribute("aria-label", `Remove ${job.title} from saved jobs`);
    button.addEventListener("click", () => handleRemove(job));

    li.append(createJobContent(job), button);
    savedList.append(li);
  }
}

async function loadJobs(query = "") {
  try {
    const res = await fetch(`/api/jobs?q=${encodeURIComponent(query)}`);
    if (!res.ok) throw new Error("Failed to load jobs");
    currentJobs = await res.json();
    renderJobs();
  } catch (err) {
    showFeedback(err.message || "Could not load jobs.", "error");
  }
}

async function loadSavedJobs() {
  try {
    const res = await fetch("/api/saved");
    if (!res.ok) throw new Error("Failed to load saved jobs");
    savedJobs = await res.json();
    renderSavedJobs();
    renderJobs();
  } catch (err) {
    showFeedback(err.message || "Could not load saved jobs.", "error");
  }
}

async function handleSave(job, button) {
  if (savedJobs.some((saved) => saved.id === job.id)) {
    showFeedback("This job is already saved.", "info");
    return;
  }
  if (inFlightSaveIds.has(job.id)) {
    return;
  }

  inFlightSaveIds.add(job.id);
  button.disabled = true;

  try {
    const res = await fetch("/api/saved", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: job.id })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Could not save job.");
    }
    await loadSavedJobs();
    if (data.alreadySaved) {
      showFeedback("This job is already saved.", "info");
    } else {
      showFeedback(`Saved "${job.title}".`, "success");
    }
  } catch (err) {
    showFeedback(err.message || "Could not save job.", "error");
  } finally {
    inFlightSaveIds.delete(job.id);
    button.disabled = false;
  }
}

async function handleRemove(job) {
  try {
    const res = await fetch(`/api/saved/${encodeURIComponent(job.id)}`, {
      method: "DELETE"
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Could not remove saved job.");
    }
    await loadSavedJobs();
    showFeedback(`Removed "${job.title}" from saved jobs.`, "success");
  } catch (err) {
    showFeedback(err.message || "Could not remove saved job.", "error");
  }
}

search.addEventListener("input", () => loadJobs(search.value));

await Promise.all([loadJobs(), loadSavedJobs()]);
