import {
  Bookmark,
  BriefcaseBusiness,
  CalendarDays,
  ChevronDown,
  ExternalLink,
  FileText,
  Flag,
  MapPin,
  Scale,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { displayDate, keyOf, useAction, useLoad } from "./api";
import { Evidence, Risk, VerifyPost } from "./Review";

function Detail({ job, onCompare, compared }) {
  const key = keyOf(job),
    detail = useLoad("/" + key + "/details"),
    match = useAction(),
    prep = useAction(),
    report = useAction();
  const [reason, setReason] = useState("");
  return (
    <div className="op-detail">
      <h3>Job details</h3>
      <dl className="op-facts">
        {Object.entries({
          "Employer pay ranges": detail.data?.payRanges?.join(" / ") || job.salary?.label,
          "Work mode": job.mode,
          Employment: job.type,
          Qualifications: job.qualifications,
          Experience: job.experience || job.level,
          "Graduation year": job.graduationYears?.join(", "),
          Deadline: displayDate(job.closesAt),
          "Company type": job.companyType,
          "Last board check": displayDate(job.checkedAt),
        }).map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value || "Not specified"}</dd>
          </div>
        ))}
      </dl>
      <p className="op-pre">
        {detail.data?.description || detail.error || "Loading the employer’s description…"}
      </p>
      <h3>Company information</h3>
      <p>
        {job.company} · Industry · {detail.data?.industry || "Not specified"}
      </p>
      <p>Hiring offices · {detail.data?.offices?.join(", ") || "Not specified"}</p>
      <p>
        {detail.data?.companyWebsite && (
          <>
            <a href={detail.data.companyWebsite} target="_blank" rel="noreferrer">
              Employer website
            </a>{" "}
            ·{" "}
          </>
        )}
        <a href={job.careers} target="_blank" rel="noreferrer">
          Company careers page
        </a>
        {job.verification.allowApply && (
          <>
            {" "}
            ·{" "}
            <a href={job.url} target="_blank" rel="noreferrer">
              View original posting
            </a>
          </>
        )}
      </p>
      <h3>Profile and eligibility</h3>
      <dl className="op-facts">
        {job.eligibility?.checks.map(c => (
          <div key={c.label}><dt>{c.label} · {{match: "Matches", gap: "Check requirement", unknown: "Unconfirmed"}[c.result]}</dt>
            <dd>{c.evidence || "Employer did not specify this criterion."}</dd>
            <dd>{c.detail}</dd></div>
        ))}
      </dl>
      <Link to="/profile">Edit placement profile</Link>
      <p>Matching skills · {job.match.matched.join(", ") || "None identified"}</p>
      <p>Learning topics · {job.match.missing.join(", ") || "None identified"}</p>
      <p>
        Check the listed education and experience against your resume. The profile percentage measures listed
        skills only.
      </p>
      <div className="op-row">
        <button onClick={() => match.run("post", "/" + key + "/match", {})} disabled={match.busy}>
          {match.busy ? "Matching…" : "Compare resume evidence"}
        </button>
        <Link to="/resume">Upload resume</Link>
        <Link to={"/interview?view=setup&opening=" + encodeURIComponent(key)}>Prepare for this job</Link>
        <Link to="/forgeai" state={{ opening: key }}>Discuss with ForgeAI</Link>
      </div>
      {match.data && (
        <p>
          {match.data.matched} of {match.data.total} reviewed requirements have supporting resume evidence.
        </p>
      )}
      {match.error && <p role="alert">{match.error}</p>}
      {match.data?.requirements.map((r) => (
        <blockquote key={r.quote}>
          <strong>
            {r.dimension} · {r.category} · {r.quote}
          </strong>
          <br />
          {r.evidence || "Supporting excerpt unavailable."}
        </blockquote>
      ))}
      <details>
        <summary>Career insights</summary>
        <p>Use the posting and your resume with Groq for personalized preparation.</p>
        <div className="op-row">
          {["Cover letter", "Interview practice", "Learning roadmap"].map((kind) => (
            <button
              disabled={prep.busy}
              key={kind}
              onClick={() => prep.run("post", "/tools/career/" + key, { kind })}
            >
              {kind}
            </button>
          ))}
        </div>
        <p role="status" className="op-pre">
          {prep.busy ? "Preparing…" : prep.error || prep.data?.text}
        </p>
      </details>
      <details>
        <summary>Check a recruiter message</summary>
        <VerifyPost job={job} />
      </details>
      <button onClick={() => onCompare(job)} aria-pressed={compared}>
        <Scale size={15} />
        {compared ? "Remove from comparison" : "Compare opening"}
      </button>
      <details>
        <summary>
          <Flag size={14} /> Report suspicious job
        </summary>
        <form
          className="op-form"
          onSubmit={(e) => {
            e.preventDefault();
            report.run("put", "/workspace/" + key + "/report", { reason });
          }}
        >
          <label>
            What looks suspicious?
            <textarea
              required
              minLength={5}
              maxLength={1500}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                report.clear();
              }}
            />
          </label>
          <button disabled={report.busy}>Send report</button>
          <span role="status">{report.error || (report.data !== undefined ? "Report received." : "")}</span>
        </form>
      </details>
    </div>
  );
}

