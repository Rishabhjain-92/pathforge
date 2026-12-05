const { Project } = require("../../models/ForgeAI");
const { requireThat } = require("./errors");

function field(input, max, label, required = false) {
  const value = input ?? "";
  requireThat(typeof value === "string" && value.length <= max && (!required || value.trim()),
    400, "Check the " + label + " field (maximum " + max + " characters).");
  return label === "excerpt" ? value : value.trim();
}
function link(value, repository) {
  const text = field(value, 500, "link");
  if (!text) return "";
  let url;
  try { url = new URL(text); } catch { /* Rejected below. */ }
  requireThat(url?.protocol === "https:" && !url.username && !url.password, 400, "Use an HTTPS link without embedded credentials.");
  if (repository) requireThat(url.hostname === "github.com" && /^\/[\w.-]+\/[\w.-]+\/?$/.test(url.pathname), 400, "Enter a GitHub repository URL.");
  return url.href;
}
function projectFields(body) {
  const files = body?.files ?? [];
  requireThat(Array.isArray(files) && files.length <= 3, 400, "Attach up to three text excerpts.");
  return {
    title: field(body?.title, 100, "project title", true),
    contribution: field(body?.contribution, 1200, "your contribution", true),
    repository: link(body?.repository, true), demo: link(body?.demo, false),
    files: files.map(f => ({ name: field(f?.name, 120, "filename", true), excerpt: field(f?.excerpt, 3000, "excerpt", true) })),
  };
}

async function portfolioEvidence(owner, question) {
  const selected = question.match(/portfolio project\s+([a-f\d]{24})\b/i)?.[1];
  const query = Project.find(selected ? { owner, _id: selected } : { owner }).sort({ updatedAt: -1 });
  const projects = await query.limit(selected ? 1 : 4).lean();
  return { source: "User portfolio and selected text excerpts", projects: projects.map(p => ({
    title: p.title, contribution: p.contribution, at: p.updatedAt,
    files: p.files.map(f => ({ name: f.name, excerpt: f.excerpt.slice(0, selected ? 3000 : 400) })),
  })) };
}
module.exports = { projectFields, portfolioEvidence };
