import { CircleCheck, CircleAlert, ShieldAlert, ShieldCheck, ShieldQuestion } from "lucide-react";
import { useState } from "react";
import { displayDate, useAction } from "./api";

export const riskClass = (r) =>
  r === "Low risk" ? "low" : r === "High risk" ? "high" : r === "Needs verification" ? "review" : "neutral";
export function Evidence({ report, full = false, heading = true }) {
  if (!report) return null;
  return (
    <section className="op-evidence">
      {heading && <h3>{report.findings?.length ? "Detected red flags" : "Verification report"}</h3>}
      {(report.findings || []).map((f, i) => (
        <div className="op-line" key={i}>
          <CircleAlert size={15} className={f.severity === "warning" ? "high" : "review"} />
          <span>
            {f.label}
            {full && <small>{f.evidence}</small>}
          </span>
        </div>
      ))}
      {(full || !report.findings?.length) &&
        report.positives?.map((item) => (
          <div className="op-line" key={item}>
            <CircleCheck size={15} className="low" />
            {item}
          </div>
        ))}
      {full && (
        <>
          <p>
            Risk estimate · {report.confidence} confidence. {report.advice}
          </p>
          {report.missing?.map((m) => (
            <p key={m}>{m}</p>
          ))}
          {report.checkedAt && <p>Last employer check · {new Date(report.checkedAt).toLocaleString()}</p>}
          {report.reputation && (
            <p>
              {report.reputation} · {report.destination || "Destination unconfirmed"}
            </p>
          )}
          {report.aiStatus && <p>{report.aiStatus}</p>}
          {report.explanation && (
            <p>
              <strong>AI explanation</strong>
              <br />
              {report.explanation}
            </p>
          )}
          {report.sources?.map((s) => (
            <p key={s.url}>
              <a href={s.url} target="_blank" rel="noreferrer">
                {s.company} · {s.title}
              </a>{" "}
              · Checked {displayDate(s.checkedAt)}
            </p>
          ))}
          {report.related?.map((j) => (
            <p key={j.url}>
              Similar employer posting ·{" "}
              <a href={j.url} target="_blank" rel="noreferrer">
                {j.company} · {j.title}
              </a>
            </p>
          ))}
          {report.careers && (
            <a href={report.careers} target="_blank" rel="noreferrer">
              Official careers page
            </a>
          )}
        </>
      )}
    </section>
  );
}

export function VerifyPost({ job, savedChecks, onSaved }) {
  const [text, setText] = useState("");
  const [issue, setIssue] = useState("");
  const check = useAction(),
    ocr = useAction();
  async function loadFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = "";
    setIssue("");
    check.clear();
    ocr.clear();
    if (file.type === "text/plain" || /\.(txt|eml)$/i.test(file.name)) {
      if (file.size > 64000) {
        setIssue("Choose a text file smaller than 64 KB.");
        return;
      }
      setText((await file.text()).slice(0, 16000));
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setIssue("Choose a screenshot under 3 MB.");
      return;
    }
    const form = new FormData();
    form.append("image", file);
    const result = await ocr.run("post", "/tools/ocr", form);
    if (result) setText(result.text);
  }
  async function submit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const result = await check.run("post", "/tools/verify", {
      save: f.has("save"),
      message: text.trim(),
      url: String(f.get("url") || "").trim(),
      company: String(f.get("company") || "").trim(),
      recruiter: String(f.get("recruiter") || "").trim(),
      location: String(f.get("location") || "").trim(),
      ai: f.has("ai"),
    });
    if (result?.saved) onSaved?.();
  }
  return (
    <section className="op-panel">
      <h2>{job ? "Check correspondence about this opening" : "Verify a Job Post"}</h2>
      <p className="op-muted">
        Check a posting, recruiter message, or screenshot against employer records and recruitment fraud
        indicators. When reputation lookup is configured, up to three links are sent to Google Web Risk.
      </p>
      <form className="op-form" onSubmit={submit} onChange={() => check.clear()}>
        <label>
          Posting URL
          <input name="url" type="url" placeholder="https://…" defaultValue={job?.url} maxLength={2048} />
        </label>
        <label>
          Posting or recruiter message
          <textarea
            rows="4"
            maxLength={16000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste the description or message"
          />
        </label>
        <label>
          Import English/Hindi screenshot or message
          <input type="file" accept=".png,.jpg,.jpeg,.txt,.eml" onChange={loadFile} />
        </label>
        <div className="op-fields">
          <label>
            Claimed company
            <input name="company" defaultValue={job?.company} maxLength={120} />
          </label>
          <label>
            Claimed location
            <input name="location" maxLength={120} />
          </label>
          <label>
            Recruiter email
            <input name="recruiter" type="email" maxLength={254} />
          </label>
        </div>
        <label className="op-check">
          <input type="checkbox" name="ai" />
          Include a Groq AI review of the supplied text
        </label>
        {onSaved && (
          <label className="op-check">
            <input type="checkbox" name="save" />
            Save a private summary for 60 days
          </label>
        )}
        <button className="op-primary" disabled={ocr.busy || check.busy}>
          {ocr.busy ? "Reading screenshot…" : check.busy ? "Reviewing evidence…" : "Verify posting"}
        </button>
      </form>
      {(issue || ocr.error || check.error) && <p role="alert">{issue || ocr.error || check.error}</p>}
      {check.data && (
        <div aria-live="polite">
          <h3 className={riskClass(check.data.risk)}>
            {check.data.risk} ·{" "}
            {check.data.score == null ? "Insufficient evidence" : check.data.score + "/100"}
          </h3>
          <Evidence report={check.data} full />
          {check.data.saved && <p>Verification summary saved.</p>}
        </div>
      )}
      {!!savedChecks?.length && (
        <details>
          <summary>Recent saved checks ({savedChecks.length})</summary>
          {savedChecks.map((c) => (
            <article key={c._id}>
              <h3>{c.title}</h3>
              <p>
                {displayDate(c.reviewedAt)} · {c.risk} {c.score != null && " · " + c.score + "/100"}
              </p>
              <p>{c.indicators.join(" · ")}</p>
              {c.source && (
                <a href={c.source} target="_blank" rel="noreferrer">
                  Referenced employer posting
                </a>
              )}
            </article>
          ))}
        </details>
      )}
    </section>
  );
}

export function Risk({ value }) {
  const Icon =
    value.risk === "Low risk" ? ShieldCheck : value.risk === "High risk" ? ShieldAlert : ShieldQuestion;
  return (
    <span className={"op-risk " + riskClass(value.risk)}>
      <Icon size={14} /> {value.risk}
    </span>
  );
}
