// These are snapshots of records retrieved for this turn. Only server-issued IDs can open a citation.
function sourceNotes(name, data) {
  const notes = [];
  const add = (label, detail, at) => {
    if (detail) notes.push({ label, detail: detail.slice(0, 650), at: at || null });
  };
  if (name === "profile") {
    add("Career profile", [data.targetRole && "Target role: " + data.targetRole,
      data.skills?.length && "Listed skills: " + data.skills.join(", ")].filter(Boolean).join(". "), data.at);
  } else if (name === "roadmap" && data.available) {
    add("Roadmap progress", data.completed + " of " + data.total + " tasks complete in " + data.title, null);
    for (const t of [...data.priorities, ...data.related].slice(0, 6))
      add("Roadmap · Month " + t.month + " · Task " + t.index, t.task + (t.done ? " (completed)" : " (pending)"), t.completedAt);
  } else if (name === "assessments") {
    for (const q of [...data.needsPractice, ...(data.relatedAnswers || [])]) add("Evaluated interview question", q.topic + " · " + q.score + "/100", q.at);
    for (const s of data.recent) if (s.overall != null) add(s.role + " · " + s.difficulty + " " + s.type + " interview", "Scorecard: " + s.overall + "/100", s.at);
  } else if (name === "portfolio") {
    for (const p of data.projects) {
      add(p.title + " · Reported contribution", p.contribution, p.at);
      for (const f of p.files) {
        for (let start = 0; start < f.excerpt.length; start += 600) {
          const end = Math.min(start + 600, f.excerpt.length);
          add(p.title + " · " + f.name + " · chars " + (start + 1) + "–" + end,
            f.excerpt.slice(start, end), p.at);
        }
      }
    }
  } else if (["jobs", "reviewOpening", "compareOpenings"].includes(name)) {
    for (const j of data.jobs.filter(j => !j.unavailable))
      add(j.company + " · " + j.title, [j.key, "Matched: " + (j.match.matched.join(", ") || "none recorded"),
        "Missing from profile: " + (j.match.missing.join(", ") || "none recorded"), j.qualifications, j.experience,
        "Authenticity: " + j.risk, j.closesAt && "Deadline: " + j.closesAt].filter(Boolean).join(" · "), j.checkedAt);
  } else if (name === "resume" && data.analysis) {
    add("Resume analysis", [...data.analysis.skills, ...data.analysis.improvements].join(" · "), data.analyzedAt);
  } else if (name === "memory") {
    for (const m of data) add("Confirmed career memory · " + m.kind, m.value, m.updatedAt);
  } else if (name === "resources") {
    for (const p of data.suggestedProjects) add("Previous project suggestion", p.title + " · " + p.skills.join(", "), data.at);
  } else if (name === "tracker") {
    for (const e of data.entries) add("Application tracker · " + e.company, e.title + " · " + e.status, e.at);
  } else if (name === "activity") {
    for (const t of data.pending.slice(0, 3)) add("Pending learning task", t.title, t.createdAt);
  }
  return notes;
}
module.exports = { sourceNotes };
