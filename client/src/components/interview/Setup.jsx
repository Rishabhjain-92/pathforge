import { useState } from "react";
import { ArrowRight, BriefcaseBusiness, Clock3, NotebookPen } from "lucide-react";

function Field({ label, value, set, options, ...props }) {
  return (
    <label className="fi-field">
      <span>{label}</span>
      {options ? (
        <select value={value} onChange={(e) => set(e.target.value)} {...props}>
          {options.map((opt) => (
            <option key={opt}>{opt}</option>
          ))}
        </select>
      ) : (
        <input value={value} onChange={(e) => set(e.target.value)} {...props} />
      )}
    </label>
  );
}
export default function Setup({ setup, preset, start, busy }) {
  const [c, set] = useState(() => ({ ...setup.defaults, ...preset }));
  const [topics, setTopics] = useState(() => c.topics.join(", "));
  const field = (key) => ({ value: c[key], set: (value) => set((prev) => ({ ...prev, [key]: value })) });
  function changeType(type) {
    set((prev) => ({
      ...prev,
      type,
      count: type === "Placement" ? Math.max(5, prev.count) : prev.count,
      useResume: type === "Resume" || prev.useResume,
      useJob: type === "Job" || !!prev.opening || prev.useJob,
    }));
  }
  const selectedJob = !!c.opening;
  return (
    <form
      className="fi-setup"
      onSubmit={(e) => {
        e.preventDefault();
        start({
          ...c,
          count: Number(c.count),
          minutes: Number(c.minutes),
          topics: topics
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
        });
      }}
    >
      <section className="fi-card">
        <h2>
          <BriefcaseBusiness /> Interview setup
        </h2>
        <div className="fi-fields">
          <Field label="Interview type" value={c.type} set={changeType} options={setup.types} />
          <Field
            label="Target role"
            {...field("role")}
            required
            maxLength={120}
            readOnly={selectedJob}
            placeholder="e.g. Backend developer"
          />
          <Field
            label="Target company"
            {...field("company")}
            required={c.type === "Company"}
            maxLength={120}
            readOnly={selectedJob}
          />
          <Field
            label="Experience level"
            {...field("experience")}
            maxLength={80}
            placeholder="e.g. New graduate"
          />
          <Field label="Difficulty" {...field("difficulty")} options={setup.difficulties} />
          <Field
            label="Interview language"
            {...field("language")}
            required
            maxLength={60}
            list="fi-languages"
          />
          <datalist id="fi-languages">
            {["English", "Hindi", "Spanish", "French", "German", "Japanese", "Portuguese"].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </datalist>
        </div>
        <label className="fi-field">
          <span>Preferred topics</span>
          <input
            maxLength={600}
            value={topics}
            onChange={(e) => setTopics(e.target.value)}
            placeholder="Separate topics with commas"
          />
        </label>
        <div className="fi-checks">
          {[
            ["adaptive", "Adjust difficulty based on my answers"],
            ["weakFocus", "Prioritize previously missed concepts"],
            ["useResume", "Use my saved resume"],
            ["useJob", "Use a job description"],
          ].map(([key, title]) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={c[key]}
                disabled={
                  (key === "useResume" && c.type === "Resume") ||
                  (key === "useJob" && (c.type === "Job" || selectedJob))
                }
                onChange={(e) => field(key).set(e.target.checked)}
              />
              {title}
            </label>
          ))}
        </div>
        {c.useJob && !selectedJob && (
          <label className="fi-field">
            <span>Job description</span>
            <textarea
              required
              maxLength={8000}
              rows="5"
              value={c.jobDescription || ""}
              onChange={(e) => field("jobDescription").set(e.target.value)}
              placeholder="Paste the employer’s responsibilities and requirements"
            />
          </label>
        )}
        {selectedJob && (
          <p>
            Using the employer posting for {c.role} at {c.company}.
          </p>
        )}
        {setup.job && selectedJob && (
          <p>
            Profile matches · {setup.job.matched.join(", ") || "None recorded"}
            <br />
            Requirements to explore · {setup.job.missing.join(", ") || "None identified"}
          </p>
        )}
      </section>
      <aside className="fi-card">
        <h2>
          <Clock3 /> Session format
        </h2>
        <fieldset className="fi-field fi-mode">
          <legend>Mode</legend>
          <div>{[["practice", "Practice"], ["real", "Real interview"]].map(([mode, label]) => (
            <label key={mode}><input type="radio" name="interview-mode" value={mode} checked={c.mode === mode}
              onChange={() => set(prev => ({ ...prev, mode, minutes: mode === "real" && !+prev.minutes ? 20 : prev.minutes }))}/>
              {label}
            </label>
          ))}</div>
        </fieldset>
        <p>
          {c.mode === "practice"
            ? "Get hints, review feedback, and retry an answer before moving on."
            : "Answer each question once. Your feedback opens after the interview ends."}
        </p>
        <Field
          label="Primary questions"
          type="number"
          min={c.type === "Placement" ? 5 : 1}
          max="12"
          required
          {...field("count")}
        />
        <Field
          label={c.mode === "practice" ? "Minutes (0 for unlimited)" : "Minutes"}
          type="number"
          min={c.mode === "practice" ? 0 : 3}
          max="120"
          required
          {...field("minutes")}
        />
        <label className="fi-field">
          <span>Interaction</span>
          <select {...{ value: c.interaction, onChange: (e) => field("interaction").set(e.target.value) }}>
            <option value="text">Text</option>
            <option value="voice">Voice and text</option>
          </select>
        </label>
        {c.interaction === "voice" && (
          <p>
            Microphone access starts when you choose Dictate. Your browser may send speech to its recognition
            service. PathForge saves the submitted transcript.
          </p>
        )}
        {c.type === "Placement" && <p>Aptitude → Coding → Technical → Project → HR</p>}
        <button className="fi-primary" disabled={busy}>
          <NotebookPen size={17} />
          {busy ? "Preparing interview…" : "Start interview"}
          <ArrowRight size={16} />
        </button>
      </aside>
    </form>
  );
}
