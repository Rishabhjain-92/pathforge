const { indianPay } = require("./indianPay");
const { placementCriteria } = require("./eligibility");
const { skillsIn, inspectText } = require("./assessment");

function compensation(text) {
  const money =
    /(?:₹|INR|Rs\.?|USD|US\$|\$|GBP|£|EUR|€)\s*(\d[\d,]*(?:\.\d+)?)(k)?(?:\s*[-–—]\s*(?:₹|INR|Rs\.?|USD|US\$|\$|GBP|£|EUR|€)?\s*(\d[\d,]*(?:\.\d+)?)(k)?)?\s*(?:\/|per\s+|a\s+|an\s+)?(month(?:ly)?|year(?:ly)?|annum|annually|hour(?:ly)?|week(?:ly)?)?/i;
  for (const line of text.split(/\n/)) {
    const inr = indianPay(line);
    if (inr) return inr;
    if (
      !/\bsalary|stipend|compensation|base pay|pay range|\/(?:mo|month|year|hour)|per (?:month|annum|year|hour)/i.test(
        line,
      )
    )
      continue;
    const hit = line.match(money);
    if (!hit) continue;
    const value = (n, k) => Number(n.replaceAll(",", "")) * (k ? 1000 : 1);
    const currency = /^(?:₹|inr|rs)/i.test(hit[0])
      ? "INR"
      : /^(?:GBP|£)/i.test(hit[0])
        ? "GBP"
        : /^(?:EUR|€)/i.test(hit[0])
          ? "EUR"
          : /^(?:USD|US\$)/i.test(hit[0]) || /\bUSD\b/i.test(line)
            ? "USD"
            : "$";
    const period = (
      hit[5] ||
      line.match(/\b(annual(?:ly)?|yearly|monthly|weekly|hourly)\b/i)?.[0] ||
      ""
    ).toLowerCase();
    return {
      label: hit[0].trim(),
      currency,
      min: value(hit[1], hit[2]),
      max: hit[3] ? value(hit[3], hit[4]) : value(hit[1], hit[2]),
      period: /month/.test(period)
        ? "month"
        : /year|annu/.test(period)
          ? "year"
          : /hour/.test(period)
            ? "hour"
            : /week/.test(period)
              ? "week"
              : "",
    };
  }
  return null;
}

function extractFacts(job, text, employment) {
  const title = job.title;
  const lines = text.split("\n");
  const excerpt = (pattern) => lines.find((line) => pattern.test(line))?.slice(0, 360) || null;
  const experience = excerpt(
    /\b\d{1,2}\+?(?:\s*[-–]\s*\d{1,2})?\s+years?(?:\s+of)?\s+(?:relevant |professional |industry |prior )?experience\b/i,
  );
  const qualifications = excerpt(
    /\b(bachelor|master|degree in|pursuing a degree|equivalent experience|ph\.?d)\b/i,
  );
  const duration =
    job.type === "Internship"
      ? text.match(
          /\b(?:internship.{0,35}?(?:lasting|for|of)\s+)?(\d{1,2})[- ](?:month|week)s?(?=[ -](?:internship|program|placement))\b|\binternship\s+(?:lasting|for|of)\s+\d{1,2}\s+(?:months?|weeks?)|\b(?:internship duration|duration of (?:the )?internship|duration)\s*[:–-]?\s*(\d{1,2})\s*(?:months?|weeks?)/i,
        )?.[0]
      : null;
  const criteria = placementCriteria(text);
  const mode = /hybrid/i.test(job.location + " " + employment)
    ? "Hybrid"
    : job.remote
      ? "Remote"
      : /\bon[- ]site|in[- ]office/i.test(job.location + " " + employment)
        ? "On-site"
        : null;
  const level = /\b(senior|staff|principal|lead|manager|director)\b/i.test(title)
    ? "Experienced"
    : job.type === "Internship" || /\b(entry[- ]level|new grad|junior|graduate|fresher)\b/i.test(title)
      ? "Fresher"
      : experience && Number(experience.match(/\d+/)?.[0]) >= 3
        ? "Experienced"
        : null;
  return {
    skills: skillsIn(title + "\n" + text),
    salary: compensation(text),
    experience,
    qualifications,
    duration: duration || null,
    criteria,
    graduationYears: criteria.years,
    mode,
    level,
    screened: Boolean(text.trim()),
    signals: inspectText(text),
  };
}

module.exports = { compensation, extractFacts };
