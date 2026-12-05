import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Search,
  SlidersHorizontal,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Bell,
  BriefcaseBusiness,
  ClipboardList,
  Compass,
  Scale,
  ShieldCheck,
  Globe2,
} from "lucide-react";
import { api, errorText, keyOf, useLoad } from "../components/opportunities/api";
import { JobCard } from "../components/opportunities/JobCard";
import { VerifyPost } from "../components/opportunities/Review";
import { Alerts, Comparison, Tracker } from "../components/opportunities/Workspace";
import "./Opportunities.css";

const presets = {
  "Recommended for you": { sort: "Relevant" },
  "Internships in India": { role: "", type: "Internship", market: "India only" },
  "India · internships and fresher roles": { role: "", level: "Fresher", market: "India only" },
  "Latest opportunities": { role: "", sort: "Recent" },
  "Best matches": { role: "", sort: "Profile match" },
  "Fresher-friendly jobs": { role: "", level: "Fresher" },
  "Remote internships": { role: "", type: "Internship", mode: "Remote" },
  "Low-risk opportunities": { role: "", lowRisk: "true" },
  "Official company openings": { role: "", official: "true" },
  "Closing soon": { role: "", closing: "14", sort: "Deadline" },
};
const selects = {
  type: ["Opportunity type", "Jobs", "Internship", "Full-time", "Part-time", "Contract"],
  mode: ["Work mode", "Remote", "Hybrid", "On-site"],
  level: ["Experience", "Fresher", "Experienced"],
  currency: ["Pay currency", "INR", "USD", "EUR", "GBP", "$"],
  period: ["Pay period", "month", "year", "week", "hour"],
  sort: ["Sort by", "Relevant", "Recent", "Authenticity", "Salary", "Profile match", "Deadline"],
};
const fields = {
  location: "Location",
  skill: "Required skills",
  graduation: "Graduation year",
  duration: "Internship duration",
  companyType: "Company type",
  minPay: "Minimum pay",
  maxPay: "Maximum pay",
  minScore: "Minimum authenticity",
  minMatch: "Minimum profile match",
  since: "Posted in last N days",
  closing: "Deadline in next N days",
};
const numeric = new Set(["graduation", "minPay", "maxPay", "minScore", "minMatch", "since", "closing"]);
const sections = [
  ["Discover", "Discover", Compass],
  ["Saved jobs", "Saved jobs", Bookmark],
  ["Application tracker", "Application tracker", ClipboardList],
  ["Job alerts", "Job alerts", Bell],
  ["Compare jobs", "Compare jobs", Scale],
];
function EmptyOpenings({ icon: Icon, title, children, action, onAction }) {
  return (
    <section className="op-panel op-empty">
      <span className="op-heading-icon" aria-hidden="true">
        <Icon size={22} />
      </span>
      <h3>{title}</h3>
      <p>{children}</p>
      <button onClick={onAction}>{action}</button>
    </section>
  );
}

