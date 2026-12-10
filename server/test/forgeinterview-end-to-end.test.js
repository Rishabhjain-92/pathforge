const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const base = process.env.INTERVIEW_E2E_BASE,
  token = process.env.INTERVIEW_E2E_TOKEN;
test(
  "live practice turn, refresh, answer retry, report and transcript deletion",
  { skip: !base || !token },
  async (t) => {
    async function call(path, method = "GET", body) {
      const response = await fetch(base.replace(/\/$/, "") + "/api/interview" + path, {
        method,
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(70000),
      });
      assert.equal(response.status, 200);
      return response.json();
    }
    const { interviewId, interview } = await call("/start", "POST", {
      role: "Backend developer",
      type: "Technical",
      mode: "practice",
      minutes: 0,
      count: 1,
      topics: ["SQL indexes"],
      requestId: randomUUID(),
    });
    t.after(() => call("/" + interviewId, "DELETE"));
    const act = (s, action, answer) =>
      call("/" + interviewId + "/action", "POST", {
        action,
        answer,
        requestId: randomUUID(),
        version: s.version,
        questionId: s.questions[s.currentQuestionIndex]._id,
      });
    const first = await act(interview, "answer", "An index helps with lookups.");
    assert.ok(first.interview.questions[0].review.explanation);
    const recovered = await call("/" + interviewId);
    assert.equal(recovered.interview.questions[0].answer, "An index helps with lookups.");
    const retry = await act(
      recovered.interview,
      "answer",
      "An index can reduce scanned rows for selective lookups, with additional storage and write cost.",
    );
    assert.equal(retry.interview.questions[0].attempts, 2);
    await act(retry.interview, "end");
    const { interview: finished } = await call("/feedback/" + interviewId);
    assert.equal(finished.report.answered, 1);
    assert.ok(finished.report.plan);
  },
);
