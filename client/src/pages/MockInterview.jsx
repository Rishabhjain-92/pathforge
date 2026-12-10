import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Clock3,
  ListChecks,
  MessageSquare,
  CalendarDays,
  ChartNoAxesCombined,
  Crosshair,
  History,
  MessagesSquare,
  Plus,
  Trash2,
} from "lucide-react";
import InterviewScore from "../components/interview/InterviewScore";
import Setup from "../components/interview/Setup";
import Live from "../components/interview/Live";
import Report from "../components/interview/Report";
import Analytics from "../components/interview/Analytics";
import { dateText, errorMessage, interviewApi, requestKey, scoreText } from "../components/interview/api";
import "./MockInterview.css";

export default function MockInterview() {
  const [params, setParams] = useSearchParams(),
    location = useLocation();
  const id = params.get("session"),
    opening = params.get("opening") || "",
    tab = params.get("view") || (opening ? "setup" : "overview");
  const [setup, setSetup] = useState(null),
    [session, setSession] = useState(null),
    [history, setHistory] = useState([]),
    [cursor, setCursor] = useState(null);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [revision, reload] = useState(0),
    [deleting, setDeleting] = useState(null);
  const pending = useRef(null),
    startRequest = useRef(null),
    active = useRef(id),
    writes = useRef(false);
  const s = session?._id === id ? session : null;
  const preset = location.state?.interviewPreset;
  const weak = params.get("focus") === "weak";
  const nav = (view, extra = {}, state = null) => {
    pending.current?.abort();
    pending.current = null;
    writes.current = false;
    setBusy(false);
    setError("");
    setDeleting(null);
    setParams({ view, ...extra }, { state });
  };
  function openSession(sessionId) {
    setParams({ session: sessionId });
    setError("");
  }
  function newSetup(values = {}) {
    const nextOpening = values.opening || "";
    nav("setup", nextOpening ? { opening: nextOpening } : {}, { interviewPreset: values });
  }
  useEffect(() => {
    active.current = id;
    pending.current?.abort();
    writes.current = false;
    setBusy(false);
    setError("");
    const controller = new AbortController();
    if (id)
      interviewApi("get", "/" + encodeURIComponent(id), null, controller.signal)
        .then((v) => {
          if (!controller.signal.aborted) setSession(v.interview);
        })
        .catch((e) => {
          if (!controller.signal.aborted) setError(errorMessage(e));
        });
    else {
      setSetup(null);
      Promise.all([
        interviewApi(
          "get",
          "/setup" + (opening ? "?opening=" + encodeURIComponent(opening) : ""),
          null,
          controller.signal,
        ),
        interviewApi("get", "/history", null, controller.signal),
      ])
        .then(([info, list]) => {
          if (!controller.signal.aborted) {
            setSetup(info);
            setHistory(list.history);
            setCursor(list.next);
          }
        })
        .catch((e) => {
          if (!controller.signal.aborted) setError(errorMessage(e));
        });
    }
    return () => {
      controller.abort();
      pending.current?.abort();
    };
  }, [id, opening, revision]);
  const refresh = useCallback(
    async (signal) => {
      if (!id) return;
      try {
        const r = await interviewApi("get", "/" + encodeURIComponent(id), null, signal);
        if (active.current === id && !signal?.aborted) {
          setSession((old) => (old?._id === id && old.version > r.interview.version ? old : r.interview));
          setError("");
          return r.interview;
        }
      } catch (e) {
        if (active.current === id && !signal?.aborted) setError(errorMessage(e));
      }
    },
    [id],
  );
  async function work(fn) {
    if (writes.current) return;
    writes.current = true;
    setBusy(true);
    setError("");
    const ctrl = new AbortController();
    pending.current = ctrl;
    try {
      return await fn(ctrl.signal);
    } catch (e) {
      if (!ctrl.signal.aborted) {
        setError(errorMessage(e));
        if (e.response?.status === 409 && id) await refresh();
      }
    } finally {
      if (pending.current === ctrl) {
        writes.current = false;
        setBusy(false);
      }
    }
  }
  function start(config) {
    return work(async (signal) => {
      const signature = JSON.stringify(config);
      if (startRequest.current?.signature !== signature)
        startRequest.current = { signature, key: requestKey() };
      const data = await interviewApi(
        "post",
        "/start",
        { ...config, requestId: startRequest.current.key },
        signal,
      );
      startRequest.current = null;
      setSession(data.interview);
      openSession(data.interviewId);
    });
  }
  function act(action, body = {}) {
    return work(async (signal) => {
      const q = s.questions[s.currentQuestionIndex];
      const data = await interviewApi(
        "post",
        "/" + id + "/action",
        { ...body, action, version: s.version, requestId: requestKey(), questionId: q?._id },
        signal,
      );
      setSession(data.interview);
      return true;
    });
  }
  const latest = history.find((item) => item.status === "completed");
  const rows = tab === "history" ? history : history.slice(0, 5);
  const sessionList = (
    <section className="fi-card">
      <div className="fi-section-head">
        <h2>
          <History />
          Previous interviews
        </h2>
        {tab !== "history" && history.length > 5 && <button onClick={() => nav("history")}>View all</button>}
      </div>
      {rows.length === 0 && <p className="fi-empty">Your interviews and reports will appear here after you start a session.</p>}
      {rows.map((h) => (
        <div className="fi-history" key={h._id}>
          <div>
            <h3>{h.role}</h3>
            <p>{[h.type, h.difficulty, h.mode, dateText(h.createdAt)].filter(Boolean).join(" · ")}</p>
          </div>
          <span className="fi-status" data-status={h.status}>{h.status === "completed" ? scoreText(h.overallScore) : h.status.replace("_", " ")}</span>
          <button onClick={() => openSession(h._id)}>
            {h.status === "completed" ? "View report" : "Open session"}
            <ArrowRight size={14} />
          </button>
          <button className="fi-icon-button" aria-label={"Delete " + h.role + " interview"} onClick={() => setDeleting(h._id)}>
            <Trash2 size={14} />
          </button>
          {deleting === h._id && (
            <div className="fi-inset">
              <p>Delete this interview, transcript, and report?</p>
              <button
                disabled={busy}
                onClick={() =>
                  work(async (signal) => {
                    await interviewApi("delete", "/" + h._id, null, signal);
                    setHistory((old) => old.filter((v) => v._id !== h._id));
                    setDeleting(null);
                  })
                }
              >
                Delete interview
              </button>
              <button onClick={() => setDeleting(null)}>Cancel</button>
            </div>
          )}
        </div>
      ))}
      {tab === "history" && cursor && (
        <button
          disabled={busy}
          onClick={() =>
            work(async (signal) => {
              const result = await interviewApi("get", "/history?before=" + cursor, null, signal);
              setHistory((prev) => [...prev, ...result.history]);
              setCursor(result.next);
            })
          }
        >
          Load older interviews
        </button>
      )}
    </section>
  );
  return (
    <section className="fi" aria-labelledby="interview-title">
      <header className="fi-head">
        <div>
          <div className="fi-eyebrow"><span className="fi-brand"><MessageSquare size={20} /></span>
            {id ? "Interview workspace" : "Interview preparation"}
          </div>
          <h1 id="interview-title">ForgeInterview AI</h1>
        </div>
        {id && (
          <button className="fi-back" onClick={() => nav("overview")}>
            <ArrowLeft size={15} /> Interview dashboard
          </button>
        )}
      </header>
      {!id && (
        <nav aria-label="Interview navigation">
          {[
            ["overview", "Overview", MessagesSquare],
            ["setup", "New interview", Plus],
            ["history", "History", History],
            ["analytics", "Analytics", ChartNoAxesCombined],
          ].map(([k, title, Icon]) => (
            <button key={k} aria-current={k === tab ? "page" : undefined} onClick={() => nav(k)}>
              <Icon size={15} />
              {title}
            </button>
          ))}
        </nav>
      )}
      {error && (
        <div className="fi-error" role="alert">
          {error} <button onClick={() => (id ? refresh() : reload((v) => v + 1))}>Refresh</button>
        </div>
      )}
      {id ? (
        s ? (
          s.status === "completed" ? (
            <Report key={s._id} s={s} retake={newSetup} />
          ) : (
            <Live s={s} act={act} busy={busy} refresh={refresh} />
          )
        ) : (
          !error && (
            <div className="fi-skeleton" role="status">
              Opening interview…
            </div>
          )
        )
      ) : !setup ? (
        !error && (
          <div className="fi-skeleton" role="status">
            Loading your interview history…
          </div>
        )
      ) : tab === "setup" ? (
        <Setup
          key={location.key}
          setup={setup}
          preset={{ ...(weak ? { weakFocus: true, topics: setup.weakTopics.slice(0, 6) } : {}), ...preset }}
          start={start}
          busy={busy}
        />
      ) : tab === "analytics" ? (
        <Analytics setup={setup} />
      ) : tab === "history" ? (
        sessionList
      ) : (
        <div className="fi-overview">
          <section className="fi-card fi-hero">
            <div>
              <div className="fi-eyebrow">
                <Crosshair size={16} />
                Recommended interview
              </div>
              <h2>{setup.defaults.role || "Choose your target role"}</h2>
              <ul className="fi-facts" aria-label="Recommended session format">
                <li><MessagesSquare size={15}/>{setup.defaults.type}</li>
                <li><ListChecks size={15}/>{setup.defaults.count} primary questions</li>
                <li><Clock3 size={15}/>{setup.defaults.minutes} minutes</li>
              </ul>
              {setup.defaults.topics.length > 0 && <ul className="fi-topics" aria-label="Recommended topics">{setup.defaults.topics.map((topic,i) => <li key={i}>{topic}</li>)}</ul>}
              <div className="fi-actions">
                <button className="fi-primary" onClick={() => newSetup()}>
                  Set up interview
                  <ArrowRight size={16} />
                </button>
                <button disabled={!setup.weakTopics.length} onClick={() => nav("setup", { focus: "weak" })}>
                  Practice my weak topics
                </button>
              </div>
            </div>
          </section>
          <section className="fi-card fi-latest">
            <h2><Award />Latest interview</h2>
            {latest ? <>
              <div className="fi-latest-result">
                <InterviewScore value={latest.overallScore} />
                <div><h3>{latest.role}</h3><p>{latest.type} · {latest.difficulty}</p><small>{dateText(latest.createdAt)}</small></div>
              </div>
              <button onClick={() => openSession(latest._id)}>Review improvement plan <ArrowRight size={15} /></button>
            </> : <p className="fi-empty">Complete an interview to see your score and improvement plan.</p>}
          </section>
          {sessionList}
          <section className="fi-card">
            <h2>
              <CalendarDays />
              Upcoming practice
            </h2>
            {setup.upcoming.length ? (
              <ul className="fi-schedule">{setup.upcoming.map((t) => (
                <li key={t._id}><time dateTime={t.due}>{dateText(t.due)}</time><strong>{t.title}</strong></li>
              ))}</ul>
            ) : (
              <p className="fi-empty">No practice sessions scheduled. You can schedule a retake from a completed report.</p>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
