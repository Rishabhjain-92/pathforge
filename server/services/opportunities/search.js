const { placementFit } = require("./eligibility");
const { assess, profileMatch } = require("./assessment");

const { includesIndia, matchesLocation } = require("./location");

const options = {
  market: ["", "India first", "India only", "Worldwide"],
  type: ["", "Jobs", "Internship", "Full-time", "Part-time", "Contract", "Contract / part-time"],
  mode: ["", "Remote", "Hybrid", "On-site"],
  level: ["", "Fresher", "Experienced"],
  sort: ["", "Relevant", "Recent", "Authenticity", "Salary", "Profile match", "Deadline"],
  currency: ["", "INR", "USD", "EUR", "GBP", "$"],
  period: ["", "month", "year", "week", "hour"],
};

function parseFilters(query) {
  const filters = {};
  for (const key of ["role", "location", "skill", "companyType", "duration", ...Object.keys(options)]) {
    const value = query[key] ?? "";
    if (
      typeof value !== "string" ||
      value.length > (key === "role" ? 200 : 100) ||
      (options[key] && !options[key].includes(value))
    )
      throw new Error("Invalid " + key);
    filters[key] = value.trim();
  }
  for (const key of ["lowRisk", "remote", "official", "includeUnknownBatch", "indianEmployer"]) {
    if (query[key] !== undefined && !["true", "false"].includes(String(query[key])))
      throw new Error("Invalid " + key);
    filters[key] = String(query[key]) === "true";
  }
  for (const [key, max] of Object.entries({
    minPay: 1e9,
    maxPay: 1e9,
    minScore: 100,
    minMatch: 100,
    graduation: 2100,
    since: 365,
    closing: 365,
    page: 9999,
  })) {
    const value = query[key];
    if (value === undefined || value === "") continue;
    if (
      typeof value !== "string" ||
      !/^\d{1,10}$/.test(value) ||
      +value > max ||
      (key === "page" && +value < 1)
    )
      throw new Error("Invalid " + key);
    filters[key] = +value;
  }
  if (
    filters.minPay > filters.maxPay ||
    ((filters.minPay != null || filters.maxPay != null || filters.sort === "Salary") &&
      (!filters.currency || !filters.period))
  )
    throw new Error("Choose a currency and pay period for salary comparisons.");
  filters.page ||= 1;
  return filters;
}

