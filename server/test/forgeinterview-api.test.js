const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const mongoose = require("mongoose");
const express = require("express");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Interview = require("../models/MockInterview");
const { Task, Usage } = require("../models/ForgeAI");
const routes = require("../routes/interviewRoutes");

test(
  "owner-scoped coding session persists through recovery, repeat requests, expiry and deletion",
  {
    skip: !process.env.INTERVIEW_TEST_MONGO_URI,
  },
  async (t) => {
    const dbName = "pathforge_interview_test_" + randomUUID().replaceAll("-", "");
    await mongoose.connect(process.env.INTERVIEW_TEST_MONGO_URI, { dbName, serverSelectionTimeoutMS: 5000 });
    t.after(async () => {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    });
    await Promise.all([Interview.init(), Usage.init(), Task.init()]);
    const [owner, other] = await User.create(
      ["one", "two"].map((name) => ({ name, email: name + "@example.test", password: "unused-secret" })),
    );
    process.env.JWT_SECRET = randomUUID();
    const app = express();
    app.use(express.json());
    app.use("/interview", routes);
    const listener = await new Promise((resolve) => {
      const server = app.listen(0, "127.0.0.1", () => resolve(server));
    });
    t.after(() => new Promise((resolve) => listener.close(resolve)));
    function request(user, path, method = "GET", body) {
      return fetch("http://127.0.0.1:" + listener.address().port + "/interview" + path, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(user ? { Authorization: "Bearer " + jwt.sign({ id: user.id }, process.env.JWT_SECRET) } : {}),
        },
        body: body && JSON.stringify(body),
      });
    }
    const config = {
      role: "Developer",
      type: "Coding",
      mode: "real",
      count: 1,
      minutes: 5,
      requestId: randomUUID(),
    };
    assert.equal((await request(null, "/history")).status, 401);
    const start = await (await request(owner, "/start", "POST", config)).json();
    const id = start.interviewId;
    assert.ok(id);
    assert.equal((await (await request(owner, "/start", "POST", config)).json()).interviewId, id);
    assert.equal((await request(other, "/" + id)).status, 404);
    assert.equal((await request(other, "/" + id, "DELETE")).status, 404);
    assert.equal((await request(owner, "/feedback/" + id)).status, 409);
    const state = start.interview;
    assert.equal(state.questions[0].hint, undefined);
    const pause = { action: "pause", requestId: randomUUID(), version: state.version };
    const paused = await (await request(owner, "/" + id + "/action", "POST", pause)).json();
    assert.equal(paused.interview.status, "paused");
    assert.equal(
      (await (await request(owner, "/" + id + "/action", "POST", pause)).json()).interview.version,
      paused.interview.version,
    );
    assert.equal(
      (await request(owner, "/" + id + "/action", "POST", { ...pause, requestId: randomUUID() })).status,
      409,
    );
    const resume = await (
      await request(owner, "/" + id + "/action", "POST", {
        action: "resume",
        requestId: randomUUID(),
        version: paused.interview.version,
      })
    ).json();
    assert.equal(resume.interview.questions[0]._id, state.questions[0]._id);
    await Interview.updateOne(
      { _id: id, user: owner.id },
      { $set: { deadline: new Date(Date.now() - 1000) } },
    );
    const expired = await (await request(owner, "/" + id)).json();
    assert.equal(expired.interview.status, "completed");
    assert.equal(expired.interview.overallScore, null);
    assert.equal((await request(owner, "/" + id, "DELETE")).status, 200);
    assert.equal((await request(owner, "/" + id)).status, 404);
  },
);
