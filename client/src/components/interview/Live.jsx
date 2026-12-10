import { useEffect, useRef, useState } from "react";
import { ArrowRight, AudioLines, Clock3, Flag, Pause, Play } from "lucide-react";
import { clock, interviewApi, errorMessage } from "./api";
import { AnswerReview } from "./Review";
import Voice from "./Voice";

function Turn({ s, q, act, busy, readAloud, autoSubmit }) {
  const [answer, setAnswer] = useState(q.answer || ""),
    [speech, setSpeech] = useState(null);
  const [hint, setHint] = useState(false),
    [retry, setRetry] = useState(false),
    [diagram, setDiagram] = useState("");
  const [source, setSource] = useState(q.code?.source || ""),
    [language, setLanguage] = useState(q.code?.language || "Python");
  const [input, setInput] = useState(q.problem?.example.input || ""),
    [expected, setExpected] = useState(""),
    [run, setRun] = useState(null),
    [running, setRunning] = useState(false);
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);
  const reviewing = q.answered && !retry;
  const disabled = busy || running;
  async function execute() {
    const ctrl = new AbortController();
    request.current = ctrl;
    setRunning(true);
    setRun(null);
    try {
      setRun(
        await interviewApi(
          "post",
          "/" + s._id + "/code",
          { questionId: q._id, code: { language, source }, input, expected },
          ctrl.signal,
        ),
      );
    } catch (e) {
      if (!ctrl.signal.aborted) setRun({ error: errorMessage(e) });
    } finally {
      if (!ctrl.signal.aborted) setRunning(false);
    }
  }
  async function submit() {
    const ok = await act("answer", {
      answer: [answer.trim(), diagram.trim()].filter(Boolean).join("\n\n"),
      speech,
      code: q.problem ? { source, language } : undefined,
    });
    if (ok) setRetry(false);
  }
  return (
    <>
      <article className="fi-card fi-question">
        <div className="fi-eyebrow">
          <AudioLines size={18} />
          Interviewer
        </div>
        <div className="fi-meta">
          {[
            q.round || s.type,
            q.topic !== q.round && q.topic,
            q.difficulty || s.difficulty,
            q.parent ? "Follow-up" : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </div>
        <h2>{q.question}</h2>
        {s.config.mode === "practice" && q.hint && !reviewing && (
          <>
            <button onClick={() => setHint(!hint)} aria-expanded={hint}>
              {hint ? "Hide hint" : "Show hint"}
            </button>
            {hint && <p>{q.hint}</p>}
          </>
        )}
      </article>
      {reviewing ? (
        <section className="fi-card">
          <h2>Answer feedback</h2>
          <p className="fi-pre">{q.answer}</p>
          <AnswerReview question={q} />
          <div className="fi-actions">
            <button className="fi-primary" disabled={busy} onClick={() => act("advance")}>
              Continue <ArrowRight size={16} />
            </button>
            {(q.attempts ?? 1) < 4 && (
              <button disabled={busy} onClick={() => setRetry(true)}>
                Retry answer
              </button>
            )}
          </div>
        </section>
      ) : (
        <section className="fi-card">
          <h2>{q.problem ? "Coding workspace" : "Your answer"}</h2>
          {q.problem && (
            <>
              <p>{q.problem.constraints}</p>
              <p>
                Example · <code>{q.problem.example.input}</code> → <code>{q.problem.example.output}</code>
              </p>
              <label className="fi-field">
                <span>Programming language</span>
                <select value={language} onChange={(e) => setLanguage(e.target.value)}>
                  {q.problem.languages.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </label>
              <label className="fi-field">
                <span>Source code</span>
                <textarea
                  className="fi-code"
                  spellCheck="false"
                  rows="12"
                  maxLength={14000}
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                />
              </label>
              <label className="fi-field">
                <span>Test input (JSON)</span>
                <input value={input} maxLength={4000} onChange={(e) => setInput(e.target.value)} />
              </label>
              <label className="fi-field">
                <span>Expected output (optional JSON)</span>
                <input value={expected} maxLength={4000} onChange={(e) => setExpected(e.target.value)} />
              </label>
              <button disabled={disabled || !source.trim() || !q.problem.runnable} onClick={execute}>
                {running ? "Running…" : "Run code"}
              </button>
              {!q.problem.runnable && (
                <p>Code review is available. Executed correctness requires a configured Judge0 runner.</p>
              )}
              {run && (
                <div role="status">
                  <strong>
                    {run.passed === true ? "Test passed" : run.passed === false ? "Test failed" : run.status}
                  </strong>
                  <pre>{[run.output, run.error].filter(Boolean).join("\n")}</pre>
                </div>
              )}
            </>
          )}
          {s.config.interaction === "voice" && (
            <Voice
              language={s.config.language}
              question={q.question}
              answer={answer}
              readAloud={readAloud}
              onTurnEnd={
                autoSubmit && !q.problem && !diagram
                  ? (text, timing) => act("answer", { answer: text, speech: timing })
                  : undefined
              }
              onTranscript={(value, timing) => {
                setAnswer(value);
                setSpeech(timing);
              }}
              disabled={disabled}
            />
          )}
          <label className="fi-field">
            <span>{q.problem ? "Reasoning and complexity" : "Response"}</span>
            <textarea
              rows="6"
              maxLength={8000}
              value={answer}
              onChange={(e) => {
                setAnswer(e.target.value);
                setSpeech(null);
              }}
              placeholder={
                q.problem
                  ? "Explain your approach and its time and space complexity…"
                  : "Write your answer here…"
              }
            />
          </label>
          {q.round === "System Design" && (
            <label className="fi-field">
              <span>Architecture sketch (optional)</span>
              <textarea
                className="fi-code"
                rows="4"
                value={diagram}
                maxLength={3000}
                onChange={(e) => setDiagram(e.target.value)}
                placeholder="Client → API → Storage"
              />
            </label>
          )}
          <div className="fi-actions">
            <button
              className="fi-primary"
              disabled={disabled || (q.problem ? !source.trim() : !(answer.trim() || diagram.trim()))}
              onClick={submit}
            >
              {busy ? "Saving turn…" : q.problem ? "Submit code" : "Submit answer"}
              <ArrowRight size={16} />
            </button>
            {!q.answered && (
              <button disabled={disabled} onClick={() => act("skip")}>
                Skip question
              </button>
            )}
            {retry && (
              <button disabled={disabled} onClick={() => setRetry(false)}>
                Keep previous answer
              </button>
            )}
          </div>
        </section>
      )}
    </>
  );
}
export default function Live({ s, act, refresh, busy }) {
  const [now, setNow] = useState(Date.now),
    [confirm, setConfirm] = useState(false);
  const [readAloud, setReadAloud] = useState(false),
    [autoSubmit, setAutoSubmit] = useState(false);
  const q = s.questions[s.currentQuestionIndex];
  const due = s.deadline && Date.parse(s.deadline);
  useEffect(() => {
    if (s.status !== "in_progress" || !due) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [s.status, due]);
  const timedOut = Boolean(due && now >= due);
  useEffect(() => {
    if (!timedOut || busy || s.status !== "in_progress") return;
    const controller = new AbortController();
    let timer;
    async function recover() {
      const result = await refresh(controller.signal);
      // An answer accepted just before the deadline may still own the session lease.
      if (!controller.signal.aborted && result?.status === "in_progress") timer = setTimeout(recover, 4000);
    }
    recover();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [timedOut, s.status, busy, refresh]);
  if (s.status === "configured")
    return (
      <section className="fi-card">
        <h2>Ready to start</h2>
        <p>Your configuration is saved.</p>
        <button className="fi-primary" disabled={busy} onClick={() => act("begin")}>
          Generate first question
        </button>
      </section>
    );
  return (
    <div className="fi-live">
      <div className="fi-sessionbar">
        <div>
          <strong>{s.role}</strong>
          <p>
            {s.type} · {s.config.mode === "real" ? "Real interview" : "Practice"} · Primary{" "}
            {q?.primary || s.currentQuestionIndex + 1} of {s.config.count}
          </p>
        </div>
        <span className="fi-timer">
          <Clock3 size={17} />
          {due
            ? clock(due - now)
            : s.status === "paused" && s.config.minutes
              ? clock(s.config.minutes * 60000 - s.elapsedMs)
              : "Untimed"}
        </span>
        <button disabled={busy} onClick={() => act(s.status === "paused" ? "resume" : "pause")}>
          {s.status === "paused" ? <Play size={15} /> : <Pause size={15} />}
          {s.status === "paused" ? "Resume" : "Pause"}
        </button>
        <button disabled={busy} onClick={() => setConfirm(true)}>
          <Flag size={15} />
          End
        </button>
        <progress aria-label="Current primary question" value={q?.primary || s.currentQuestionIndex + 1} max={s.config.count} />
      </div>
      {confirm && (
        <div className="fi-card" role="group" aria-label="Finish interview">
          <p>Finish now and review the answers you have submitted?</p>
          <div className="fi-actions">
            <button onClick={() => act("end")} disabled={busy}>
              Finish interview
            </button>
            <button onClick={() => setConfirm(false)}>Keep going</button>
          </div>
        </div>
      )}
      {s.limits?.length > 0 && (
        <details className="fi-context">
          <summary>Available context</summary>
          {s.limits.map((v) => (
            <p key={v}>{v}</p>
          ))}
        </details>
      )}
      {s.config.interaction === "voice" && (
        <div className="fi-checks">
          <label>
            <input type="checkbox" checked={readAloud} onChange={(e) => setReadAloud(e.target.checked)} />
            Read questions aloud automatically
          </label>
          <label>
            <input type="checkbox" checked={autoSubmit} onChange={(e) => setAutoSubmit(e.target.checked)} />
            Submit dictated answers when speech ends
          </label>
        </div>
      )}
      {s.status === "paused" && (
        <section className="fi-card">
          <h2>Interview paused</h2>
          <p>Your saved answers and remaining time will be here when you resume.</p>
        </section>
      )}
      {q && (
        <div className="fi-turn" hidden={s.status === "paused"}>
          <Turn
            key={q._id}
            s={s}
            q={q}
            act={act}
            busy={busy || s.status === "paused"}
            readAloud={readAloud}
            autoSubmit={autoSubmit}
          />
        </div>
      )}
    </div>
  );
}
