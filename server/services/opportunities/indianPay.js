// Keep INR and the original pay period. Annual CTC can include benefits and incentives.
const token = /(?:(₹|\bINR\b|\bRs\.?)\s*)?(\d[\d,]*(?:\.\d+)?)\s*(lpa|lakhs?|lacs?|k)?(?:\s*[-–—]\s*(?:(?:₹|INR|Rs\.?)\s*)?(\d[\d,]*(?:\.\d+)?)\s*(lpa|lakhs?|lacs?|k)?)?/gi;
function value(raw, unit) {
  return Number(raw.replaceAll(",", "")) * (!unit ? 1 : /^k$/i.test(unit) ? 1000 : 100000);
}
function indianPay(line) {
  if (!/(?:₹|\b(?:inr|rs\.?|lpa|lakhs?|lacs?)\b)/i.test(line) ||
      !/salary|stipend|compensation|\bctc\b|\blpa\b|base pay|fixed|\/month|per (?:month|annum|year)/i.test(line))
    return null;
  const parts = line.split(/\s*(?:\+|\bplus\b|;)\s*/i);
  let base, variable;
  for (const part of parts) {
    const hit = [...part.matchAll(token)].find(m => m[1] || m[3] || m[5]);
    if (!hit) continue;
    const low = value(hit[2], hit[3] || hit[5]);
    const high = hit[4] ? value(hit[4], hit[5] || hit[3]) : low;
    if (high < low || !Number.isSafeInteger(high)) continue;
    const period = /\b(?:months?|monthly|mo)\b/i.test(part) ? "month"
      : /\b(?:lpa|annual(?:ly)?|annum|year(?:ly)?|ctc)\b/i.test(part) ? "year"
      : /\bhour(?:ly)?\b/i.test(part) ? "hour" : /\bweek(?:ly)?\b/i.test(part) ? "week" : "";
    const component = { min: /\bup to\b/i.test(part) ? null : low, max: high, period };
    if (/incentive|variable|bonus|commission/i.test(part) && !/fixed|base pay/i.test(part))
      variable = component;
    else if (!base) base = component;
  }
  if (!base && !variable) return null;
  const period = base?.period || "";
  const ctc = /\bctc\b/i.test(line) && !/fixed|base pay/i.test(line);
  const amount = n => "₹" + n.toLocaleString("en-IN");
  const format = component => component.min == null ? "Up to " + amount(component.max)
    : component.min === component.max ? amount(component.min) : amount(component.min) + "–" + amount(component.max);
  const summary = [base && (format(base) + (period ? "/" + period : "") + (ctc ? " CTC" : variable ? " fixed" : "")),
    variable && (format(variable) + (variable.period ? "/" + variable.period : "") + " incentive")].filter(Boolean).join(" + ");
  return {
    summary, label: line.trim().slice(0, 350), currency: "INR", period,
    min: base?.min ?? null, max: base?.max ?? null,
    guaranteedMin: ctc ? null : (base?.min ?? null), basis: ctc ? "CTC" : "base",
    ...(variable ? { incentive: variable } : {}),
  };
}
module.exports = { indianPay };
