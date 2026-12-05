// Never fetch links supplied in a recruiter's message.
const advisory =
  /\b(?:do not|don't|never|will not|won't|no need to|not required to|avoid|beware of)\s+(?:\w+\s+){0,3}(?:pay|charge|ask|request|send|share|transfer|collect|require|deposit)\b|\b(?:no|zero)\s+(?:\w+\s+){0,2}fees?\b|\b(?:fee|payment|deposit)\s+(?:is\s+)?(?:not required|waived)\b/i;
const employerPays =
  /\b(?:we|company|employer)\s+(?:will\s+)?(?:pay|send|transfer)\b|\b(?:pay|send|transfer)\s+you\b|\b(?:salary|stipend|hourly pay|base pay)\s*(?:of|is|:)?\s*(?:₹|\$|rs\.?|inr|usd)/i;
const feeRequest =
  /\b(?:pay|send|transfer|deposit|remit)\b.{0,65}(?:₹|\b(?:rs\.?|inr|usd)\s*\d|\$\s*\d|\b(?:fee|deposit|payment)\b)|\b(?:refundable|registration|processing|interview|joining|training|application|security)\s+(?:fees?|deposits?)\b.{0,40}(?:₹|\d|\brequired\b|\bmandatory\b)|\b(?:fees?|deposits?)\s+(?:of\s+)?(?:₹|\$|rs\.?\s*\d|inr\s*\d)/i;
const credentialRequest =
  /\b(?:share|send|provide|give|forward|enter)\b.{0,35}\b(?:otp|one[- ]time (?:password|code)|bank password|card pin)\b/i;

// Match an amount or a sensitive credential together with an instruction to send it.
const localMoney = /₹\s*[\d०-९]|(?:\d[\d,]*|[०-९]+)\s*(?:rupees|rupay[ae]?|rs\b|रुपये|रुपए)|(?:fees?|shulk|शुल्क|फीस|डिपॉजिट|deposit|payment)/i;
const localPay = /\b(?:jama|jamaa|transfer|pay|payment|deposit)\s+(?:kar(?:o|na|en|ein|e|iye)|kijiye)|\b(?:bhej(?:o|na|iye)|dena hoga|deni hogi)\b|(?:जमा|ट्रांसफर|भुगतान)\s*(?:करें|करना|करो|कीजिए)|भेजें|भेजो|देनी होगी|देना होगा/i;
const localSecret = /\botp\b|upi\s*pin|ओटीपी|यूपीआई\s*पिन/i;
const localShare = /\b(?:batao|bataye|batayen|bhejo|bhejna|bhejiye|share\s+kar\w*|send\s+kar\w*)\b|बताएं|बताएँ|भेजें|भेजो|शेयर\s*कर/i;
const localNegative = /\b(?:nahi+n?|nahin|nhi|mat)\b|नहीं|नही|मत\s+(?:कर|भेज|बता|दे)/i;

// Include bare application links common in campus messages, excluding email addresses.
const linkPattern =
  /https?:\/\/[^\s<>()[\]"']+|(?<![\w@.-])(?:[a-z\d-]+\.)+[a-z]{2,63}\b(?:\/[^\s<>()[\]"']*)?/gi;

function canonicalLink(value) {
  const url = new URL(value);
  for (const key of [...url.searchParams.keys()]) {
    if (/^utm_/i.test(key) || key === "gh_src") url.searchParams.delete(key);
  }
  url.hash = "";
  url.searchParams.sort();
  return url.href.replace(/\/$/, "");
}

function messageLinks(message) {
  return [
    ...new Set(
      (message.match(linkPattern) || [])
        .map((link) => link.replace(/[.,;:]+$/, ""))
        .filter((link) => !/^(?:[a-z0-9_.-]+\.(?:js|ts|tsx|jsx|py|cs)|asp\.net)$/i.test(link)),
    ),
  ];
}

function parseMessageLink(evidence) {
  try {
    return canonicalLink(/^https?:\/\//i.test(evidence) ? evidence : "https://" + evidence);
  } catch {
    return null;
  }
}

function checkMessage(message, jobUrl, sources = []) {
  const findings = [];
  const known = new Set((jobUrl ? [jobUrl] : sources.map((source) => source.url)).map(canonicalLink));
  // Keep a disclaimer in one clause from suppressing a different request.
  const clauses = message
    .replace(linkPattern, " ")
    .split(
      /(?:[!?;।\n]|,(?=\s*(?:₹|otp|upi|ओटीपी|फीस|fees?))|\baur\b|और|लेकिन|मगर|(?<!\bRs)\.(?=\s|$)|,(?=\s*(?:please\s+)?(?:pay|transfer|share|send)\b)|\b(?:but|however|instead|lekin|magar|लेकिन|मगर)\b|\band\s+(?=(?:please\s+)?(?:pay|transfer|share|send)\b))/i,
    );
  for (const clause of clauses) {
    const evidence = clause.trim();
    if (!evidence || advisory.test(evidence) || localNegative.test(evidence)) continue;
    if ((feeRequest.test(evidence) || (localMoney.test(evidence) && localPay.test(evidence))) && !employerPays.test(evidence))
      findings.push({ label: "Upfront payment request", evidence, severity: "warning" });
    if (credentialRequest.test(evidence) || (localSecret.test(evidence) && localShare.test(evidence)))
      findings.push({ label: "Sensitive credential request", evidence, severity: "warning" });
  }
  for (const evidence of messageLinks(message)) {
    if (known.has(parseMessageLink(evidence))) continue;
    findings.push({
      label: jobUrl
        ? "Link differs from the employer’s application link"
        : "Link unconfirmed by the available boards",
      evidence,
      severity: "review",
    });
  }
  return { findings: findings.slice(0, 20), truncated: findings.length > 20 };
}

module.exports = { checkMessage, messageLinks, canonicalLink, parseMessageLink };
