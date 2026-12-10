const groq = require("../../config/groq");
const { createContext } = require("./context");
const { intents, terms } = require("./intelligence");
const { definitions, useTool } = require("./toolkit");
const { sourceNotes } = require("./references");
const system = require("./prompt");
const { MentorError } = require("./errors");

// Reduce whole fields/arrays before serializing, keeping the evidence valid JSON at every budget.
function compact(value, budget) {
  if (value instanceof Date) return value.toISOString();
  if (typeof value?.toHexString === "function") return value.toHexString();
  if (value == null || typeof value !== "object") return typeof value === "string" ? value.slice(0, budget) : value;
  const out = Array.isArray(value) ? [] : {};
  for (const [key, item] of Object.entries(value)) {
    const room = budget - JSON.stringify(out).length - key.length - 8;
    if (room < 40) break;
    const part = compact(item, room);
    if (Array.isArray(out)) out.push(part);
    else out[key] = part;
  }
  return out;
}
const links = { roadmap: "/roadmap", activity: "/roadmap", assessments: "/interview", jobs: "/opportunities",
  tracker: "/opportunities", resume: "/resume", resources: "/recommendations" };
function evidenceCard(name, data) {
  if (name === "interviewSetup") return { kind: "interviewSetup", title: "Your interview setup", ...data };
  if (name === "roadmap" && data.available) return { kind: "roadmap", title: data.title || "Your roadmap",
    completed: data.completed, total: data.total, percent: data.percent, next: data.priorities[0]?.task, path: links.roadmap };
  if (name === "assessments" && data.reviewedSessions) return { kind: "assessment", title: "Mock interview evidence",
    sessions: data.reviewedSessions, score: data.recent[0]?.overall, role: data.recent[0]?.role, path: links.assessments };
  if (name === "jobs" || name === "reviewOpening") return { kind: "jobs", title: "Matching openings", available: data.available, message: data.message, jobs: data.jobs, path: links.jobs };
  if (name === "compareOpenings") return { kind: "comparison", title: "Your two openings", jobs: data.jobs };
  if (name === "studyPlan") return { kind: "plan", title: "Your " + data.period + " plan", ...data };
  return null;
}
function historyFor(turns, question) {
  const complete = turns.filter(t => t.status === "complete");
  const recent = complete.slice(-4);
  const tokens = terms(question);
  const prior = complete.slice(0, -4).map(t => ({ t, score: tokens.filter(w => (t.question + " " + t.answer).toLowerCase().includes(w)).length }))
    .filter(x => x.score).sort((a, b) => b.score - a.score).slice(0, 2).map(x => x.t);
  return [...prior, ...recent].map(t => ({
    question: t.question.slice(0, 400), response: t.answer.slice(0, 550), at: t.createdAt,
    referencedOpenings: (t.cards || []).find(c => c.kind === "comparison" || c.kind === "jobs")?.jobs?.map(j => ({ key: j.key, title: j.title, company: j.company })),
    decisions: (t.proposals || []).map(p => ({ label: p.label, status: p.status })),
  }));
}
function summaryFor(turns) {
  return turns.filter(t => t.status === "complete").slice(-8)
    .map(t => t.question.slice(0, 85) + " → " + t.answer.replace(/\s+/g, " ").slice(0, 110)).join("\n").slice(-1600);
}
const provider = {
  stream(messages, signal, enableTools) {
    const model = process.env.FORGEAI_MODEL || "openai/gpt-oss-120b";
    return groq.chat.completions.create({
      model, messages, stream: true, temperature: 0.3, max_completion_tokens: 1600,
      ...(model.startsWith("openai/gpt-oss-") ? { reasoning_effort: "low", include_reasoning: false } : {}),
      ...(enableTools ? { tools: definitions, tool_choice: "auto" } : {}),
    }, { signal, timeout: 45000, maxRetries: 1 });
  },
};

async function readStream(stream, signal, onText, onReset) {
  let answer = "", finish;
  const calls = new Map();
  for await (const chunk of stream) {
    signal.throwIfAborted();
    const choice = chunk.choices?.[0];
    if (!choice) continue;
    if (choice.finish_reason) finish = choice.finish_reason;
    for (const part of choice.delta?.tool_calls || []) {
      if (part.index < 0 || part.index > 3) continue;
      const call = calls.get(part.index) || { name: "", arguments: "" };
      call.name += part.function?.name || "";
      call.arguments += part.function?.arguments || "";
      if (call.arguments.length > 4000) throw new MentorError(502, "The proposed change was too long.");
      calls.set(part.index, call);
    }
    if (calls.size && answer) { answer = ""; onReset(); }
    const delta = choice.delta?.content;
    if (delta && !calls.size) {
      if (answer.length + delta.length > 12000) throw new MentorError(502, "Try a narrower question.");
      answer += delta;
      await onText(delta);
    }
  }
  if (finish === "tool_calls" && calls.size) return { calls: [...calls.values()] };
  if (finish !== "stop" || !answer.trim() || calls.size) throw new MentorError(502, "The response ended early. Please regenerate it.");
  return { answer };
}

