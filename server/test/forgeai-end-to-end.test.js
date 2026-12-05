const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const base = process.env.FORGEAI_E2E_BASE;
const token = process.env.FORGEAI_E2E_TOKEN;
test("live mentor streams a contextual reply, saves it and replays duplicate requests", { skip: !base || !token }, async t => {
  const url = new URL(base);
  assert.ok(url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)));
  const request = (path, method = "GET", body) => fetch(new URL("/api/forgeai" + path, url), {
    method, redirect: "error", signal: AbortSignal.timeout(100000),
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const created = await request("/conversations", "POST", {});
  assert.equal(created.status, 201);
  const path = "/conversations/" + (await created.json())._id;
  t.after(async () => { assert.equal((await request(path, "DELETE")).status, 204); });
  const question = { message: "What is my current target role and my next roadmap task? Mention missing records explicitly.", requestId: randomUUID() };
  const response = await request(path + "/messages", "POST", question);
  assert.equal(response.status, 200);
  const events = (await response.text()).trim().split("\n").map(line => JSON.parse(line));
  assert.ok(events.some(e => e.type === "text"));
  assert.equal(events.at(-1).type, "done");
  const { turn } = events.at(-1);
  assert.ok(turn.answer.trim() && turn.sources.includes("profile") && turn.sources.includes("roadmap"));
  const duplicate = await request(path + "/messages", "POST", question);
  assert.equal(JSON.parse(await duplicate.text()).turn._id, turn._id);
  const stored = await (await request(path)).json();
  assert.equal(stored.turns.length, 1);
  assert.equal(stored.turns[0].answer, turn.answer);
});