function SearchTools({ filters, role, onSearch }) {
  const [advanced, setAdvanced] = useState(false),
    [draft, setDraft] = useState(null),
    [working, setWorking] = useState(false),
    [error, setError] = useState("");
  const roleInput = draft ?? filters.role ?? role ?? "";
  function quick(key, v) {
    onSearch({ ...filters, role: roleInput, [key]: filters[key] === v ? "" : v, page: "1" });
  }
  async function submit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      next = { ...filters, role: roleInput.trim(), page: "1" };
    if (advanced) {
      for (const k of [...Object.keys(selects), ...Object.keys(fields)])
        next[k] = String(f.get(k) || "").trim();
      next.includeUnknownBatch = f.has("includeUnknownBatch") ? "true" : "";
      next.official = f.has("official") ? "true" : "";
    }
    setError("");
    setWorking(true);
    try {
      if (
        /\b(find|jobs?|intern(?:ship)?s?|graduates?|stipend above|salary above|lpa|worldwide|globally|indian companies|in india|remote|hybrid|on[- ]site|full[- ]time|part[- ]time)\b/i.test(
          roleInput,
        )
      ) {
        const result = await api("post", "/tools/intent", { query: roleInput });
        for (const [k, v] of Object.entries(result.filters))
          if (k === "role" || (v && k !== "page")) next[k] = String(v);
      }
      if ((next.sort === "Salary" || next.minPay || next.maxPay) && (!next.currency || !next.period))
        throw new Error("Choose a pay currency and period in Filters.");
      onSearch(next);
      if (next.role) api("post", "/workspace/history", { role: next.role }).catch(() => {});
    } catch (e) {
      setError(e.response ? errorText(e) : e.message);
    } finally {
      setWorking(false);
    }
  }
  return (
    <>
      <form onSubmit={submit}>
        <div className="op-searchrow">
          <div className="op-search">
            <Search size={18} aria-hidden="true" />
            <input
              aria-label="Search roles or describe an opportunity"
              value={roleInput}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={200}
              placeholder="Search a role, skill or internship…"
            />
          </div>
          <button className="op-primary op-search-submit" type="submit" disabled={working}>
            Search
          </button>
          <button
            type="button"
            className="op-filter"
            aria-expanded={advanced}
            onClick={() => setAdvanced(!advanced)}
          >
            <SlidersHorizontal size={17} />
            Filters
          </button>
        </div>
        {advanced && (
          <section className="op-panel">
            <div className="op-fields">
              {Object.entries(selects).map(([k, [label, ...vals]]) => (
                <label key={k}>
                  {label}
                  <select name={k} defaultValue={filters[k] || ""}>
                    <option value="">Any</option>
                    {vals.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
              ))}
              {Object.entries(fields).map(([k, label]) => (
                <label key={k}>
                  {label}
                  <input
                    type={numeric.has(k) ? "number" : "text"}
                    min={numeric.has(k) ? 0 : undefined}
                    name={k}
                    maxLength={100}
                    defaultValue={filters[k] || ""}
                  />
                </label>
              ))}
            </div>
            <label className="op-check">
              <input type="checkbox" name="includeUnknownBatch" defaultChecked={filters.includeUnknownBatch === "true"} />
              Include unspecified batches when filtering by graduation year
            </label>
            <label className="op-check">
              <input type="checkbox" name="official" defaultChecked={filters.official === "true"} />
              Official employer boards
            </label>
            <div className="op-row">
              <button className="op-primary" disabled={working}>
                Apply filters
              </button>
              <button type="button" onClick={() => onSearch({ role: "" })}>
                Clear all
              </button>
            </div>
          </section>
        )}
        {working && <p role="status">Interpreting search…</p>}
        {error && <p role="alert">{error}</p>}
      </form>
      <div className="op-chips">
        {[
          ["Indian companies", "indianEmployer", "true"],
          ["Internship", "type", "Internship"],
          ["Remote", "mode", "Remote"],
          ["Low risk only", "lowRisk", "true"],
        ].map(([label, k, v]) => (
          <button aria-pressed={filters[k] === v} key={k} onClick={() => quick(k, v)}>
            {label}
          </button>
        ))}
      </div>
    </>
  );
}

