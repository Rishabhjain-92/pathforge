const test = require("node:test");
const assert = require("node:assert/strict");

const base = process.env.OPPORTUNITY_E2E_BASE;
const token = process.env.OPPORTUNITY_E2E_TOKEN;

test(
  "signed-in discovery and forwarded-post verification through a running API",
  {
    skip: !base || !token,
  },
  async () => {
    const origin = new URL(base);
    assert.ok(
      origin.protocol === "https:" ||
        (origin.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)),
    );
    const request = (path, options = {}) =>
      fetch(new URL("/api/opportunities" + path, origin), {
        ...options,
        redirect: "error",
        signal: AbortSignal.timeout(30000),
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      });
    const discovery = await request("/?role=&official=true");
    assert.equal(discovery.status, 200);
    const { jobs, sources } = await discovery.json();
    assert.ok(sources.some((s) => s.checkedAt));
    assert.ok(jobs.length, "This release check needs at least one active opening on a configured board.");
    for (const job of jobs) {
      assert.equal(new URL(job.url).protocol, "https:");
      assert.ok(job.checkedAt && job.company && "percent" in job.match);
      if (job.verification.risk === "High risk") assert.equal(job.verification.allowApply, false);
    }
    const response = await request("/tools/verify", {
      method: "POST",
      body: JSON.stringify({ message: "Please send your OTP to register for this interview.", ai: false }),
    });
    assert.equal(response.status, 200);
    const report = await response.json();
    assert.equal(report.risk, "High risk");
    assert.equal(report.allowApply, false);
    assert.ok(report.findings.some((f) => f.evidence.includes("OTP")));
  },
);
