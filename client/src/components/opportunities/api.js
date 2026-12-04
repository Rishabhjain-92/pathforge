import axios from "axios";
import { useEffect, useRef, useState } from "react";

export async function api(method, path, body, config = {}) {
  const response = await axios.request({
    method,
    url: "/api/opportunities" + path,
    data: body,
    timeout: 50000,
    ...config,
    headers: { Authorization: "Bearer " + localStorage.getItem("token"), ...config.headers },
  });
  return response.data;
}
export const errorText = (e) =>
  e.response?.data?.message || "PathForge could not complete this request. Please try again.";
export const keyOf = (job) => job.board + "/" + job.id;
export const displayDate = (v) =>
  v
    ? new Date(v).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
    : "Not specified";
export function useLoad(path, revision = 0) {
  const [result, setResult] = useState({});
  useEffect(() => {
    const controller = new AbortController();
    api("get", path, undefined, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ path, revision, data });
      })
      .catch((e) => {
        if (!controller.signal.aborted) setResult({ path, revision, error: errorText(e) });
      });
    return () => controller.abort();
  }, [path, revision]);
  return result.path === path && result.revision === revision ? result : {};
}
export function useAction() {
  const [state, set] = useState({});
  const active = useRef(null);
  useEffect(() => () => active.current?.abort(), []);
  async function run(method, path, body) {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    set({ busy: true });
    try {
      const data = await api(method, path, body, { signal: controller.signal });
      if (!controller.signal.aborted) {
        set({ data });
        return data;
      }
    } catch (e) {
      if (!controller.signal.aborted) set({ error: errorText(e) });
    }
  }
  function clear() {
    active.current?.abort();
    set({});
  }
  return { ...state, run, clear };
}
