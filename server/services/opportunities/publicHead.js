const https = require("node:https");
const dns = require("node:dns");

// Only the independently catalogued employer hosts reach this transport.
// Resolve once inside the connection's lookup callback so the checked address is the address used.
function publicIPv4(ip) {
  const [a, b, c] = ip.split(".").map(Number);
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b < 128) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b < 32) ||
    (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  );
}
function publicHead(url, trusted) {
  const target = new URL(url);
  if (
    target.protocol !== "https:" ||
    target.port ||
    target.username ||
    target.password ||
    !trusted.has(target.hostname)
  )
    throw new Error("Unapproved destination");
  return new Promise((resolve, reject) => {
    const request = https.request(
      target,
      {
        method: "HEAD",
        agent: false,
        family: 4,
        signal: AbortSignal.timeout(3500),
        lookup(host, options, done) {
          dns.lookup(host, { all: true, family: 4 }, (error, addresses) => {
            if (error || !addresses?.length || !addresses.every((a) => publicIPv4(a.address)))
              return done(error || new Error("Restricted destination"));
            if (options.all) done(null, addresses);
            else done(null, addresses[0].address, 4);
          });
        },
      },
      (response) => {
        response.resume();
        resolve({ status: response.statusCode, location: response.headers.location });
      },
    );
    request.once("error", reject);
    request.end();
  });
}
module.exports = { publicHead };