export default function Opportunities() {
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState("Discover"),
    [revision, refresh] = useState(0),
    [retry, setRetry] = useState(0);
  const [compared, setCompared] = useState([]),
    [pending, setPending] = useState(null),
    [feedback, setFeedback] = useState("");
  const workspace = useLoad("/workspace", revision),
    result = useLoad("/?" + params, retry);
  const filters = Object.fromEntries(params),
    data = result.data,
    state = workspace.data;
  const saved = new Set(state?.entries.map((e) => e.key) || []);
  function search(next) {
    const clean = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (k === "role" || (v && v !== "false")) clean.set(k, v);
    setParams(clean);
    setTab("Discover");
  }
  async function save(job) {
    const key = keyOf(job);
    if (saved.has(key) && !window.confirm("Remove this opening and its application history?")) return;
    setPending(key);
    try {
      await api(saved.has(key) ? "delete" : "put", "/workspace/" + key, {});
      refresh((n) => n + 1);
      setFeedback(saved.has(key) ? "Opening removed." : "Opening saved.");
    } catch (e) {
      setFeedback(errorText(e));
    } finally {
      setPending(null);
    }
  }
  function compare(job) {
    if (compared.some((j) => keyOf(j) === keyOf(job)))
      setCompared(compared.filter((j) => keyOf(j) !== keyOf(job)));
    else if (compared.length < 3) setCompared([...compared, job]);
    else setFeedback("Choose up to three openings to compare.");
  }
  const card = (j) => (
    <JobCard
      key={keyOf(j)}
      job={j}
      saved={saved.has(keyOf(j))}
      busy={!state || pending !== null}
      onSave={save}
      onCompare={compare}
      compared={compared.some((v) => keyOf(v) === keyOf(j))}
    />
  );
  const visibleSaved = state?.entries.map((e) => ({
    ...e.job,
    verification: e.job.verification,
    match: e.job.match || { percent: null, matched: [], missing: [] },
  }));
  return (
    <section className="op" aria-label="Jobs and internships">
      <header className="op-header">
        <div className="op-heading">
          <div className="op-heading-icon" aria-hidden="true">
            <BriefcaseBusiness size={24} />
          </div>
          <div>
            <h1>Jobs &amp; internships</h1>
            <p>Explore openings in India and worldwide, and track your applications.</p>
          </div>
        </div>
        <button
          className="op-verify-button"
          aria-pressed={tab === "Verify a Job Post"}
          onClick={() => setTab("Verify a Job Post")}
        >
          <ShieldCheck size={17} /> Verify a job post
        </button>
      </header>
      <nav className="op-menu" aria-label="Opportunity sections">
        {sections.map(([section, label, Icon]) => (
          <button
            key={section}
            aria-current={tab === section ? "page" : undefined}
            onClick={() => setTab(section)}
          >
            <Icon size={16} aria-hidden="true" />
            {label}
            {section === "Saved jobs" && saved.size > 0 && <span>{saved.size}</span>}
            {section === "Compare jobs" && compared.length > 0 && <span>{compared.length}</span>}
          </button>
        ))}
      </nav>
      {feedback && (
        <div className="op-feedback" role="status">
          {feedback}
          <button aria-label="Dismiss" onClick={() => setFeedback("")}>
            ×
          </button>
        </div>
      )}
      {tab === "Discover" && (
        <>
          <div className="op-search-panel">
            <SearchTools key={params.toString()} filters={filters} role={data?.role} onSearch={search} />
          </div>
          <div className="op-results">
            <h2>Openings {data && <span className="op-count">{data.total.toLocaleString()}</span>}</h2>
            <div className="op-row">
              <label className="op-market">
                <Globe2 size={15} aria-hidden="true" />
                <span className="sr-only">Job market</span>
                <select
                  value={filters.market || "India first"}
                  onChange={(e) => search({ ...filters, market: e.target.value, page: 1 })}
                >
                  {["India first", "India only", "Worldwide"].map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </label>
              <select
                aria-label="Browse collections"
                value=""
                onChange={(e) => {
                  if (e.target.value)
                    search({
                      market: filters.market,
                      indianEmployer: filters.indianEmployer,
                      ...presets[e.target.value],
                    });
                }}
              >
                <option value="">Browse collections</option>
                {Object.keys(presets).map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </div>
          </div>
          {data?.sources.some((s) => s.delayed) && (
            <p className="op-muted">
              Refresh delayed ·{" "}
              {data.sources
                .filter((s) => s.delayed)
                .map((s) => s.company)
                .join(", ")}
            </p>
          )}
          {!data && !result.error && (
            <div className="op-skeleton" role="status" aria-label="Loading opportunities">
              <i />
              <i />
              <i />
            </div>
          )}
          {result.error && (
            <p role="alert">
              {result.error} <button onClick={() => setRetry((n) => n + 1)}>Retry</button>
            </p>
          )}
          {!!data?.jobs.length && <div className="op-listings">{data.jobs.map(card)}</div>}
          {data?.jobs.length === 0 && (
            <EmptyOpenings
              icon={Search}
              title="No matching openings"
              action="Browse all openings"
              onAction={() => search({ role: "" })}
            >
              Try a broader role or remove a filter.
            </EmptyOpenings>
          )}
          {data?.pages > 1 && (
            <nav className="op-pages">
              <button
                aria-label="Previous page"
                disabled={data.page === 1}
                onClick={() => search({ ...filters, page: data.page - 1 })}
              >
                <ChevronLeft size={18} />
              </button>
              Page {data.page} of {data.pages}
              <button
                aria-label="Next page"
                disabled={data.page >= data.pages}
                onClick={() => search({ ...filters, page: data.page + 1 })}
              >
                <ChevronRight size={18} />
              </button>
            </nav>
          )}
        </>
      )}
      {tab === "Verify a Job Post" && (
        <VerifyPost savedChecks={state?.savedChecks} onSaved={() => refresh((n) => n + 1)} />
      )}
      {tab === "Compare jobs" && (
        <>
          <h2>Compare jobs</h2>
          {compared.length ? (
            <Comparison jobs={compared} remove={compare} />
          ) : (
            <EmptyOpenings
              icon={Scale}
              title="Choose openings to compare"
              action="Discover openings"
              onAction={() => setTab("Discover")}
            >
              Select Compare opening in the details of up to three jobs.
            </EmptyOpenings>
          )}
        </>
      )}
      {["Saved jobs", "Application tracker", "Job alerts"].includes(tab) && !state && (
        <p role="status">
          {workspace.error || "Loading your workspace…"}{" "}
          {workspace.error && <button onClick={() => refresh((n) => n + 1)}>Retry</button>}
        </p>
      )}
      {tab === "Saved jobs" && state && (
        <>
          <h2>Saved jobs</h2>
          {!!saved.size && <div className="op-listings">{visibleSaved.map(card)}</div>}
          {!saved.size && (
            <EmptyOpenings
              icon={Bookmark}
              title="No saved jobs yet"
              action="Discover openings"
              onAction={() => setTab("Discover")}
            >
              Use the bookmark on an opening to keep it here.
            </EmptyOpenings>
          )}
        </>
      )}
      {tab === "Application tracker" && state && (
        <>
          <h2>Application tracker</h2>
          <Tracker state={state} refresh={() => refresh((n) => n + 1)} />
        </>
      )}
      {tab === "Job alerts" && state && (
        <Alerts
          state={state}
          filters={{ ...filters, role: filters.role ?? data?.role ?? "" }}
          refresh={() => refresh((n) => n + 1)}
        />
      )}
    </section>
  );
}
