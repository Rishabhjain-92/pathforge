import axios from "axios";

export async function interviewApi(method, path, body, signal) {
  const { data } = await axios.request({
    method,
    url: "/api/interview" + path,
    data: body,
    signal,
    timeout: 70000,
    headers: { Authorization: "Bearer " + localStorage.getItem("token") },
  });
  return data;
}
export const errorMessage = (e) =>
  e.response?.data?.message || "Connection interrupted. Retry to recover your interview.";
export const requestKey = () =>
  globalThis.crypto?.randomUUID?.() ||
  Array.from(crypto.getRandomValues(new Uint32Array(4)), (v) => v.toString(16)).join("-");
export const scoreText = (v) => (Number.isFinite(v) ? v + "/100" : "Not assessed");
export const dateText = (v) =>
  v ? new Date(v).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "—";
export function clock(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}
