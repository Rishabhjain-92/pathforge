import ComparisonCard from "./ComparisonCard";
import { Link } from "react-router-dom";
import { ExternalLink, GitPullRequest, Check, CornerDownRight } from "lucide-react";

const sourceLinks = { profile: ["Profile", "/profile"], roadmap: ["Roadmap", "/roadmap"], assessments: ["Mock interviews", "/interview"],
  resume: ["Resume", "/resume"], resources: ["Recommendations", "/recommendations"], jobs: ["Job Finder", "/opportunities"], tracker: ["Application tracker", "/opportunities"] };
export function Sources({ names }) {
  const links = (names || []).filter(name => Object.hasOwn(sourceLinks, name));
  if (!links.length) return null;
  return <nav className="fa-sources" aria-label="Records used in this reply">{links.map(name =>
    <Link key={name} to={sourceLinks[name][1]}>{sourceLinks[name][0]}</Link>)}</nav>;
}

const paths = new Set(["/roadmap", "/interview", "/opportunities", "/skill-gap"]);
export function EvidenceCard({ card }) {
  if (card.kind === "interviewSetup") return <section className="fa-card"><h4>{card.title}</h4><p>{card.role} · {card.type} · {card.mode}</p>
    <p>{card.topics?.join(" · ")}</p><Link to="/interview?view=setup" state={{ interviewPreset: { role:card.role,type:card.type,mode:card.mode,topics:card.topics || [],
      useResume:card.type === "Resume",useJob:card.type === "Job" } }}>Open interview setup</Link></section>;
  if (card.kind === "comparison") return <ComparisonCard jobs={card.jobs}/>;
  if (!["roadmap", "assessment", "jobs", "plan", "gap"].includes(card.kind)) return null;
  return <section className="fa-card">
    <h4>{card.title}</h4>
    {card.kind === "roadmap" && <><p>{card.completed} of {card.total} tasks completed</p>
      {card.percent != null && <progress aria-label="Roadmap completion" max="100" value={card.percent} />}
      {card.next && <p>Next · {card.next}</p>}</>}
    {card.kind === "assessment" && <p>{card.sessions} evaluated {card.sessions === 1 ? "interview" : "interviews"} reviewed{card.score != null && " · Latest scorecard " + card.score + "/100"}{card.role && " · " + card.role}</p>}
    {card.kind === "gap" && <><p>Listed in profile · {card.matched.join(", ") || "None recorded"}</p><p>Absent from profile · {card.missing.join(", ") || "None"}</p></>}
    {card.kind === "plan" && <>{card.sessions.length ? card.sessions.map(s => <div key={s.fromDay} className="fa-card-row">
      <b>Day {s.fromDay}{s.throughDay !== s.fromDay && "–" + s.throughDay}</b><span>{s.topic}{s.minutesPerDay && " · " + s.minutesPerDay + " min/day"}</span>
    </div>) : <p>Add a learning task or generate a roadmap to anchor your plan.</p>}
    {!card.dailyMinutes && <p>Daily time budget needed to estimate the workload.</p>}</>}
    {card.kind === "jobs" && <>{card.jobs.length === 0 && <p>{card.message || (card.available ? "No matching openings in the current catalog." : "Employer listings are temporarily unavailable.")}</p>}
      {card.jobs.map(j => <article key={j.key} className="fa-job"><b>{j.title}</b><p>{j.company} · {j.location}</p>
        <p>Profile match {j.match.percent == null ? "unscored" : j.match.percent + "%"} · Authenticity {j.authenticity ?? "unscored"} · {j.risk}</p>
        {j.qualifications && <p>Qualifications · {j.qualifications}</p>}
        {j.experience && <p>Experience · {j.experience}</p>}
        {j.match.missing.length > 0 && <p>Missing from profile · {j.match.missing.join(", ")}</p>}
        {/^[a-z0-9_-]+\/\d+$/.test(j.key || "") && <Link to={"/interview?view=setup&opening=" + encodeURIComponent(j.key)}>Prepare for this job</Link>}
        {j.checkedAt && <small>Board checked {new Date(j.checkedAt).toLocaleDateString()}</small>}
        {/^\/opportunities\/apply\/[a-z0-9_-]+\/\d+$/.test(j.apply || "") && <Link to={j.apply} target="_blank" rel="noopener">Open employer application <ExternalLink size={13}/></Link>}
      </article>)}</>}
    {paths.has(card.path) && <Link to={card.path}><CornerDownRight size={14}/> {{ "/roadmap": "View roadmap", "/interview": "Practice an interview", "/opportunities": "Open Job Finder", "/skill-gap": "View skill gap" }[card.path]}</Link>}
  </section>;
}
const fieldNames = { before: "Currently", title: "Proposed task or opening", month: "Month", monthTitle: "Module", week: "Week",
  index: "Task number", category: "Category", difficulty: "Difficulty", due: "Reminder date (UTC)", role: "New role", kind: "Memory type",
  value: "Remember", key: "Listing", company: "Employer" };
export function Proposal({ proposal, onDecision, busy }) {
  return <section className="fa-card fa-proposal">
    <h4><GitPullRequest size={16}/>{proposal.label}</h4><p>{proposal.reason}</p>
    <dl>{Object.entries(proposal.change).filter(([key, value]) => fieldNames[key] && value != null).map(([key, value]) =>
      <div key={key}><dt>{fieldNames[key]}</dt><dd>{String(value)}</dd></div>)}</dl>
    {proposal.status === "pending" ? <div className="fa-actions">
      <button className="fa-primary" disabled={busy} onClick={() => onDecision(proposal._id, "accepted")}>Apply change</button>
      <button disabled={busy} onClick={() => onDecision(proposal._id, "rejected")}>Decline</button>
    </div> : <strong className="fa-decision" data-status={proposal.status}><Check size={14}/>{proposal.status === "accepted" ? "Applied" : "Declined"}</strong>}
  </section>;
}
