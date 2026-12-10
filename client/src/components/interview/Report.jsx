import { useState } from "react";
import { Link } from "react-router-dom";
import StatCard from "../StatCard";
import InterviewScore from "./InterviewScore";
import { CalendarDays, Download, RotateCcw, CheckCircle, SkipForward, CircleHelp, Clock3 } from "lucide-react";
import { AnswerReview, label } from "./Review";
import { clock, dateText, errorMessage, interviewApi, scoreText } from "./api";

function Bars({ rows }) {
  return (
    <div className="fi-bars">
      {rows.map(([name, value]) => (
        <div key={name}>
          <span>{label(name)}</span>
          <progress value={value ?? 0} max="100" aria-label={name} />
          <b>{scoreText(value)}</b>
        </div>
      ))}
    </div>
  );
}
export default function Report({ s, retake }) {
  const r = s.report,
    plan = r?.plan,
    [proposal, setProposal] = useState(null),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  async function learning(action, index, extra = {}) {
    setBusy(true);
    setNotice("");
    try {
      const result = await interviewApi("post", "/" + s._id + "/learning", { action, index, ...extra });
      if (action === "preview") setProposal({ ...result, index });
      else {
        setProposal(null);
        setNotice(
          action === "schedule"
            ? "Practice reminder saved."
            : action === "roadmap"
              ? "Roadmap updated."
              : "Learning task saved in ForgeAI.",
        );
      }
    } catch (e) {
      setNotice(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const target = (topic, mode = "practice", type = s.type) =>
    retake({
      ...s.config,
      jobDescription: r?.job?.description || "",
      type: type === "Behavioral" ? "HR" : type,
      topics: topic ? [topic] : plan?.topics || [],
      weakFocus: !!topic || !!plan?.topics?.length,
      mode,
      minutes: mode === "real" && !s.config.minutes ? 20 : s.config.minutes,
    });
  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(s, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "PathForge-interview-" + s._id + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <div className="fi-report">
      <section className="fi-card fi-result">
        <div>
          <div className="fi-eyebrow">Interview report</div>
          <h2>{s.role}</h2>
          <p>{[s.type, s.company, s.difficulty, dateText(s.createdAt)].filter(Boolean).join(" · ")}</p>
          <p>{r?.summary || s.feedback?.overall}</p>
          <small>Scores are AI-estimated practice assessments.</small>
        </div>
        <InterviewScore value={s.overallScore} />
      </section>
      <div className="fi-actions">
        <button className="fi-primary" onClick={() => target()}>
          <RotateCcw size={16} />
          Retake interview
        </button>
        <button onClick={download}>
          <Download size={16} />
          Export report
        </button>
      </div>
      {r && (
        <>
          <div className="fi-stats">
            <StatCard label="Answered" value={r.answered} icon={CheckCircle} color="text-emerald-500" bg="bg-emerald-500/10" />
            <StatCard label="Skipped" value={r.skipped} icon={SkipForward} color="text-amber-500" bg="bg-amber-500/10" />
            <StatCard label="Unanswered" value={r.unanswered} icon={CircleHelp} color="text-blue-500" bg="bg-blue-500/10" />
            <StatCard label="Active time" value={clock(r.durationMs)} icon={Clock3} color="text-violet-500" bg="bg-violet-500/10" />
          </div>
          <section className="fi-card">
            <h2>Performance breakdown</h2>
            {Object.keys(r.dimensions).length ? (
              <Bars rows={Object.entries(r.dimensions)} />
            ) : (
              <p>No dimensions assessed.</p>
            )}
            {s.type === "Placement" && (
              <>
                <h3>Placement rounds</h3>
                <Bars rows={r.rounds.map((v) => [v.name, v.score])} />
              </>
            )}
          </section>
          <section className="fi-card">
            <h2>Topic coverage</h2>
            <p>Planned · {r.coverage.planned.join(" · ")}</p>
            <Bars rows={r.topics.map((t) => [t.name, t.score])} />
            {r.topics.map((t) => (
              <details key={t.name}>
                <summary>
                  {t.name} · {t.count} questions · {t.difficulty.join(", ")}
                </summary>
                {[
                  ["Demonstrated", t.strengths],
                  ["Needs practice", t.weaknesses],
                  ["Revision", t.revision],
                  ["Saved resources", t.resources],
                ].map(
                  ([k, values]) =>
                    values.length > 0 && (
                      <p key={k}>
                        {k} · {values.join(" · ")}
                      </p>
                    ),
                )}
              </details>
            ))}
          </section>
        </>
      )}
      <div className="fi-columns">
        {[
          ["Demonstrated strengths", s.feedback?.strengths],
          ["Areas to revisit", s.feedback?.weaknesses],
        ].map(([k, v]) => (
          <section className="fi-card" key={k}>
            <h2>{k}</h2>
            {v?.length ? (
              <ul>
                {v.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            ) : (
              <p>No evidence recorded.</p>
            )}
          </section>
        ))}
      </div>
      {r?.repeated.length > 0 && (
        <section className="fi-card">
          <h2>Also missed in earlier interviews</h2>
          <p>{r.repeated.join(" · ")}</p>
        </section>
      )}
      {r?.job && (
        <section className="fi-card">
          <h2>Job preparation</h2>
          <p>
            {r.job.title} · {r.job.source}
          </p>
          <p>Skills listed in your profile · {r.job.matched.join(", ") || "None identified"}</p>
          <p>Posting skills absent from your profile · {r.job.missing.join(", ") || "None identified"}</p>
          {r.job.requirements?.length > 0 && (
            <details>
              <summary>Requirements from the description</summary>
              <ul>
                {r.job.requirements.map((v, i) => (
                  <li key={i}>{v}</li>
                ))}
              </ul>
            </details>
          )}
          {r.job.competencies?.map((c) => (
            <p key={c.skill}>
              {c.skill} · {scoreText(c.score)}
              {c.topics.length > 0 && " · Assessed in " + c.topics.join(", ")}
              {c.demonstrated?.length > 0 && " · Demonstrated " + c.demonstrated.join(", ")}
              {c.needsPractice?.length > 0 && " · Revise " + c.needsPractice.join(", ")}
            </p>
          ))}
        </section>
      )}
      {plan && r.answered > 0 && (
        <section className="fi-card">
          <h2>Improvement plan</h2>
          {plan.tasks.length === 0 && <p>No targeted revision was identified from the available answers.</p>}
          {plan.tasks.map((t, i) => (
            <article className="fi-task" key={i}>
              <h3>{t.title}</h3>
              <p>
                {t.topic} · {t.minutes} min estimated · {dateText(t.due)}
              </p>
              {t.resources.length > 0 && <p>Learning resources · {t.resources.join(", ")}</p>}
              <div className="fi-actions">
                <button onClick={() => target(t.topic)}>Revise this topic</button>
                <button onClick={() => target(t.topic, "real")}>Start assessment</button>
                <button disabled={busy} onClick={() => learning("preview", i)}>
                  Preview roadmap change
                </button>
                <button disabled={busy} onClick={() => learning("task", i, { approved: true })}>
                  Create practice task
                </button>
              </div>
              {proposal?.index === i && (
                <div className="fi-inset">
                  {!proposal.available ? (
                    <p>A saved career roadmap is needed to add a roadmap task.</p>
                  ) : proposal.existing ? (
                    <p>
                      Already covered by Month {proposal.month} · {proposal.existing}.{" "}
                      <Link to="/roadmap">Open roadmap</Link>
                    </p>
                  ) : (
                    <>
                      <p>
                        Month {proposal.month}, week {proposal.week} · {proposal.title}
                      </p>
                      <button
                        disabled={busy}
                        onClick={() => learning("roadmap", i, { approved: true, version: proposal.version })}
                      >
                        Add to my roadmap
                      </button>
                    </>
                  )}
                  <button onClick={() => setProposal(null)}>Close preview</button>
                </div>
              )}
            </article>
          ))}
          <p>
            Suggested retake · {plan.retakeType} · {dateText(plan.retakeDate)}
          </p>
          <button onClick={() => target(plan.topics[0], "practice", plan.retakeType)}>
            Set up recommended practice
          </button>
          <button disabled={busy} onClick={() => learning("schedule", null, { approved: true })}>
            <CalendarDays size={16} />
            Schedule this practice
          </button>
          {notice && <p role="status">{notice}</p>}
        </section>
      )}
      {!plan && s.feedback?.tips?.length > 0 && (
        <section className="fi-card">
          <h2>Revision suggestions</h2>
          <ul>
            {s.feedback.tips.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </section>
      )}
      <section className="fi-card">
        <h2>Question-by-question review</h2>
        {s.questions.map((q, i) => (
          <details key={q._id}>
            <summary>
              {i + 1}. {q.question}
            </summary>
            <p className="fi-meta">
              {[q.round, q.topic, q.difficulty, q.parent && "Follow-up"].filter(Boolean).join(" · ")}
            </p>
            <h3>Your answer</h3>
            <p className="fi-pre">
              {q.answer || (q.code ? "Code submitted below." : "No answer submitted.")}
            </p>
            {q.code && <pre>{q.code.source}</pre>}
            <AnswerReview question={q} ideal={s.feedback?.idealAnswers?.[i]} />
            {s.questions
              .filter((child) => child.parent === q._id)
              .map((child) => (
                <p key={child._id}>Follow-up · {child.question}</p>
              ))}
            {r?.topics.find((t) => t.name === q.topic)?.resources?.length > 0 && (
              <Link to="/recommendations">Review your recommended learning resources</Link>
            )}
          </details>
        ))}
      </section>
    </div>
  );
}