function interpret(input) {
  let role = input.trim().replace(/[.!?]+$/, "");
  const result = {};
  const extract = (pattern, fn) => {
    role = role.replace(pattern, (...args) => {
      fn(...args);
      return " ";
    });
  };
  extract(
    /\b(?:(?:salary|pay|ctc)\s+)?(?:above|over|at least|from)\s*(?:₹|inr|rs\.?)?\s*(\d+(?:\.\d+)?)\s*(?:lpa|lakhs?\s+(?:per\s+(?:annum|year)|ctc))\b/i,
    (_, amount) => {
      result.minPay = String(Math.round(Number(amount) * 100000));
      result.currency = "INR";
      result.period = "year";
    },
  );
  extract(
    /\b(?:stipend|salary|pay)?\s*(?:above|over|at least|from)\s*(₹|inr|\$|usd|£|€)\s*([\d,]+)(k)?(?:\s*(?:\/|per)\s*(month|year|hour|week))?/i,
    (_, c, n, k, period) => {
      result.minPay = String(Number(n.replaceAll(",", "")) * (k ? 1000 : 1));
      result.currency = /₹|inr/i.test(c)
        ? "INR"
        : /£/.test(c)
          ? "GBP"
          : /€/.test(c)
            ? "EUR"
            : c === "$"
              ? "$"
              : "USD";
      result.period = period || (/stipend|intern/i.test(input) ? "month" : "year");
    },
  );
  extract(/\b(?:at |with |from )?(?:indian|india[- ]based) (?:companies|employers|startups)\b/i, () => {
    result.indianEmployer = "true";
  });
  extract(/\b(?:in |across )?(?:all countries|worldwide|globally)\b/i, () => {
    result.market = "Worldwide";
  });
  extract(/\bfor\s+(20\d\d)\s+graduates?\b/i, (_, y) => {
    result.graduation = y;
  });
  extract(/\b(?:in|near)\s+([a-z][a-z .-]{1,70}?)(?=\s+(?:for|with|above|paying)\b|$)/i, (_, l) => {
    result.location = l.trim();
  });
  extract(/\b(remote|hybrid|on[- ]site)\b/i, (_, m) => {
    result.mode = /^remote$/i.test(m) ? "Remote" : /^hybrid$/i.test(m) ? "Hybrid" : "On-site";
  });
  extract(/\b(?:entry[- ]level|freshers?|new grads?)\b/i, () => {
    result.level = "Fresher";
  });
  extract(/\bintern(?:ship)?s?\b/i, () => {
    result.type = "Internship";
  });
  extract(/\b(full[- ]time|part[- ]time|contract)\b/i, (_, type) => {
    result.type ||= /^full/i.test(type) ? "Full-time" : /^part/i.test(type) ? "Part-time" : "Contract";
  });
  result.role = role
    .replace(/\b(find|me|jobs?|roles?|openings?|opportunities|with|for|a|an|the|stipend|please)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return result;
}

function normalized(text) {
  return text
    .toLowerCase()
    .replace(/(front|back|full)[ -](end|stack)/g, "$1$2")
    .replace(/\b(?:swe|sde)\b/g, "software engineer")
    .replace(/\b(?:developer|engineering|engineers|developers)\b/g, "engineer")
    .replace(/machine learning|ai\/ml/g, "ml");
}

function decorate(job, board, snapshot, profile, now) {
  const verification = assess(
    { official: true, checkedAt: snapshot.checkedAt, screened: job.screened, findings: job.signals || [] },
    now,
  );
  return {
    ...job,
    board: board.id,
    company: board.name,
    indianEmployer: board.indianEmployer === true,
    inIndia: job.inIndia ?? includesIndia(job.location),
    careers: board.careers,
    checkedAt: snapshot.checkedAt,
    verification,
    eligibility: placementFit(job.criteria, profile),
    match: profileMatch(job, profile),
  };
}

function rank(job, f, profile, now) {
  const title = normalized(job.title);
  const skillText = normalized((job.skills || []).join(" "));
  const terms = normalized(f.role || "")
    .split(/\s+/)
    .filter(Boolean);
  if (
    terms.some(
      (t) =>
        !title.includes(t) &&
        !skillText.includes(t) &&
        !(t === "engineer" && job.type === "Internship" && terms.length > 1),
    )
  )
    return null;
  if (f.type === "Jobs" && job.type === "Internship") return null;
  if (
    f.type === "Contract / part-time" &&
    !["Part-time", "Contract", "Contract / part-time"].includes(job.type)
  )
    return null;
  if (f.type && !["Jobs", "Contract / part-time"].includes(f.type) && f.type !== job.type) return null;
  if (f.market === "India only" && !job.inIndia) return null;
  if (f.indianEmployer && !job.indianEmployer) return null;
  if (f.location && !matchesLocation(job, f.location)) return null;
  if ((f.remote && !job.remote) || (f.mode && f.mode !== (job.mode || (job.remote ? "Remote" : ""))))
    return null;
  if (
    (f.level && f.level !== job.level) ||
    (f.graduation && !job.graduationYears?.includes(String(f.graduation)) &&
      !(f.includeUnknownBatch && !job.graduationYears?.length))
  )
    return null;
  if (f.skill && f.skill.split(",").some((v) => !skillText.includes(normalized(v.trim())))) return null;
  if (f.duration && !job.duration?.toLowerCase().includes(f.duration.toLowerCase())) return null;
  if (
    f.companyType &&
    !String(job.companyType || "")
      .toLowerCase()
      .includes(f.companyType.toLowerCase())
  )
    return null;
  if (f.since && (!job.postedAt || now - Date.parse(job.postedAt) > f.since * 86400000)) return null;
  if (f.closing && (!job.closesAt || Date.parse(job.closesAt) - now > f.closing * 86400000)) return null;
  if (
    (f.lowRisk && job.verification.risk !== "Low risk") ||
    (f.minScore && job.verification.score < f.minScore) ||
    (f.minMatch && (job.match.percent ?? -1) < f.minMatch)
  )
    return null;
  if ((f.currency && f.currency !== job.salary?.currency) || (f.period && f.period !== job.salary?.period))
    return null;
  if (f.sort === "Salary" && !Number.isFinite(job.salary?.max)) return null;
  const minimum = job.salary?.period === "month" && job.salary && "guaranteedMin" in job.salary
    ? job.salary.guaranteedMin : job.salary?.min;
  if (
    (f.minPay != null && !(Number.isFinite(minimum) && minimum >= f.minPay)) ||
    (f.maxPay != null && !(Number.isFinite(job.salary?.max) && job.salary.max <= f.maxPay))
  )
    return null;
  const interests = profile?.interests || [];
  const preference = profile?.preferences || {};
  let preferencePoints = 0;
  if (preference.location && matchesLocation(job, preference.location)) preferencePoints += 4;
  if (preference.mode && job.mode === preference.mode) preferencePoints += 3;
  if (preference.level && job.level === preference.level) preferencePoints += 3;
  if (
    job.salary &&
    preference.currency === job.salary.currency &&
    preference.period === job.salary.period &&
    (preference.minPay == null || Number.isFinite(minimum) && minimum >= preference.minPay) &&
    (preference.maxPay == null || (Number.isFinite(job.salary.max) && job.salary.max <= preference.maxPay))
  )
    preferencePoints += 3;
  return (
    terms.filter((t) => title.includes(t)).length * 20 +
    (job.match.percent || 0) / 5 +
    interests.filter((v) => v && title.includes(normalized(v))).length * 2 +
    preferencePoints
  );
}

function sortValue(job, sort) {
  switch (sort) {
    case "Recent":
      return Date.parse(job.postedAt) || 0;
    case "Authenticity":
      return job.verification.score ?? -1;
    case "Profile match":
      return job.match.percent ?? -1;
    case "Salary":
      return job.salary?.max ?? -1;
    case "Deadline":
      return job.closesAt ? -Date.parse(job.closesAt) : -Infinity;
    default:
      return job.relevance;
  }
}
module.exports = { parseFilters, interpret, decorate, rank, sortValue };
