const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const mongoose = require("mongoose");
const express = require("express");
const jwt = require("jsonwebtoken");
const Board = require("../models/OpportunityBoard");
const User = require("../models/User");
const { boards } = require("../services/opportunities/boards");
const { refreshBoard } = require("../services/opportunities/catalog");
const { takeMatchSlot } = require("../services/opportunities/match");
const routes = require("../routes/opportunityRoutes");

test(
  "Mongo-backed refresh, lifecycle, authenticated search, matching limits and message check",
  {
    skip: !process.env.MONGODB_TEST_URI,
  },
  async (t) => {
    const dbName = "pathforge_opportunity_test_" + randomUUID().replaceAll("-", "");
    await mongoose.connect(process.env.MONGODB_TEST_URI, { dbName, serverSelectionTimeoutMS: 5000 });
    t.after(async () => {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    });
    process.env.JWT_SECRET = randomUUID();
    const board = boards.find((b) => b.id === "gitlab");
    const feed = (id) => ({
      jobs: [
        {
          id,
          internal_job_id: id,
          title: "Backend Engineer Intern",
          location: { name: "Remote India" },
          absolute_url: "https://job-boards.greenhouse.io/gitlab/jobs/" + id,
        },
      ],
    });
    const results = await Promise.all(Array.from({ length: 4 }, () => refreshBoard(board, () => feed(123))));
    assert.equal(results.filter((r) => r === "updated").length, 1);
    await Board.updateOne({ _id: board.id }, { $set: { retryAt: new Date(0) } });
    assert.equal(await refreshBoard(board, () => ({ meta: { total: 2 }, ...feed(123) })), "failed");
    assert.equal((await Board.findById(board.id)).jobs[0].id, "123");
    await Board.updateOne({ _id: board.id }, { $set: { retryAt: new Date(0) } });
    assert.equal(await refreshBoard(board, () => feed(124)), "updated");
    const user = await User.create({
      name: "Fixture",
      email: "fixture@example.test",
      password: "unused-test",
      targetRole: "backend developer",
    });
    const app = express();
    app.use(express.json());
    app.use("/api/opportunities", routes);
    const server = await new Promise((resolve) => {
      const http = app.listen(0, "127.0.0.1", () => resolve(http));
    });
    t.after(() => new Promise((resolve) => server.close(resolve)));
    const base = "http://127.0.0.1:" + server.address().port + "/api/opportunities";
    const headers = {
      Authorization: "Bearer " + jwt.sign({ id: user.id }, process.env.JWT_SECRET),
      "Content-Type": "application/json",
    };
    const post = (path, body) => fetch(base + path, { method: "POST", headers, body: JSON.stringify(body) });
    assert.equal((await fetch(base)).status, 401);
    const page = await (await fetch(base, { headers })).json();
    assert.equal(page.total, 1);
    assert.equal(page.role, user.targetRole);
    assert.equal(page.jobs[0].id, "124");
    assert.equal((await fetch(base + "?page=abc", { headers })).status, 400);
    assert.equal((await post("/gitlab/123/check", { message: "hello" })).status, 410);
    assert.equal((await post("/gitlab/124/check", { message: [] })).status, 400);
    assert.equal((await post("/gitlab/124/match", {})).status, 422);
    const check = await (await post("/gitlab/124/check", { message: "Pay ₹999 to register" })).json();
    assert.equal(check.findings[0].severity, "warning");
    const forwarded = await (await post("/check", { message: page.jobs[0].url + " Pay ₹500 first" })).json();
    assert.equal(forwarded.sources[0].company, board.name);
    assert.deepEqual(
      forwarded.findings.map((f) => f.severity),
      ["warning"],
    );
    const unknown = await (await post("/check", { message: "Apply at example.test/form" })).json();
    assert.deepEqual(unknown.sources, []);
    assert.equal(unknown.findings[0].severity, "review");
    const workspacePath = base + "/workspace/gitlab/124";
    const save = await fetch(workspacePath, { method: "PUT", headers });
    assert.equal(save.status, 200);
    const saved = await save.json();
    assert.equal(saved.status, "Saved");
    const update = { status: "Applied", notes: "Submitted on employer website", version: saved.updatedAt };
    const edit = () => fetch(workspacePath, { method: "PATCH", headers, body: JSON.stringify(update) });
    assert.equal((await edit()).status, 200);
    assert.equal((await edit()).status, 409);
    const other = await User.create({
      name: "Another applicant",
      email: "other@example.test",
      password: "unused-test",
    });
    const otherHeaders = {
      ...headers,
      Authorization: "Bearer " + jwt.sign({ id: other.id }, process.env.JWT_SECRET),
    };
    const ownEntries = async (h) => (await (await fetch(base + "/workspace", { headers: h })).json()).entries;
    assert.equal((await ownEntries(otherHeaders)).length, 0);
    assert.equal((await fetch(workspacePath, { method: "DELETE", headers: otherHeaders })).status, 204);
    assert.equal((await ownEntries(headers))[0].status, "Applied");
    assert.equal(
      (
        await fetch(base + "/workspace/alert", {
          method: "PUT",
          headers,
          body: JSON.stringify({ enabled: true, frequency: "daily", filters: { role: "developer" } }),
        })
      ).status,
      200,
    );
    assert.equal((await fetch(base + "/workspace", { method: "DELETE", headers })).status, 204);
    assert.equal((await ownEntries(headers)).length, 0);
    const verified = await post("/tools/verify", {
      message: "Please send your OTP before the interview.",
      save: true,
    });
    assert.equal(verified.status, 200);
    const ownReport = await (await fetch(base + "/workspace", { headers })).json();
    assert.equal(ownReport.savedChecks[0].risk, "High risk");
    assert.equal(JSON.stringify(ownReport.savedChecks).includes("Please send your OTP"), false);
    const otherReport = await (await fetch(base + "/workspace", { headers: otherHeaders })).json();
    assert.equal(otherReport.savedChecks.length, 0);
    const slots = await Promise.all(Array.from({ length: 16 }, () => takeMatchSlot(user.id)));
    assert.equal(slots.filter(Boolean).length, 12);
  },
);
