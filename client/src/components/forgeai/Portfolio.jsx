import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { api } from "./api";

const blank = () => ({ title: "", contribution: "", repository: "", demo: "", files: [] });
export default function Portfolio({ close, review }) {
  const [projects, setProjects] = useState([]);
  const [before, setBefore] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [draft, setDraft] = useState(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [issue, setIssue] = useState("");
  const [deleting, setDeleting] = useState(null);
  useEffect(() => {
    const ctrl = new AbortController();
    api("/projects" + (before ? "?before=" + before : ""), "GET", undefined, ctrl.signal).then(page => {
      setProjects(prev => before ? [...prev, ...page.items] : page.items);
      setHasMore(page.hasMore);
    })
      .catch(e => { if (!ctrl.signal.aborted) setIssue(e.message); })
      .finally(() => { if (!ctrl.signal.aborted) setLoading(false); });
    return () => ctrl.abort();
  }, [revision, before]);
  function field(key, value) { setDraft(prev => ({ ...prev, [key]: value })); }
  async function attach(file) {
    if (!file) return;
    if (file.size > 128000) { setIssue("Paste a relevant excerpt from files larger than 128 KB."); return; }
    setBusy(true); setIssue("");
    try {
      const content = await file.text();
      if (content.includes("\u0000")) throw new Error("Choose a text file.");
      setDraft(prev => ({ ...prev, files: [...prev.files, { name: file.name.slice(0, 120), excerpt: content.slice(0, 3000) }] }));
    } catch (e) { setIssue(e.message); } finally { setBusy(false); }
  }
  async function edit(project) {
    setBusy(true); setIssue("");
    try { setDraft(await api("/projects/" + project._id)); }
    catch (e) { setIssue(e.message); } finally { setBusy(false); }
  }
  async function change(project, remove = false) {
    setBusy(true); setIssue("");
    try {
      const path = "/projects" + (project._id ? "/" + project._id : "");
      await api(path, remove ? "DELETE" : project._id ? "PUT" : "POST", remove ? undefined : { ...project, version: project.updatedAt });
      setDraft(null); setDeleting(null); setBefore(""); setRevision(n => n + 1);
    } catch (e) { setIssue(e.message); } finally { setBusy(false); }
  }
  return <aside className="fa-panel fa-context fa-portfolio" aria-label="Project portfolio">
    <div className="fa-panel-heading"><h2>Project portfolio</h2><button aria-label="Close portfolio" onClick={close}><X size={16}/></button></div>
    {issue && <p className="fa-error" role="alert">{issue}</p>}
    {draft ? <form onSubmit={e => { e.preventDefault(); change(draft); }}>
      <fieldset disabled={busy}>
        <label>Project name<input required maxLength={100} value={draft.title} onChange={e => field("title", e.target.value)}/></label>
        <label>What I built<textarea required maxLength={1200} value={draft.contribution} onChange={e => field("contribution", e.target.value)}/></label>
        <label>GitHub repository<input type="url" maxLength={500} value={draft.repository} onChange={e => field("repository", e.target.value)}/></label>
        <label>Demo link<input type="url" maxLength={500} value={draft.demo} onChange={e => field("demo", e.target.value)}/></label>
        <p>ForgeAI can use saved excerpts in career advice. Review the text below before saving. Each excerpt holds up to 3,000 characters.</p>
        {draft.files.map((f, i) => <div className="fa-card" key={i}>
          {["name", "excerpt"].map(key => {
            const Tag = key === "name" ? "input" : "textarea";
            return <label key={key}>{key === "name" ? "Filename" : "Selected excerpt"}<Tag required maxLength={key === "name" ? 120 : 3000} value={f[key]}
              onChange={e => field("files", draft.files.map((item, j) => j === i ? { ...item, [key]: e.target.value } : item))}/></label>;
          })}
          <button type="button" onClick={() => field("files", draft.files.filter((_, j) => j !== i))}>Remove excerpt</button>
        </div>)}
        {draft.files.length < 3 && <><label>Choose a README or source file<input type="file" onChange={e => { attach(e.target.files[0]); e.target.value = ""; }}/></label>
          <button type="button" onClick={() => field("files", [...draft.files, { name: "", excerpt: "" }])}>Paste an excerpt</button></>}
        <div className="fa-actions"><button className="fa-primary">Save project</button><button type="button" onClick={() => setDraft(null)}>Cancel</button></div>
      </fieldset>
    </form> : <>
      <button className="fa-new" onClick={() => { setDraft(blank()); setIssue(""); }}>Add project</button>
      {loading && <p role="status">Loading projects…</p>}
      {projects.map(p => <section key={p._id}><h3>{p.title}</h3><p>{p.contribution}</p>
        {p.repository && <a href={p.repository} target="_blank" rel="noreferrer">GitHub repository</a>}
        {p.demo && <a href={p.demo} target="_blank" rel="noreferrer">Open demo</a>}
        <p>{p.files.map(f => f.name).join(", ")}</p>
        <div className="fa-actions"><button onClick={() => review(p)}>Review in chat</button><button disabled={busy} onClick={() => edit(p)}>Edit</button>
          <button disabled={busy} onClick={() => deleting === p._id ? change(p, true) : setDeleting(p._id)}>{deleting === p._id ? "Confirm delete" : "Delete"}</button>
          {deleting === p._id && <button onClick={() => setDeleting(null)}>Cancel</button>}</div>
      </section>)}
      {hasMore && <button disabled={loading} onClick={() => { setLoading(true); setBefore(projects.at(-1)._id); }}>More projects</button>}
    </>}
  </aside>;
}
