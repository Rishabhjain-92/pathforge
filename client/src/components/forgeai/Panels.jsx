import { useEffect, useState } from "react";
import { ArrowRight, Check, Clock3, ListChecks, MessageSquare, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "./api";

export function History({ current, revision, open, create, close, removed, changed }) {
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState([]);
  const [more, setMore] = useState(false);
  const [edit, setEdit] = useState(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [page, setPage] = useState(null);
  useEffect(() => {
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError("");
      const params = new URLSearchParams({ q: query });
      if (page) { params.set("before", page.updatedAt); params.set("beforeId", page._id); }
      try {
        const data = await api("/conversations?" + params, "GET", undefined, ctrl.signal);
        setRows(prev => page ? [...new Map([...prev, ...data.items].map(r => [r._id, r])).values()] : data.items);
        setMore(data.hasMore);
      } catch (e) { if (!ctrl.signal.aborted) setError(e.message); }
      finally { if (!ctrl.signal.aborted) setLoading(false); }
    }, query ? 220 : 0);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [query, revision, page, retry]);
  async function submit(row) {
    setBusy(true); setError("");
    try {
      if (edit.mode === "rename") {
        await api("/conversations/" + row._id, "PATCH", { title: value });
        changed(row._id, value.trim());
      } else {
        await api("/conversations/" + row._id, "DELETE");
        removed(row._id);
      }
      setPage(null); setRetry(n => n + 1); setEdit(null);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <aside className="fa-panel fa-history" aria-label="Conversation history">
    <div className="fa-panel-heading"><h2>Conversations</h2><button aria-label="Close history" onClick={close}><X size={16}/></button></div>
    <button className="fa-new" onClick={create}><Plus size={16}/>New chat</button>
    <label className="fa-search"><Search size={15}/><input aria-label="Search conversations" value={query} maxLength={90} placeholder="Search chats" onChange={e => { setPage(null); setQuery(e.target.value); }}/></label>
    {error && <p role="alert">{error} <button onClick={() => setRetry(n => n + 1)}>Retry</button></p>}
    {rows.map(r => <div key={r._id} className={"fa-history-item " + (current === r._id ? "selected" : "")}>
      <button className="fa-history-title" title={r.title} onClick={() => open(r._id)}><MessageSquare size={14}/><span>{r.title}</span></button>
      <div className="fa-history-actions"><button aria-label={"Rename " + r.title} onClick={() => { setEdit({ id: r._id, mode: "rename" }); setValue(r.title); }}><Pencil size={13}/></button>
        <button aria-label={"Delete " + r.title} onClick={() => setEdit({ id: r._id, mode: "delete" })}><Trash2 size={13}/></button></div>
      {edit?.id === r._id && <form onSubmit={e => { e.preventDefault(); submit(r); }} className="fa-inline">
        {edit.mode === "rename" ? <input aria-label="Conversation title" autoFocus maxLength={90} required value={value} onChange={e => setValue(e.target.value)}/> : <p>Delete this chat and its history?</p>}
        <button disabled={busy}>{edit.mode === "rename" ? "Save" : "Delete chat"}</button><button type="button" onClick={() => setEdit(null)}>Cancel</button>
      </form>}
    </div>)}
    {loading && <p role="status">Loading chats…</p>}
    {!rows.length && !loading && <p>{query ? "No matching conversations." : "Your conversations will appear here."}</p>}
    {more && <button disabled={loading} onClick={() => setPage(rows.at(-1))}>Load older chats</button>}
  </aside>;
}

export function CareerPanel({ data, error, reload, close }) {
  const [editing, setEditing] = useState(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  async function change(path, method, body) {
    setBusy(true); setIssue("");
    try { await api(path, method, body); setEditing(null); reload(); }
    catch (e) { setIssue(e.message); } finally { setBusy(false); }
  }
  const plan = data?.roadmap;
  return <aside className="fa-panel fa-context" aria-label="Career context">
    <div className="fa-panel-heading"><h2>Career context</h2><button onClick={close} aria-label="Close career context"><X size={16}/></button></div>
    {(error || issue) && <p role="alert">{error || issue} <button onClick={reload}>Refresh</button></p>}
    {!data && !error && <p role="status">Loading your profile…</p>}
    {data && <>
      <section><h3>Target role</h3><b>{data.profile.targetRole || "No target role yet"}</b>{data.profile.targetCompany && <p>{data.profile.targetCompany}</p>}<Link to="/profile">Edit profile <ArrowRight size={13}/></Link></section>
      <section><h3>Active roadmap</h3>{plan.available ? <><b>{plan.title || "Career roadmap"}</b><p>{plan.completed} / {plan.total} tasks · {plan.percent ?? 0}%</p>
        <progress value={plan.percent ?? 0} max="100" aria-label="Saved roadmap progress"/>
        {plan.milestone && <p>Milestone · {plan.milestone}</p>}
        {plan.priorities[0] && <p>Next · {plan.priorities[0].task}</p>}</> : <p>No saved roadmap yet.</p>}
        <Link to="/roadmap">View roadmap <ArrowRight size={13}/></Link></section>
      {data.assessments.recent[0]?.strengths.length > 0 && <section><h3>Interview strengths</h3><p>{data.assessments.recent[0].strengths[0]}</p></section>}
      {data.assessments.needsPractice[0] && <section><h3>Practice next</h3><p>{data.assessments.needsPractice[0].topic}</p><Link to="/interview">Take an interview <ArrowRight size={13}/></Link></section>}
      {data.insights.length > 0 && <section><h3>Recent insights</h3><ul>{data.insights.map(s => <li key={s._id}>{s.text} <button disabled={busy} onClick={() => change("/insights/" + s._id + "/dismiss", "POST")}>Dismiss</button></li>)}</ul></section>}
      {data.reminders.length > 0 && <section><h3><Clock3 size={15}/> Due reminders</h3>{data.reminders.map(t => <p key={t._id}>{t.title} · {t.due.slice(0, 10)} <button disabled={busy} onClick={() => change("/reminders/" + t._id + "/dismiss", "POST")}>Dismiss</button></p>)}</section>}
      {data.tasks.length > 0 && <section><h3><ListChecks size={15}/> Learning tasks</h3>{data.tasks.map(t => <label className="fa-task" key={t._id}><input type="checkbox" disabled={busy}
        onChange={() => change("/tasks/" + t._id, "PATCH", { completed: true })}/><span>{t.title}</span></label>)}</section>}
      <section><h3>Career memory</h3>{!data.memories.length && <p>Ask ForgeAI to remember a study preference or career decision.</p>}
        {data.memories.map(m => <div className="fa-memory" key={m._id}>
          {editing === m._id ? <form onSubmit={e => { e.preventDefault(); change("/memories/" + m._id, "PATCH", { value }); }}>
            <input aria-label="Memory value" autoFocus maxLength={240} required value={value} onChange={e => setValue(e.target.value)}/>
            <button disabled={busy} aria-label="Save memory"><Check size={14}/></button><button type="button" onClick={() => setEditing(null)} aria-label="Cancel edit"><X size={14}/></button></form> :
            <><span>{m.kind === "studyMinutes" ? m.value + " minutes per day" : m.kind === "deadline" ? "Deadline · " + m.value : m.value}</span>
              <button onClick={() => { setEditing(m._id); setValue(m.value); }} aria-label="Edit memory"><Pencil size={13}/></button>
              <button disabled={busy} onClick={() => change("/memories/" + m._id, "DELETE")} aria-label="Forget memory"><Trash2 size={13}/></button></>}
        </div>)}</section>
    </>}
  </aside>;
}
