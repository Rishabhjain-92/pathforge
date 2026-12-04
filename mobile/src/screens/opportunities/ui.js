import React, { useEffect, useRef, useState } from "react";
import { Text, Pressable, TextInput, StyleSheet, View, Linking, Alert, Platform } from "react-native";
import api from "../../config/api";

import { COLORS, RADIUS, SPACING } from "../../styles/theme";

export const keyOf = (j) => j.board + "/" + j.id;
export const date = (v) => (v ? new Date(v).toLocaleDateString() : "Not specified");
export const riskColor = (r) =>
  r === "Low risk"
    ? COLORS.success
    : r === "High risk"
      ? COLORS.error
      : r === "Needs verification"
        ? COLORS.warning
        : COLORS.textSecondary;
export const open = (url) => Linking.openURL(url).catch(() => Alert.alert("Could not open employer website"));
export function Btn({ children, onPress, disabled, selected, primary, label }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, selected: !!selected }}
      disabled={disabled}
      onPress={onPress}
      style={[s.btn, primary && s.primary, selected && s.selected, disabled && { opacity: 0.5 }]}
    >
      <Text style={[s.buttonText, selected && s.selectedText, primary && s.primaryText]}>{children}</Text>
    </Pressable>
  );
}
export function ApplyButton({ job }) {
  const action = useAction();
  async function apply() {
    const result = await action.run("get", "/" + keyOf(job) + "/application");
    if (!result?.url) return;
    if (Platform.OS === "web") window.location.assign(result.url);
    else await open(result.url);
  }
  return (
    <View>
      <Btn primary disabled={!job.verification.allowApply || action.busy} onPress={apply}>
        {action.busy ? "Checking opening…" : "Apply Now ↗"}
      </Btn>
      {action.error && (
        <Text accessibilityLiveRegion="polite" style={s.muted}>
          {action.error}
        </Text>
      )}
    </View>
  );
}
export function Field({ label, ...props }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={s.muted}>{label}</Text>
      <TextInput
        style={s.input}
        placeholderTextColor={COLORS.textSecondary}
        accessibilityLabel={label}
        {...props}
      />
    </View>
  );
}
export function useRemote(path, revision = 0) {
  const [state, set] = useState({});
  useEffect(() => {
    const c = new AbortController();
    api
      .get("/api/opportunities" + path, { signal: c.signal })
      .then(({ data }) => {
        if (!c.signal.aborted) set({ path, revision, data });
      })
      .catch((e) => {
        if (!c.signal.aborted)
          set({ path, revision, error: e.response?.data?.message || "Connection failed." });
      });
    return () => c.abort();
  }, [path, revision]);
  return state.path === path && state.revision === revision ? state : {};
}
export function useAction() {
  const [state, set] = useState({});
  const active = useRef(null);
  useEffect(() => () => active.current?.abort(), []);
  async function run(method, path, body, options = {}) {
    active.current?.abort();
    const c = new AbortController();
    active.current = c;
    set({ busy: true });
    try {
      const { data } = await api.request({
        method,
        url: "/api/opportunities" + path,
        data: body,
        signal: c.signal,
        timeout: 50000,
        ...options,
      });
      if (!c.signal.aborted) {
        set({ data });
        return data;
      }
    } catch (e) {
      if (!c.signal.aborted) set({ error: e.response?.data?.message || "Request failed. Please try again." });
    }
  }
  return {
    ...state,
    run,
    clear: () => {
      active.current?.abort();
      set({});
    },
  };
}
export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bgPrimary },
  content: { padding: 20, paddingBottom: 40, gap: 14 },
  title: { fontSize: 24, fontWeight: "800", color: COLORS.textPrimary },
  heading: { fontSize: 16, fontWeight: "700", color: COLORS.textPrimary },
  body: { color: COLORS.textPrimary, fontSize: 14, lineHeight: 21 },
  muted: { color: COLORS.textSecondary, fontSize: 13, lineHeight: 19 },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: SPACING.sm },
  nav: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs,
    padding: SPACING.xs,
    backgroundColor: COLORS.bgCard,
    borderRadius: RADIUS.lg,
  },
  btn: {
    minHeight: 40,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    borderColor: COLORS.border,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: { fontWeight: "600", fontSize: 13, color: COLORS.textPrimary },
  primary: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  primaryText: { color: COLORS.bgPrimary, fontWeight: "800" },
  selected: { backgroundColor: COLORS.primaryLight, borderColor: COLORS.primary },
  selectedText: { color: COLORS.primary, fontWeight: "700" },
  input: {
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgPrimary,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: 11,
    color: COLORS.textPrimary,
  },
  box: {
    backgroundColor: COLORS.bgCard,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  job: {
    backgroundColor: COLORS.bgCard,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: 12,
  },
  tags: {
    backgroundColor: COLORS.bgPrimary,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: RADIUS.sm,
    color: COLORS.textSecondary,
    fontSize: 12,
  },
  icon: {
    backgroundColor: COLORS.primaryLight,
    borderRadius: RADIUS.md,
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  initials: { color: COLORS.primary, fontWeight: "800" },
  metric: { fontSize: 22, fontWeight: "700", marginVertical: 4 },
});
