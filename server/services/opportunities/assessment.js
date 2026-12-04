const { checkMessage } = require("./message");
const weights = require("../../config/opportunityScoring.json");

const skillNames =
  "JavaScript|TypeScript|React Native|React|Next.js|Vue|Angular|HTML|CSS|Tailwind|Node.js|Express|Java|Python|Go|Rust|C++|C#|.NET|Ruby|PHP|Kotlin|Swift|SQL|PostgreSQL|MySQL|MongoDB|Redis|GraphQL|REST APIs|Docker|Kubernetes|Linux|Git|AWS|Azure|GCP|Terraform|CI/CD|Machine Learning|PyTorch|TensorFlow|Pandas|NumPy|Excel|Power BI|Tableau|Figma|Data Analysis|Communication|Collaboration|Project Management".split(
    "|",
  );
const aliases = {
  "Node.js": "node\\.?js",
  "Next.js": "next\\.?js",
  "REST APIs": "rest(?:ful)? apis?",
  PostgreSQL: "postgres(?:ql)?",
  Go: "golang|Go(?= programming| language)",
  "Machine Learning": "machine learning",
  React: "react(?:\\.js|js)?",
  AWS: "aws|amazon web services",
};
const patterns = skillNames.map((name) => [
  name,
  new RegExp(
    "(?<![\\w])(?:" + (aliases[name] || name.replace(/[.*+?^$()|[\]\\]/g, "\\$&")) + ")(?![\\w])",
    "i",
  ),
]);
function skillsIn(text) {
  return patterns.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
}

function inspectText(text) {
  if (!text) return [];
  const findings = checkMessage(text, null).findings.filter((f) => f.severity === "warning");
  const additional = [
    [
      "Advance payment or compulsory purchase",
      /\b(?:registration|training|interview|equipment|joining|processing)\s+(?:fee|deposit|purchase)\s+(?:is\s+)?(?:mandatory|required)|(?:must|need to)\s+(?:buy|purchase)\s+(?:your|the|our)\s+(?:equipment|training kit)/i,
      "warning",
    ],
    [
      "Guaranteed selection claim",
      /\b(?:guaranteed (?:selection|placement|job offer)|selection (?:is )?guaranteed|100%\s+(?:guaranteed )?(?:selection|placement))\b/i,
      "review",
    ],
    [
      "High earnings promised without experience",
      /\b(?:guaranteed earnings|earn (?:₹|\$|rs\.?\s*)[\d,]+ (?:a day|daily)).{0,60}(?:no experience|without work)/i,
      "review",
    ],
  ];
  for (const [label, pattern, severity] of additional) {
    const hit = text.match(pattern);
    if (
      hit &&
      !/\b(?:no|never|not|beware of)\s+(?:\w+\s+){0,3}$/i.test(
        text.slice(Math.max(0, hit.index - 45), hit.index),
      )
    ) {
      findings.push({ label, evidence: hit[0], severity });
    }
  }
  return findings.slice(0, 8).map((f) => ({ ...f, evidence: f.evidence.slice(0, 350) }));
}

function assess({ official, checkedAt, screened, findings = [], forwarded = false }, now = Date.now()) {
  const recent = checkedAt && now - new Date(checkedAt).getTime() < 7 * 3600000;
  const positives = [];
  const missing = [];
  let score = null;
  if (official) {
    positives.push(
      "Vacancy listed on the employer’s recruitment board",
      "Application link belongs to the configured employer or its board",
    );
    score = weights.officialBoard + weights.approvedApplication + (recent ? weights.recent : 0);
    if (!recent) missing.push("A newer board check is pending.");
    if (screened && !findings.some((f) => f.severity === "warning"))
      positives.push("No configured payment or credential request detected in the reviewed text");
    if (screened) score += weights.screened;
  } else {
    missing.push("No exact vacancy link confirmed on the available employer boards.");
  }
  if (!screened) missing.push("Posting text has not been screened.");
  if (forwarded) missing.push("The sender’s identity is unconfirmed.");
  const serious = findings.some((f) => f.severity === "warning");
  if (serious) score = Math.min(score ?? weights.criticalCap, weights.criticalCap);
  else if (score !== null) score = Math.max(0, score - weights.review * findings.length);
  if ((!screened || !recent || forwarded) && score !== null && !serious) score = Math.min(score, 84);
  if (score !== null) score = Math.min(100, Math.max(0, score));
  const risk =
    score === null
      ? "Unable to assess"
      : score >= 85
        ? "Low risk"
        : score >= 50
          ? "Needs verification"
          : "High risk";
  return {
    score,
    risk,
    confidence:
      serious || (official && recent && screened && !forwarded) ? "High" : official ? "Moderate" : "Limited",
    positives,
    findings,
    missing,
    allowApply: Boolean(official && !serious && score >= 50),
    checkedAt,
    advice: serious
      ? "Pause before applying. Confirm directly with the employer before sending money or personal details."
      : "Confirm the opening and recruiter through the employer’s careers page.",
  };
}

function profileSkills(profile = {}) {
  return new Set(
    (profile.skills || []).flatMap((s) => [s.toLowerCase(), ...skillsIn(s).map((v) => v.toLowerCase())]),
  );
}

function profileMatch(job, profile = {}) {
  const required = job.skills || [];
  const known = profile.skillSet || profileSkills(profile);
  const matched = required.filter((s) => known.has(s.toLowerCase()));
  return {
    percent: required.length && known.size ? Math.round((100 * matched.length) / required.length) : null,
    matched,
    missing: required.filter((s) => !matched.includes(s)),
  };
}

module.exports = { weights, skillsIn, inspectText, assess, profileMatch, profileSkills };
