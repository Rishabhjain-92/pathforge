import axios from "axios";

const base = () => (axios.defaults.baseURL || "").replace(/\/$/, "") + "/api/forgeai";
const headers = () => ({ Authorization: "Bearer " + localStorage.getItem("token"), "Content-Type": "application/json" });
async function request(path, options) {
  const response = await fetch(base() + path, { ...options, headers: headers() });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message || "Unable to reach ForgeAI. Please try again.");
  }
  return response;
}
export async function api(path, method = "GET", body, signal) {
  const response = await request(path, { method, body: body === undefined ? undefined : JSON.stringify(body), signal });
  return response.status === 204 ? null : response.json();
}
export function newRequestId() {
  // getRandomValues is also available on local HTTP deployments.
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, "0")).join("");
}
export async function streamTurn(chat, body, signal, receive) {
  const res = await request("/conversations/" + chat + "/messages", { method: "POST", body: JSON.stringify(body), signal });
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let done = false;
  const line = raw => {
    if (!raw.trim()) return;
    const event = JSON.parse(raw);
    if (event.type === "error") throw new Error(event.message);
    if (event.type === "done") done = true;
    receive(event);
  };
  try {
    for (;;) {
      const chunk = await reader.read();
      buffer += decoder.decode(chunk.value, { stream: !chunk.done });
      const lines = buffer.split("\n");
      buffer = lines.pop();
      lines.forEach(line);
      if (chunk.done) break;
    }
    line(buffer);
    if (!done) throw new Error("The connection ended before ForgeAI confirmed the reply. Reopen the chat to check its status.");
  } finally {
    reader.releaseLock();
  }
}
