const { decodeHTML } = require("entities");

const { extractFacts } = require("./facts");
const { includesIndia } = require("./location");
const schemaVersion = 4;

const boards = [
  {
    id: "razorpaysoftwareprivatelimited",
    name: "Razorpay",
    careers: "https://razorpay.com/careers/",
    indianEmployer: true,
  },
  { id: "inmobi", name: "InMobi", careers: "https://www.inmobi.com/company/careers", indianEmployer: true },
  { id: "zinnov", name: "Zinnov", careers: "https://zinnov.com/careers/", indianEmployer: true },
  { id: "groww", name: "Groww", careers: "https://groww.in/careers", indianEmployer: true },
  { id: "cloudsek", name: "CloudSEK", careers: "https://www.cloudsek.com/company/openings" },
  { id: "glance", name: "Glance", careers: "https://glance.com/careers", indianEmployer: true },
  { id: "karya", name: "Karya", careers: "https://www.karya.in/join-us/careers/", indianEmployer: true },
  { id: "commerceiq", name: "CommerceIQ", careers: "https://www.commerceiq.ai/careers" },
  { id: "cloudflare", name: "Cloudflare", careers: "https://www.cloudflare.com/careers/jobs/" },
  { id: "grafanalabs", name: "Grafana Labs", careers: "https://grafana.com/about/careers/open-positions/" },
  {
    id: "gitlab",
    name: "GitLab",
    emailDomain: "gitlab.com",
    careers: "https://about.gitlab.com/jobs/all-jobs/",
  },
  { id: "mongodb", name: "MongoDB", careers: "https://www.mongodb.com/company/careers" },
  { id: "rubrik", name: "Rubrik", careers: "https://www.rubrik.com/company/careers" },
];

function plainText(value) {
  return decodeHTML(decodeHTML(String(value ?? "")))
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<\/?(?:p|li|br|div|h[1-6]|tr)\b[^>]*>/gi, "\n")
    .replace(/<\/?[a-z][^>]*>/gi, " ")
    .replace(/[\t \u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

function applicationUrl(board, job) {
  const url = new URL(job.absolute_url);
  const employerHost = new URL(board.careers).hostname;
  const boardHost = ["boards.greenhouse.io", "job-boards.greenhouse.io", "job-boards.eu.greenhouse.io"].includes(url.hostname);
  const boardPath = "/" + board.id + "/jobs/" + job.id;
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    !(url.hostname === employerHost || (boardHost && url.pathname.replace(/\/$/, "").toLowerCase() === boardPath.toLowerCase()))
  ) {
    throw new Error("Unexpected employer application URL");
  }
  return url.href;
}

function normalizeJob(board, job) {
  if (!Number.isSafeInteger(job.id) || job.id <= 0 || typeof job.title !== "string" || !job.title.trim()) {
    throw new Error("Invalid job listing");
  }
  const title = plainText(job.title);
  const location = plainText(job.location?.name);
  const employment = (job.metadata || [])
    .filter((m) => /employment|job type|position type/i.test(m.name))
    .map((m) => m.value)
    .join(" ");
  const workplace = (job.metadata || [])
    .filter((m) => /workplace|work mode|work arrangement|remote policy/i.test(m.name))
    .map((m) => m.value)
    .join(" ");
  const workLocation = [location, title, workplace].join(" ");
  const kind = title + " " + employment;
  let type = "Job";
  if (/\b(intern(ship)?s?|co[- ]?op)\b/i.test(kind)) type = "Internship";
  else if (/\bfull[- ]?time\b/i.test(kind)) type = "Full-time";
  else if (/\b(part[- ]time|contract(or)?|temporary)\b/i.test(kind))
    type = /part[- ]time/i.test(kind) ? "Part-time" : "Contract";
  const published = Date.parse(job.first_published);
  const deadline = job.application_deadline ? Date.parse(job.application_deadline) : NaN;
  const updated = Date.parse(job.updated_at);
  const listing = {
    schemaVersion,
    inIndia: includesIndia(
      location,
      plainText(
        job.location?.country_code ||
          job.location?.country_name ||
          (typeof job.location?.country === "string" ? job.location.country : ""),
      ),
    ),
    id: String(job.id),
    title,
    location,
    type,
    url: applicationUrl(board, job),
    remote:
      /\bremote\b/i.test(workLocation) && !/\b(non[- ]remote|no remote|not remote)\b/i.test(workLocation),
    postedAt: Number.isFinite(published) ? new Date(published).toISOString() : null,
    updatedAt: Number.isFinite(updated) ? new Date(updated).toISOString() : null,
    closesAt: Number.isFinite(deadline) ? new Date(deadline).toISOString() : null,
  };
  const logoValue =
    job.company?.logo_url || (job.metadata || []).find((m) => /^company logo( url)?$/i.test(m.name))?.value;
  try {
    const logo = new URL(logoValue);
    if (
      logo.protocol === "https:" &&
      !logo.port &&
      !logo.username &&
      !logo.password &&
      logo.hostname === new URL(board.careers).hostname
    )
      listing.logo = logo.href;
  } catch {
    /* Use the job category icon when the board supplies no approved logo. */
  }
  return {
    ...listing,
    ...extractFacts(listing, plainText(job.content), workplace),
    companyType: plainText((job.metadata || []).find((m) => /^company type$/i.test(m.name))?.value) || null,
  };
}

async function fetchBoard(board, jobId) {
  const path = "https://boards-api.greenhouse.io/v1/boards/" + board.id + "/jobs";
  const res = await fetch(jobId ? path + "/" + jobId + "?pay_transparency=true" : path + "?content=true", {
    signal: AbortSignal.timeout(jobId ? 12000 : 25000),
    redirect: "error",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    const error = new Error("Employer feed returned HTTP " + res.status);
    error.status = res.status;
    throw error;
  }
  return res.json();
}

// Share short-lived public posting reads across details, application checks and resume tools.
const postingCache = new Map();
const pendingPostings = new Map();
async function readBoard(board, jobId) {
  if (!jobId) return fetchBoard(board);
  const key = board.id + "/" + jobId;
  const cached = postingCache.get(key);
  if (cached && cached.until > Date.now()) return cached.post;
  if (pendingPostings.has(key)) return pendingPostings.get(key);
  if (pendingPostings.size >= 8) throw new Error("Employer details are busy");
  const pending = fetchBoard(board, jobId)
    .then((post) => {
      postingCache.delete(key);
      if (postingCache.size >= 32) postingCache.delete(postingCache.keys().next().value);
      postingCache.set(key, { post, until: Date.now() + 30000 });
      return post;
    })
    .finally(() => pendingPostings.delete(key));
  pendingPostings.set(key, pending);
  return pending;
}
module.exports = { boards, plainText, normalizeJob, readBoard, schemaVersion };