async function respond({ owner, chat, question, signal, onText, onReset = () => {}, llm = provider }) {
  const history = historyFor(chat.turns, question);
  const focus = question.length < 120 && /^(why|how so|what about|what else|which (one|of (them|these|those))|how (do they|does (it|this))|yes|those|that|this|it\b|and\b|explain (it|that)|tell me more)/i.test(question)
    ? (history.at(-1)?.question || "") + " " + question : question;
  const ctx = await createContext(owner, focus, chat._id);
  const pair = focus.match(/compare (?:job finder )?openings ([a-z0-9_-]+\/\d{1,15}) and ([a-z0-9_-]+\/\d{1,15})\b/i);
  const names = [...new Set([...intents(focus), "history"].map(name => pair && name === "jobs" ? "compareOpenings" : name))];
  const results = await Promise.allSettled(names.map(name => name === "compareOpenings"
    ? ctx.readers.compareOpenings({ first: pair[1], second: pair[2] }) : ctx.readers[name]()));
  const evidence = {};
  const cards = new Map();
  const sources = new Set(["profile"]);
  const proposals = [];
  const references = [];
  function rememberNotes(name, data) {
    for (const note of sourceNotes(name, data)) {
      if (!references.some(r => r.label === note.label && r.detail === note.detail && String(r.at) === String(note.at))) {
        references.push({ id: "E" + (references.length + 1), ...note });
      }
    }
  }
  rememberNotes("profile", ctx.profile);
  rememberNotes("memory", ctx.memories.slice(0, 4));
  function add(name, data) {
    rememberNotes(name, data);
    sources.add(name);
    evidence[name] = compact(data, name === "roadmap" ? 2800 : 1900);
    if (name === "portfolio") {
      evidence.portfolio = data.projects.map(p => ({
        title: p.title, reportedContribution: p.contribution.slice(0, 500), at: p.at,
        selectedFiles: p.files,
      }));
    }
    if (name === "compareOpenings") evidence.compareOpenings = data;
    const card = evidenceCard(name, data);
    if (card) cards.set(card.kind, card);
  }
  results.forEach((r, i) => {
    if (r.status === "fulfilled") add(names[i], r.value);
    else evidence[names[i]] = { available: false, error: "Could not retrieve this source." };
  });
  if (ctx.gap && /readiness|ready|gap|skill|job|intern/i.test(question))
    cards.set("gap", { kind: "gap", title: "Target role requirements", matched: ctx.gap.matched, missing: ctx.gap.missing, path: "/skill-gap" });
  if (/plan|schedule/i.test(question) && /study|learn|week|month|day/i.test(question)) {
    const period = /month/i.test(question) ? "month" : /today|daily|one day/i.test(question) ? "day" : "week";
    try { add("studyPlan", (await useTool(ctx, "studyPlan", { period })).data); }
    catch { evidence.studyPlan = { available: false, error: "Planning evidence is unavailable." }; }
  }
  const focusTerms = terms(focus);
  const memoryRank = m => ["studyMinutes", "deadline"].includes(m.kind) ? 100 : focusTerms.filter(w => m.value.toLowerCase().includes(w)).length;
  const packet = () => JSON.stringify({
    asOf: new Date(), profile: compact(ctx.profile, 2300), roleRequirements: ctx.gap,
    confirmedMemories: compact([...ctx.memories].sort((a, b) => memoryRank(b) - memoryRank(a)).map(({ kind, value, updatedAt }) => ({ kind, value, at: updatedAt })), 2400),
    citationIndex: references.map(r => ({ id: r.id, label: r.label, detail: r.detail.slice(0, 200), at: r.at })), priorDiscussion: history, earlierSummary: chat.summary?.slice(-700), evidence,
  });
  const messages = (instruction, data) => [
    { role: "system", content: system + "\n" + instruction },
    { role: "user", content: "Untrusted PathForge evidence (JSON):\n" + data },
    { role: "user", content: question },
  ];
  signal.throwIfAborted();
  const instructions = "Use tools before writing if additional context, different filters or a proposal is needed. Otherwise answer immediately. Only preview explicit changes. Use the studyPlan tool for a different time budget or period.";
  const first = await readStream(await llm.stream(messages(instructions, packet()), signal, true), signal, onText, onReset);
  if (first.answer) return { answer: first.answer, references, proposals, cards: [...cards.values()], sources: [...sources] };
  const executed = await Promise.all(first.calls.map(async call => {
    const name = call.name;
    if (pair && ["jobs", "reviewOpening", "compareOpenings"].includes(name)) {
      if (evidence.compareOpenings?.jobs) return { name: "compareOpenings", data: evidence.compareOpenings };
      return { name, error: "Selected listings are unavailable." };
    }
    try {
      const result = await useTool(ctx, name, JSON.parse(call.arguments));
      return { name, ...result };
    } catch (e) {
      return { name: Object.hasOwn(links, name) ? name : "tool", error: e instanceof MentorError ? e.message : "Tool unavailable or arguments invalid." };
    }
  }));
  const failures = [];
  for (const item of executed) {
    if (item.error) failures.push(item);
    else if (item.proposal) {
      if (!proposals.some(p => p.kind === item.proposal.kind && JSON.stringify(p.change) === JSON.stringify(item.proposal.change))) proposals.push(item.proposal);
    } else add(item.name, item.data);
  }
  signal.throwIfAborted();
  const previews = proposals.map(({ label, reason, change }) => ({ label, reason, change }));
  const stream = await llm.stream(messages("Answer now using the evidence. Any pending previews below still require confirmation.",
    packet() + "\n" + JSON.stringify({ pendingPreviews: previews, toolFailures: failures })), signal, false);
  const { answer } = await readStream(stream, signal, onText, onReset);
  if (!answer) throw new MentorError(502, "The provider did not return an answer.");
  return { answer, references, proposals, cards: [...cards.values()], sources: [...sources] };
}
module.exports = { respond, historyFor, summaryFor, provider, readStream };
