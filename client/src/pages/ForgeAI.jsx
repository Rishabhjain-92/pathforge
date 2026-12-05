import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, ArrowUpRight, BookOpen, BriefcaseBusiness, CalendarDays, ChartNoAxesCombined, Check, Copy, History as HistoryIcon, Layers, ListChecks, Map, MessageSquarePlus, PanelRight, RefreshCw, Sparkles, Square, Target, ThumbsDown, ThumbsUp } from "lucide-react";
import { useLocation } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuth } from "../context/AuthContext";
import { api, newRequestId, streamTurn } from "../components/forgeai/api";
import { EvidenceCard, Proposal, Sources } from "../components/forgeai/Cards";
import { CareerPanel, History } from "../components/forgeai/Panels";
import Portfolio from "../components/forgeai/Portfolio";
import Markdown from "../components/forgeai/Markdown";
import "./ForgeAI.css";

function Welcome({ context, send, disabled }) {
  const role = context?.profile.targetRole;
  const topic = context?.roadmap.priorities?.[0]?.category;
  const prompts = [
    [ChartNoAxesCombined, "Analyse my career progress"], [BookOpen, topic ? "What should I learn next in " + topic + "?" : "What should I learn next?"],
    [Target, "Identify my weak skills"], [BriefcaseBusiness, role ? "Am I ready for " + role + " internships?" : "Am I ready for internships?"],
    [CalendarDays, "Create my weekly study plan"], [Map, "Improve my career roadmap"],
    [Layers, "Find jobs matching my skills"], [ListChecks, "What should I focus on today?"],
  ];
  return <div className="fa-welcome"><div className="fa-sigil"><Sparkles size={28} strokeWidth={1.6}/></div>
    <h2>What's your next move?</h2><p>Your personal AI career mentor, powered by your goals, skills and learning progress.</p>
    <div className="fa-prompts">{prompts.map(([Icon, label]) => <button key={label} disabled={disabled} onClick={() => send(label)}>
      <Icon size={16}/><span>{label}</span><ArrowUpRight size={13}/></button>)}</div></div>;
}
function Thread({ slot, context, onCreated, onUpdate, onApplied }) {
  const [initialId] = useState(slot.id);
  const [chat, setChat] = useState({ _id: initialId, title: "", turns: [] });
  const [draft, setDraft] = useState(slot.prompt || (slot.opening ? "Should I apply for Job Finder opening " + slot.opening + "? Compare my profile with its requirements." : ""));
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(Boolean(initialId));
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [issue, setIssue] = useState("");
  const [acting, setActing] = useState(false);
  const [copied, setCopied] = useState("");
  const run = useRef(null);
  const mounted = useRef(true);
  const threadEnd = useRef(null);
  const follow = useRef(true);
  const chatId = chat._id;
  const serverRunning = chat.turns.some(t => t.status === "running");
  const busy = sending || serverRunning || loading || loadFailed;
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; run.current?.abort(); };
  }, []);
  useEffect(() => {
    if (!initialId) return;
    const ctrl = new AbortController();
    api("/conversations/" + initialId, "GET", undefined, ctrl.signal)
      .then(data => { setChat(data); setLoadFailed(false); })
      .catch(e => { if (!ctrl.signal.aborted) { setIssue(e.message); setLoadFailed(true); } })
      .finally(() => { if (!ctrl.signal.aborted) setLoading(false); });
    return () => ctrl.abort();
  }, [initialId, attempt]);
  useEffect(() => {
    if (sending || !serverRunning || !chatId) return;
    const ctrl = new AbortController();
    let timer;
    async function poll() {
      try {
        const data = await api("/conversations/" + chatId, "GET", undefined, ctrl.signal);
        setChat(data);
        if (data.turns.some(t => t.status === "running")) timer = setTimeout(poll, 2000);
        else onUpdate();
      } catch (e) { if (!ctrl.signal.aborted) { setIssue(e.message); timer = setTimeout(poll, 5000); } }
    }
    timer = setTimeout(poll, 650);
    return () => { ctrl.abort(); clearTimeout(timer); };
  }, [sending, serverRunning, chatId, onUpdate]);
  useEffect(() => {
    const el = threadEnd.current;
    if (el && follow.current) el.scrollTop = el.scrollHeight;
  }, [chat.turns]);
  async function send(question, regenerate) {
    if (busy || run.current || !question.trim()) return;
    const ctrl = new AbortController();
    run.current = ctrl;
    setIssue(""); setSending(true);
    const requestId = newRequestId();
    let id = chat._id;
    const modifyTurn = patch => setChat(c => ({ ...c, turns: c.turns.map(t => t.requestId === requestId ? { ...t, ...patch } : t) }));
    try {
      if (!id) {
        const created = await api("/conversations", "POST", {}, ctrl.signal);
        if (!mounted.current) return;
        id = created._id;
        onCreated(id);
      }
      follow.current = true;
      setChat(c => ({ ...c, _id: id, turns: [...c.turns, { _id: requestId, requestId, question, answer: "", status: "running" }] }));
      if (!regenerate) setDraft("");
      await streamTurn(id, { requestId, ...(regenerate ? { regenerate } : { message: question }) }, ctrl.signal, event => {
        if (event.type === "start") { modifyTurn({ _id: event.id }); setChat(c => ({ ...c, title: event.title })); }
        if (event.type === "reset") modifyTurn({ answer: "" });
        if (event.type === "text") setChat(c => ({ ...c, turns: c.turns.map(t => t.requestId === requestId ? { ...t, answer: t.answer + event.text } : t) }));
        if (event.type === "done") modifyTurn(event.turn);
      });
    } catch (e) {
      if (!mounted.current) return;
      const error = ctrl.signal.aborted ? "Generation stopped." : e.message;
      setIssue(error);
      modifyTurn({ status: ctrl.signal.aborted ? "stopped" : "failed", error });
      if (id) {
        try {
          const data = await api("/conversations/" + id);
          if (!mounted.current) return;
          setChat(data);
          if (!regenerate && !data.turns.some(t => t.requestId === requestId)) setDraft(question);
        } catch { if (!regenerate) setDraft(question); }
      }
    } finally {
      if (mounted.current) { setSending(false); onUpdate(); }
      run.current = null;
    }
  }
  async function act(fn) {
    if (acting) return;
    setActing(true); setIssue("");
    try { await fn(); } catch (e) { setIssue(e.message); } finally { setActing(false); }
  }
  const decide = (proposalId, decision) => act(async () => {
    const result = await api("/conversations/" + chatId + "/proposals/" + proposalId, "POST", { decision });
    setChat(c => ({ ...c, turns: c.turns.map(t => ({ ...t, proposals: t.proposals?.map(p => p._id === proposalId ? { ...p, status: result.status } : p) })) }));
    if (result.status === "accepted") { onApplied(); toast.success(result.label + " · applied"); }
  });
  const feedback = (t, vote) => act(async () => {
    const value = t.feedback === vote ? null : vote;
    await api("/conversations/" + chatId + "/turns/" + t._id + "/feedback", "PATCH", { feedback: value });
    setChat(c => ({ ...c, turns: c.turns.map(m => m._id === t._id ? { ...m, feedback: value } : m) }));
  });
  const copy = async t => {
    try { await navigator.clipboard.writeText(t.answer); setCopied(t._id); } catch { setIssue("Copy is unavailable in this browser. Select the reply to copy its text."); }
  };
  return <section className="fa-thread" aria-label="Mentor conversation">
    {chat.turns.length > 0 && <h2 className="fa-thread-title">{slot.rename || chat.title || "New conversation"}</h2>}
    <div className="fa-scroll" ref={threadEnd} onScroll={e => { const el = e.currentTarget; follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
      {loading ? <p className="fa-center" role="status">Opening conversation…</p> : !chat.turns.length && !loadFailed && <Welcome context={context} send={send} disabled={busy}/>}
      {chat.turns.map((turn, i) => <div className="fa-turn" key={turn.requestId}>
        <div className="fa-question">{turn.question}</div><div className="fa-byline"><Sparkles size={15}/> ForgeAI</div>
        {turn.answer && <Markdown text={turn.answer} references={turn.references}/>}
        {turn.status === "running" && <p role="status" className="fa-thinking">{turn.answer ? "Writing…" : "Reviewing your context…"}</p>}
        {turn.error && <p className="fa-error" role="status">{turn.error}</p>}
        {!!turn.cards?.length && <details className="fa-evidence" open={turn.cards.some(c => ["jobs", "plan", "comparison"].includes(c.kind)) || undefined}>
          <summary>Evidence and next steps <span>{turn.cards.length}</span></summary><div>{turn.cards.map(c => <EvidenceCard key={c.kind} card={c}/>)}</div></details>}
        {turn.status === "complete" && <Sources names={turn.sources}/>}
        {!!turn.references?.length && <details className="fa-evidence"><summary>Source records for this reply</summary>
          {turn.references.map(r => <div key={r.id} className="fa-card"><b>[{r.id}] {r.label}</b><p>{r.detail}</p>
            <small>{r.at ? "Record dated " + new Date(r.at).toLocaleDateString() : "Record date unavailable"}</small></div>)}</details>}
        {turn.proposals?.map(p => <Proposal key={p._id} proposal={p} onDecision={decide} busy={acting || busy}/>)}
        {turn.status !== "running" && <div className="fa-tools">
          {turn.answer && <button title="Copy response" aria-label="Copy response" onClick={() => copy(turn)}>{copied === turn._id ? <Check size={15}/> : <Copy size={15}/>}</button>}
          {turn.status === "complete" && [[ThumbsUp, "up", "Helpful"], [ThumbsDown, "down", "Unhelpful"]].map(([Icon, vote, title]) =>
            <button key={vote} aria-label={title} title={title} aria-pressed={turn.feedback === vote} disabled={acting} onClick={() => feedback(turn, vote)}><Icon size={15}/></button>)}
          {i === chat.turns.length - 1 && <button disabled={busy} onClick={() => send(turn.question, turn._id)} title="Regenerate response"><RefreshCw size={14}/>Regenerate</button>}
        </div>}
      </div>)}
    </div>
    {issue && <div role="alert" className="fa-issue">{issue} {loadFailed && <button onClick={() => { setIssue(""); setLoading(true); setAttempt(n => n + 1); }}>Retry</button>}</div>}
    <form className="fa-composer" onSubmit={e => { e.preventDefault(); send(draft.trim()); }}>
      <textarea aria-label="Message ForgeAI" rows="2" maxLength={4000} value={draft} onChange={e => setDraft(e.target.value)}
        placeholder="Ask about your next step…" onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(draft.trim()); } }}/>
      <div><span>ForgeAI · Personal mentor</span>
        {sending ? <button type="button" className="fa-send" aria-label="Stop generation" title="Stop generation" onClick={() => run.current?.abort()}><Square size={15}/></button>
          : <button className="fa-send" disabled={busy || !draft.trim()} aria-label="Send message" title="Send"><ArrowUp size={19}/></button>}</div>
    </form>
  </section>;
}
export default function ForgeAI() {
  const { refreshUser } = useAuth();
  const location = useLocation();
  const [slot, setSlot] = useState(() => {
    const keyPattern = /^[a-z0-9_-]+\/\d{1,15}$/;
    const pair = location.state?.openings;
    const prompt = Array.isArray(pair) && pair.length === 2 && pair[0] !== pair[1] && pair.every(k => typeof k === "string" && keyPattern.test(k))
      ? "Compare Job Finder openings " + pair.join(" and ") + ". Which should I prioritize given my experience and goals?" : "";
    return { id: null, key: 0, prompt, opening: keyPattern.test(location.state?.opening || "") ? location.state.opening : null };
  });
  const [panel, setPanel] = useState(() => window.innerWidth >= 1150 ? "context" : null);
  const [revision, setRevision] = useState(0);
  const [contextVersion, setContextVersion] = useState(0);
  const [context, setContext] = useState(null);
  const [error, setError] = useState("");
  const updated = useCallback(() => setRevision(n => n + 1), []);
  const reload = useCallback(() => setContextVersion(n => n + 1), []);
  useEffect(() => {
    window.addEventListener("focus", reload);
    return () => window.removeEventListener("focus", reload);
  }, [reload]);
  useEffect(() => {
    const ctrl = new AbortController();
    api("/context", "GET", undefined, ctrl.signal).then(data => { setContext(data); setError(""); })
      .catch(e => { if (!ctrl.signal.aborted) setError(e.message); });
    return () => ctrl.abort();
  }, [contextVersion]);
  function open(id) {
    setSlot(s => ({ id, key: s.key + 1 }));
    if (window.innerWidth < 1150) setPanel(null);
  }
  return <div className="fa">
    <header className="fa-header"><div className="fa-brand"><span><Sparkles size={21}/></span><div><h1>ForgeAI</h1><p>Career mentor</p></div></div>
      <nav aria-label="Mentor tools"><button aria-label="New chat" title="New chat" onClick={() => open(null)}><MessageSquarePlus size={17}/><span>New chat</span></button>
        <button aria-label="Conversation history" title="Conversation history" aria-pressed={panel === "history"} onClick={() => setPanel(p => p === "history" ? null : "history")}><HistoryIcon size={17}/><span>History</span></button>
        <button aria-label="Project portfolio" title="Project portfolio" aria-pressed={panel === "portfolio"} onClick={() => setPanel(p => p === "portfolio" ? null : "portfolio")}><BriefcaseBusiness size={17}/><span>Portfolio</span></button>
        <button aria-label="Career context" title="Career context" aria-pressed={panel === "context"} onClick={() => setPanel(p => p === "context" ? null : "context")}><PanelRight size={17}/><span>Context</span></button></nav></header>
    <div className={"fa-workspace " + (panel ? "has-panel" : "")}>
      {panel === "history" && <History current={slot.id} revision={revision} open={open} create={() => open(null)} close={() => setPanel(null)}
        removed={id => { if (id === slot.id) open(null); updated(); }} changed={(id, title) => { if (id === slot.id) setSlot(s => ({ ...s, rename: title })); updated(); }}/>}
      <Thread key={slot.key} slot={slot} context={context} onCreated={id => setSlot(s => ({ ...s, id }))} onUpdate={updated} onApplied={() => { reload(); refreshUser(); }}/>
      {panel === "portfolio" && <Portfolio close={() => setPanel(null)} review={project => {
        setSlot(s => ({ id: null, key: s.key + 1, prompt: "Review portfolio project " + project._id + " (" + project.title + "). What does my work demonstrate for my target role, and what could I improve?" }));
        setPanel(null);
      }}/>}
      {panel === "context" && <CareerPanel data={context} error={error} reload={reload} close={() => setPanel(null)}/>}
    </div>
  </div>;
}