export function JobCard({ job, saved, onSave, busy, onCompare, compared }) {
  const [open, setOpen] = useState(false);
  const v = job.verification,
    m = job.match;
  const blocked = !v.allowApply;
  const initials = job.company
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
  return (
    <article className="op-job" data-expanded={open}>
      <header className="op-jobhead">
        <span className="op-avatar" aria-hidden="true">
          {job.logo ? <img src={job.logo} alt="" /> : initials}
        </span>
        <div className="op-employer">
          <strong>{job.company}</strong>
          <span>
            <MapPin size={13} />
            {job.location || "Location not specified"}
          </span>
        </div>
        <button
          className="op-save"
          aria-label={(saved ? "Remove saved opening " : "Save opening ") + job.title}
          aria-pressed={saved}
          disabled={busy}
          onClick={() => onSave(job)}
        >
          <Bookmark size={18} fill={saved ? "currentColor" : "none"} />
        </button>
      </header>
      <div className="op-card-body">
        <h3 className="op-job-title">{job.title}</h3>
        {job.eligibility && <p className="op-muted">Eligibility · {job.eligibility.summary}</p>}
        <div className="op-meta">
          <span>
            <BriefcaseBusiness size={14} />
            {job.duration || job.type}
          </span>
          <span>
            <Wallet size={14} />
            {job.salary?.summary || job.salary?.label || "Pay not specified"}
          </span>
          <span>
            <CalendarDays size={14} />
            {job.postedAt ? displayDate(job.postedAt) : "Posting date not specified"}
          </span>
        </div>
        {!!job.skills?.length && (
          <div className="op-tags">
            {job.skills.slice(0, 6).map((skill) => (
              <span key={skill}>{skill}</span>
            ))}
          </div>
        )}
        <dl className="op-metrics">
          <div>
            <dt>Authenticity score</dt>
            <dd>
              <strong>
                {v.score ?? "—"}
                {v.score != null && <small>/100</small>}
              </strong>
              <Risk value={v} />
            </dd>
          </div>
          <div>
            <dt>Profile match</dt>
            <dd title="Based on listed skills">
              <strong>{m.percent == null ? "—" : m.percent + "%"}</strong>
              {m.percent != null && (
                <span className="op-meter" aria-hidden="true">
                  <i style={{ width: m.percent + "%" }} />
                </span>
              )}
            </dd>
          </div>
        </dl>
        {!!v.findings?.length && <Evidence report={v} />}
        <details className="op-report">
          <summary>
            <FileText size={16} />
            Verification report
            <ChevronDown size={15} className="op-chevron" />
          </summary>
          <Evidence report={v} full heading={false} />
        </details>
      </div>
      <footer className="op-card-footer">
        <a
          className="op-source"
          href={job.careers}
          target="_blank"
          rel="noreferrer"
          aria-label={job.company + " careers page"}
        >
          Employer site <ExternalLink size={13} />
        </a>
        <div className="op-actions">
          <button aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Hide details" : "View details"}
          </button>
          {blocked ? (
            <button disabled>
              {job.closed
                ? "Opening unavailable"
                : v.risk === "High risk"
                  ? "Application blocked · high risk"
                  : "Application unavailable"}
            </button>
          ) : (
            <a
              className="op-primary"
              href={"/opportunities/apply/" + keyOf(job)}
              target="_blank"
              rel="noreferrer"
            >
              Apply now <ExternalLink size={14} />
            </a>
          )}
        </div>
      </footer>
      {open && <Detail job={job} onCompare={onCompare} compared={compared} />}
    </article>
  );
}
