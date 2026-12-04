// The employer's work location is the evidence for geography. Company origin is tracked separately.
const aliases = [
  [/\b(?:bangalore|bengaluru)\b/g, "bengaluru"],
  [/\b(?:gurgaon|gurugram)\b/g, "gurugram"],
  [/\b(?:bombay|mumbai)\b/g, "mumbai"],
  [/\b(?:madras|chennai)\b/g, "chennai"],
  [/\b(?:calcutta|kolkata)\b/g, "kolkata"],
  [/\b(?:cochin|kochi)\b/g, "kochi"],
  [/\b(?:trivandrum|thiruvananthapuram)\b/g, "thiruvananthapuram"],
  [/\b(?:mysore|mysuru)\b/g, "mysuru"],
];
const indianPlaces =
  /\b(?:bengaluru|gurugram|mumbai|chennai|kolkata|kochi|thiruvananthapuram|mysuru|hyderabad|delhi|noida|pune|jaipur|lucknow|ahmedabad|gandhinagar|gandhi nagar|chandigarh|mohali|indore|bhopal|bhubaneswar|coimbatore|nagpur|nashik|thane|vadodara|surat|visakhapatnam|vijayawada|patna|ranchi|dehradun|guwahati|jodhpur|udaipur|rajkot|vishakhapatnam|kanpur|varanasi|madurai|tirupati|tiruppur|vijayapura|vapi|pondicherry|jamshedpur|rourkela|erode|rajahmundry|mangaluru|mangalore|tiruchirappalli|faridabad|ghaziabad|karnataka|telangana|maharashtra|tamil nadu|kerala|west bengal|uttar pradesh|haryana|rajasthan|madhya pradesh|gujarat|andhra pradesh|arunachal pradesh|odisha|uttarakhand|jharkhand|chhattisgarh|himachal pradesh|bihar|sikkim|assam|goa|puducherry|tripura|manipur|meghalaya|mizoram|nagaland|ladakh)\b/;
const excludesIndia =
  /\b(?:except(?:ing)?|excluding|outside(?: of)?|other than|non[- ]|not (?:available |eligible )?(?:in |for )?)\s*(?:locations? in |remote (?:in|from) )?(?:all of )?india\b|\bindia\s+(?:excluded|ineligible)\b/i;
const notWorkLocation =
  /\b(?:india(?:n)? (?:time ?zone|standard time|hours|market|coverage)|(?:supporting|covering|serving) india)\b/g;
// Some Indian place names are also used for places abroad.
const qualifiedElsewhere =
  /\b(?:pakistan|sindh|canada|ontario|united states|usa|louisiana|new york|ny|ohio|california|australia|belgium|france|mexico)\b/;

function normalizeLocation(value = "") {
  let text = value.trim().toLowerCase();
  for (const [pattern, city] of aliases) text = text.replace(pattern, city);
  return text;
}

function includesIndia(location, country) {
  if (country) return /^(?:in|ind|india|bharat)$/i.test(country.trim());
  if (location?.trim() === "IN") return true;
  const text = normalizeLocation(location);
  if (!text || excludesIndia.test(text)) return false;
  return text.split(/\s*(?:[;|/]|\s+or\s+)\s*/).some((part) => {
    const place = part.replace(notWorkLocation, "");
    if (/\b(?:india|bharat)\b/.test(place)) return true;
    return indianPlaces.test(place) && !qualifiedElsewhere.test(place);
  });
}

function matchesLocation(job, query) {
  const place = normalizeLocation(query);
  if (/^(?:india|bharat)$/.test(place)) return job.inIndia;
  return normalizeLocation(job.location).includes(place);
}

module.exports = { includesIndia, matchesLocation };
