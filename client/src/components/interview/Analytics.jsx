import { useEffect, useState } from "react";
import { Activity, Award, Clock3, ClipboardCheck } from "lucide-react";
import StatCard from "../StatCard";
import { interviewApi, errorMessage, dateText, scoreText } from "./api";

export default function Analytics({ setup }) {
  const [draft, setDraft] = useState({}),
    [filters, setFilters] = useState(""),
    [data, setData] = useState(null),
    [error, setError] = useState("");
  useEffect(() => {
    const ctrl = new AbortController();
    setData(null);
    setError("");
    interviewApi("get", "/analytics?" + filters, null, ctrl.signal)
      .then(setData)
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(errorMessage(e));
      });
    return () => ctrl.abort();
  }, [filters]);
  function field(key) {
    return { value: draft[key] || "", onChange: (e) => setDraft({ ...draft, [key]: e.target.value }) };
  }
  return (
    <div className="fi-report">
      <section className="fi-card">
        <h2>Interview analytics</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setFilters(new URLSearchParams(Object.entries(draft).filter(([, v]) => v)).toString());
          }}
        >
          <div className="fi-fields">
            {[
              ["type", "Interview type", setup.types],
              ["difficulty", "Difficulty", setup.difficulties],
              ["mode", "Mode", ["real", "practice"]],
            ].map(([k, l, opts]) => (
              <label className="fi-field" key={k}>
                <span>{l}</span>
                <select {...field(k)}>
                  <option value="">All</option>
                  {opts.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
            ))}
            {[
              ["role", "Target role", "text"],
              ["topic", "Topic", "text"],
              ["from", "From", "date"],
              ["to", "Through", "date"],
            ].map(([k, l, type]) => (
              <label className="fi-field" key={k}>
                <span>{l}</span>
                <input type={type} {...field(k)} />
              </label>
            ))}
          </div>
          <button className="fi-primary">Apply filters</button>
        </form>
      </section>
      {error && <p role="alert">{error}</p>}
      {!data && !error && (
        <div className="fi-skeleton" role="status">
          Loading performance…
        </div>
      )}
      {data && (
        <>
          <div className="fi-stats">
            <StatCard label="Completed" value={data.completed} icon={ClipboardCheck} color="text-emerald-500" bg="bg-emerald-500/10" />
            <StatCard label="Recorded practice" value={Math.round(data.durationMs / 60000) + " min"} icon={Clock3} color="text-violet-500" bg="bg-violet-500/10" />
            <StatCard label="Latest score" value={scoreText(data.latest)} icon={Award} color="text-orange-500" bg="bg-orange-500/10" />
            <StatCard label="Comparable average" value={scoreText(data.average)} icon={Activity} color="text-blue-500" bg="bg-blue-500/10" />
          </div>
          <section className="fi-card">
            <h2>Comparable performance</h2>
            {data.cohort ? (
              <>
                <p>
                  {data.cohort} · {data.comparable} sessions · Best {scoreText(data.highest)}
                </p>
                <div className="fi-trend" aria-label="Recent comparable interview scores">
                  {data.trend.map((p, i) => (
                    <div key={i}>
                      <b>{p.score}</b>
                      <i style={{ height: Math.max(2, p.score) }} />
                      <small>{dateText(p.at)}</small>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p>Complete a scored interview to see a trend.</p>
            )}
          </section>
          <section className="fi-card">
            <h2>Topic performance</h2>
            {data.topics[0]?.score >= 75 && (
              <p>
                Strongest assessed topic · {data.topics[0].name} · {scoreText(data.topics[0].score)}
              </p>
            )}
            {data.topics.at(-1)?.score < 65 && (
              <p>
                Priority for revision · {data.topics.at(-1).name} · {scoreText(data.topics.at(-1).score)}
              </p>
            )}
            {data.topics.length ? (
              data.topics.map((t) => (
                <details key={t.name}>
                  <summary>
                    {t.name} · {scoreText(t.score)} · {t.count} sessions
                  </summary>
                  <p>{t.trend.map((p) => dateText(p.at) + " · " + scoreText(p.score)).join(" / ")}</p>
                </details>
              ))
            ) : (
              <p>No assessed topics in this selection.</p>
            )}
            {data.frequent.length > 0 && (
              <p>
                Frequently missed · {data.frequent.map((v) => v.concept + " (" + v.count + ")").join(" · ")}
              </p>
            )}
          </section>
          <section className="fi-card">
            <h2>Completed by interview type</h2>
            {Object.entries(data.distribution).map(([k, v]) => (
              <p key={k}>
                {k} · {v}
              </p>
            ))}
            {!data.completed && <p>No completed interviews match these filters.</p>}
          </section>
        </>
      )}
    </div>
  );
}
