// Only compare constraints explicitly stated in the employer's posting.
const degreePatterns = [
  ["B.Tech", /\bb\.?\s?tech\b|bachelor(?:'s)? of technology/i],
  ["B.E.", /\bB\.?E\.?(?=\s*[/,]|\s+(?:degree|required)|$)|\b[Bb]achelor(?:'s)? of [Ee]ngineering/],
  ["B.Sc", /\bb\.?sc\b|bachelor(?:'s)? of science/i],
  ["BCA", /\bbca\b|bachelor(?:'s)? of computer applications/i],
  ["M.Tech", /\bm\.?tech\b|master(?:'s)? of technology/i],
  ["MCA", /\bmca\b|master(?:'s)? of computer applications/i],
  ["Bachelor", /\bbachelor/i], ["Master", /\bmaster/i], ["PhD", /\bph\.?d\b/i],
];
function degrees(text) {
  return degreePatterns.filter(([, re]) => re.test(text || "")).map(([name]) => name);
}

function placementCriteria(text) {
  const lines = text.split(/\n|(?<=[.!?])\s+(?=[A-Z])/).map(s => s.trim()).filter(Boolean);
  const yearList = /\b20\d\d(?:\s*(?:,|\/|[-–—]|and|or|to)\s*20\d\d)*\b/.source;
  const batchPattern = new RegExp(
    "(?:(?:class|batch(?:es)?)\\s*(?:of|:)?|graduat(?:ing|ion year)\\s*(?:in|of|:)?)\\s*(" +
      yearList + ")|(" + yearList + ")\\s+(?:batch|graduates?|passouts?)\\b", "i");
  const batchLines = lines.filter(line => batchPattern.test(line));
  const years = new Set();
  const constrained = batchLines.every(line => !/or (?:earlier|later)|before|after|onwards|except|prefer|ineligible|not eligible/i.test(line));
  if (constrained) {
    for (const line of batchLines) {
      const hit = line.match(batchPattern);
      const list = hit[1] || hit[2];
      for (const year of list.match(/20\d\d/g)) years.add(year);
      const range = list.match(/(20\d\d)\s*(?:[-–—]|to)\s*(20\d\d)/i);
      if (range && +range[2] - +range[1] <= 10)
        for (let y = +range[1]; y <= +range[2]; y++) years.add(String(y));
    }
  }
  const expPattern = /\b(\d{1,2})(?:\+|\s*[-–]\s*\d{1,2})?\s*(?:years?|yrs?)(?:\s+of)?\s+(?:(?:relevant|professional|industry|work|prior|software development)\s+)*experience/i;
  const experience = lines.find(line => expPattern.test(line));
  const education = lines.find(line => degrees(line).length);
  return {
    batch: batchLines.join(" ").slice(0, 350), years: [...years],
    experience: experience?.slice(0, 350),
    minimum: experience && !/prefer|ideal|up to|maximum|at most|no more than|or equivalent|\bor\b/i.test(experience)
      ? Number(experience.match(expPattern)[1]) : null,
    education: education?.slice(0, 350),
  };
}

function placementFit(criteria = {}, profile = {}) {
  const checks = [];
  function add(label, evidence, result, detail) {
    checks.push({ label, evidence, result, detail });
  }
  const batch = profile.graduationYear;
  const years = criteria.years || [];
  add("Batch", criteria.batch, batch && years.length ? (years.includes(String(batch)) ? "match" : "gap") : "unknown",
    batch ? "Your graduation year: " + batch : "Add your graduation year in Profile.");
  const exp = profile.experienceYears;
  add("Experience", criteria.experience, exp != null && criteria.minimum != null
    ? (exp >= criteria.minimum ? "match" : "gap") : "unknown",
    exp != null ? "Your experience: " + exp + " years" : "Add your experience in Profile.");
  const own = degrees(profile.degree);
  if (/^BE$/i.test(profile.degree || "")) own.push("B.E.");
  if (own.some(v => ["B.Tech", "B.E.", "B.Sc", "BCA"].includes(v))) own.push("Bachelor");
  if (own.some(v => ["M.Tech", "MCA"].includes(v))) own.push("Master");
  const wanted = degrees(criteria.education);
  // A differing degree, an alternate qualification, or a discipline may need manual review.
  const namedDegrees = wanted.filter(v => !["Bachelor", "Master"].includes(v));
  const comparable = namedDegrees.length ? namedDegrees : wanted;
  const degreeMatches = own.some(v => comparable.includes(v));
  const restricted = own.length && wanted.length && /\bonly\b/i.test(criteria.education) &&
    !/equivalent|prefer|except/i.test(criteria.education);
  add("Degree type", criteria.education, degreeMatches ? "match" : restricted ? "gap" : "unknown",
    profile.degree ? "Your degree: " + profile.degree : "Add your degree in Profile.");
  const gap = checks.find(c => c.result === "gap");
  let summary = "Placement criteria unspecified";
  if (gap?.label === "Experience") summary = criteria.minimum + "+ years listed · your profile: " + exp;
  else if (gap?.label === "Batch") summary = "Listed batches: " + years.join(", ") + " · your batch: " + batch;
  else if (gap) summary = "Review the employer’s degree requirement";
  else if (checks.every(c => c.result === "match")) summary = "Batch, experience and degree type match";
  else if (batch && years.includes(String(batch))) summary = batch + " batch listed · review remaining criteria";
  else if (years.length) summary = "Listed batches: " + years.join(", ");
  else if (criteria.minimum != null) summary = criteria.minimum + "+ years of experience listed";
  else if (checks.some(c => c.evidence)) summary = "Review placement criteria";
  return { checks, summary };
}
module.exports = { placementCriteria, placementFit };
