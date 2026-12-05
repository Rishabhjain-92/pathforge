import { Fragment, useState } from "react";
import { Link } from "react-router-dom";

const allowed = new Set(["/profile", "/roadmap", "/interview", "/resume", "/opportunities", "/skill-gap", "/recommendations", "/analytics"]);
const tick = String.fromCharCode(96);
function Citation({ note }) {
  const [open, setOpen] = useState(false);
  return <span className="fa-citation">
    <button type="button" aria-expanded={open} aria-label={"Why this recommendation? " + note.label}
      onClick={() => setOpen(v => !v)}>Why? [{note.id}]</button>
    {open && <span className="fa-citation-detail"><strong>{note.label}</strong>
      <span>{note.detail}</span><small>{note.at ? "Record dated " + new Date(note.at).toLocaleDateString() : "Record date unavailable"}</small></span>}
  </span>;
}
function inline(text, references) {
  const tokens = /(\[E\d{1,3}\]|\*\*[^*\n]+\*\*|\x60[^\x60\n]+\x60|\[[^\]\n]+\]\([^)\n]+\)|\*[^*\n]+\*)/g;
  return text.split(tokens).map((part, i) => {
    if (/^\[E\d+\]$/.test(part)) {
      const note = references.find(r => r.id === part.slice(1, -1));
      return note ? <Citation key={i} note={note}/> : null;
    }
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith(tick) && part.endsWith(tick)) return <code key={i}>{part.slice(1, -1)}</code>;
    if (part.startsWith("*") && part.endsWith("*")) return <em key={i}>{part.slice(1, -1)}</em>;
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (link) return allowed.has(link[2]) ? <Link to={link[2]} key={i}>{link[1]}</Link> : <Fragment key={i}>{link[1]}</Fragment>;
    return part;
  });
}
// Render the chat's Markdown subset as React text nodes, including unfinished streamed fences.
export default function Markdown({ text, references = [] }) {
  const blocks = [];
  let lines = [], mode = "", language = "";
  function flush() {
    if (!lines.length) return;
    const key = blocks.length;
    if (mode === "code") blocks.push(<pre key={key} aria-label={language || "Code"}><code>{lines.join("\n")}</code></pre>);
    else if (mode === "ol" || mode === "ul") {
      const Tag = mode;
      blocks.push(<Tag key={key}>{lines.map((l, i) => <li key={i}>{inline(l, references)}</li>)}</Tag>);
    } else blocks.push(<p key={key}>{inline(lines.join("\n"), references)}</p>);
    lines = [];
  }
  for (const line of text.split("\n")) {
    if (line.trimStart().startsWith(tick.repeat(3))) {
      flush();
      mode = mode === "code" ? "" : "code";
      language = line.trim().slice(3);
    } else if (mode === "code") lines.push(line);
    else if (!line.trim()) { flush(); mode = ""; }
    else if (/^#{1,6}\s/.test(line)) { flush(); mode = ""; blocks.push(<h4 key={blocks.length}>{inline(line.replace(/^#{1,6}\s+/, ""), references)}</h4>); }
    else {
      const bullet = /^\s*([-*+]|\d+[.)])\s+(.+)/.exec(line);
      const next = bullet ? (/\d/.test(bullet[1]) ? "ol" : "ul") : "p";
      if (next !== mode) { flush(); mode = next; }
      lines.push(bullet ? bullet[2] : line);
    }
  }
  flush();
  return <div className="fa-markdown">{blocks}</div>;
}
