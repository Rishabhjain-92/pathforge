import { Link } from "react-router-dom";
import { useState } from "react";
import { displayDate, keyOf, useAction } from "./api";

function localDate(value) {
  if (!value) return "";
  const d = new Date(value);
  return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
function TrackerEntry({ entry, statuses, onChange }) {
  const action = useAction();
  async function save(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = { status: f.get("status"), notes: f.get("notes"), version: entry.updatedAt };
    for (const name of ["appliedAt", "interviewAt", "remindAt"])
      body[name] = f.get(name) ? new Date(f.get(name)).toISOString() : null;
    if (await action.run("patch", "/workspace/" + entry.key, body)) onChange();
  }
  return (
    <details className="op-panel">
      <summary>
        <strong>{entry.job.title}</strong> · {entry.job.company} · {entry.status}
      </summary>
      <form className="op-form" onSubmit={save}>
        <label>
          Status
          <select name="status" defaultValue={entry.status}>
            {statuses.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          Notes
          <textarea name="notes" maxLength={3000} defaultValue={entry.notes} />
        </label>
        <div className="op-fields">
          {[
            ["appliedAt", "Application date"],
            ["interviewAt", "Interview date"],
            ["remindAt", "Remind me"],
          ].map(([k, l]) => (
            <label key={k}>
              {l}
              <input type="datetime-local" name={k} defaultValue={localDate(entry[k])} />
            </label>
          ))}
        </div>
        <button disabled={action.busy} className="op-primary">
          Save changes
        </button>
        {action.error && <p role="alert">{action.error}</p>}
      </form>
      {!!entry.listingChanges?.length && <h3>Opening updates</h3>}
      {entry.listingChanges?.slice().reverse().map(event => (
        <div key={event.at}><strong>{displayDate(event.at)}</strong>
          {event.fields.map(f => <p key={f.label}>{f.label} · {f.from} → {f.to}</p>)}
        </div>
      ))}
      <h3>Application history</h3>
      {entry.history.map((event, i) => (
        <p key={i}>
          {displayDate(event.at)} · {event.status}
        </p>
      ))}
    </details>
  );
}
export function Tracker({ state, refresh }) {
  const counts = [
    ["Saved", state.entries.filter((x) => x.status === "Saved").length],
    ["Applications", state.entries.filter((x) => x.status !== "Saved").length],
    [
      "Pending",
      state.entries.filter((x) => ["Applied", "Application Under Review", "Shortlisted"].includes(x.status))
        .length,
    ],
    [
      "Upcoming interviews",
      state.entries.filter((x) => x.status === "Interview Scheduled" && new Date(x.interviewAt) > new Date())
        .length,
    ],
    ["Offers", state.entries.filter((x) => ["Offer Received", "Selected"].includes(x.status)).length],
  ];
  return (
    <>
      <div className="op-summary">
        {counts.map(([k, n]) => (
          <div key={k}>
            <strong>{n}</strong>
            <span>{k}</span>
          </div>
        ))}
      </div>
      {state.entries.map((e) => (
        <TrackerEntry key={e.key + e.updatedAt} entry={e} statuses={state.statuses} onChange={refresh} />
      ))}
      {!state.entries.length && <p>Save an opening to track your application and set a reminder.</p>}
    </>
  );
}
export function Alerts({ state, filters, refresh }) {
  const action = useAction();
  const [email, setEmail] = useState(Boolean(state.alert?.email));
  const [frequency, setFrequency] = useState(state.alert?.frequency || "new");
  const [confirmation, setConfirmation] = useState(false);
  async function change(enabled) {
    const selected = Object.fromEntries(
      Object.entries(filters)
        .filter(([k, v]) => k !== "page" && v !== "" && v != null)
        .map(([k, v]) => [k, String(v)]),
    );
    if (
      await action.run("put", "/workspace/alert", {
        enabled,
        frequency,
        email: enabled && email,
        filters: selected,
      })
    )
      refresh();
  }
  return (
    <>
      <div className="op-panel">
        <h2>Job alerts</h2>
        <p>
          Choose when to hear about matching openings. Saved openings with a published deadline also get
          reminders.
        </p>
        <p>
          <strong>Current search</strong> ·{" "}
          {Object.entries(filters)
            .filter(([k, v]) => v && k !== "page")
            .map(([k, v]) => k + " = " + v)
            .join(" · ") || "All openings"}
        </p>
        <p>
          <strong>Active alert</strong> ·{" "}
          {state.alert
            ? Object.entries(state.alert.filters)
                .filter(([k, v]) => v && k !== "page")
                .map(([k, v]) => k + " = " + v)
                .join(" · ") || "All openings"
            : "Off"}
        </p>
        <label>
          Notify me
          <select value={frequency} onChange={(e) => setFrequency(e.target.value)}>
            <option value="new">When new matches arrive</option>
            <option value="daily">Daily summary</option>
          </select>
        </label>
        <label className="op-check">
          <input
            type="checkbox"
            checked={email}
            disabled={!state.emailAvailable}
            onChange={(e) => setEmail(e.target.checked)}
          />
          Email summaries {state.emailAvailable ? "" : "(delivery unconfigured)"}
        </label>
        <div className="op-row">
          <button className="op-primary" disabled={action.busy} onClick={() => change(true)}>
            Save search alert
          </button>
          {state.alert && <button onClick={() => change(false)}>Turn off alert</button>}
        </div>
      </div>
      <section className="op-panel">
        <h2>Notifications</h2>
        {state.notices.length ? (
          state.notices.map((n) => (
            <article key={n._id}>
              <h3>
                {!n.read && "● "}
                {n.title}
              </h3>
              <p className="op-pre">{n.text}</p>
            </article>
          ))
        ) : (
          <p>No notifications yet.</p>
        )}
        {state.notices.some((n) => !n.read) && (
          <button
            onClick={async () => {
              await action.run("patch", "/workspace/notices", {});
              refresh();
            }}
          >
            Mark as read
          </button>
        )}
      </section>
      <details>
        <summary>Opportunity data controls</summary>
        <p>Delete your saved jobs, application history, reports, alerts and search preferences.</p>
        <button
          onClick={async () => {
            if (!confirmation) {
              setConfirmation(true);
              return;
            }
            await action.run("delete", "/workspace");
            refresh();
            setConfirmation(false);
          }}
        >
          {confirmation ? "Confirm deletion" : "Delete opportunity data"}
        </button>
        {confirmation && <button onClick={() => setConfirmation(false)}>Cancel</button>}
      </details>
      {action.error && <p role="alert">{action.error}</p>}
    </>
  );
}
export function Comparison({ jobs, remove }) {
  const rows = [
    ["Company", (j) => j.company],
    ["Location", (j) => j.location],
    ["Pay", (j) => j.salary?.summary || j.salary?.label],
    ["Employer pay wording", (j) => j.salary?.label],
    ["Listed skills", (j) => j.skills?.join(", ")],
    ["Qualifications", (j) => j.qualifications],
    ["Authenticity", (j) => j.verification.risk + " · " + (j.verification.score ?? "—")],
    ["Profile match", (j) => (j.match.percent != null ? j.match.percent + "%" : null)],
    ["Deadline", (j) => displayDate(j.closesAt)],
  ];
  return (
    <div className="op-table">
      {jobs.length === 2 && <Link className="op-primary" to="/forgeai" state={{ openings: jobs.map(keyOf) }}>Compare with ForgeAI</Link>}
      {jobs.length === 3 && <p>Remove one opening to compare a pair with ForgeAI.</p>}
      <table>
        <thead>
          <tr>
            <th>Compare</th>
            {jobs.map((j) => (
              <th key={keyOf(j)}>
                {j.title}
                <button onClick={() => remove(j)}>Remove</button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, read]) => (
            <tr key={label}>
              <th>{label}</th>
              {jobs.map((j) => (
                <td key={keyOf(j)}>{read(j) || "Not specified"}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
