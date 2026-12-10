import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import api from "../../config/api";
import { COLORS } from "../../styles/theme";

const base = "/api/interview";
const options = { timeout: 70000 };
const score = (value) => (Number.isFinite(value) ? value + "/100" : "Not assessed");
const key = () => "mobile-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
function Button({ children, onPress, disabled }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, disabled && { opacity: 0.5 }]}
    >
      <Text style={styles.buttonText}>{children}</Text>
    </Pressable>
  );
}
function Field({ title, value, set, multiline = false, number = false, readOnly = false }) {
  return (
    <View>
      <Text style={styles.label}>{title}</Text>
      <TextInput
        accessibilityLabel={title}
        style={[styles.input, multiline && { minHeight: 100 }]}
        value={String(value ?? "")}
        onChangeText={set}
        multiline={multiline}
        editable={!readOnly}
        keyboardType={number ? "number-pad" : "default"}
        textAlignVertical={multiline ? "top" : "center"}
      />
    </View>
  );
}
function Choice({ title, values, value, set }) {
  return (
    <View>
      <Text style={styles.label}>{title}</Text>
      <View style={styles.row}>
        {values.map((v) => (
          <Pressable
            key={v}
            accessibilityRole="button"
            accessibilityState={{ selected: value === v }}
            style={[styles.chip, value === v && styles.selected]}
            onPress={() => set(v)}
          >
            <Text style={styles.text}>{v}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
export default function MockInterviewScreen({ route }) {
  const opening = route.params?.opening || "";
  const [setup, setSetup] = useState(null),
    [config, setConfig] = useState(null),
    [topics, setTopics] = useState("");
  const [session, setSession] = useState(null),
    [history, setHistory] = useState(null),
    [cursor, setCursor] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [answer, setAnswer] = useState(""),
    [source, setSource] = useState(""),
    [language, setLanguage] = useState("Python"),
    [hint, setHint] = useState(false),
    [retry, setRetry] = useState(false);
  const [now, setNow] = useState(Date.now),
    gate = useRef(false),
    startKey = useRef(null);
  const q = session?.questions[session.currentQuestionIndex];
  const load = useCallback(async () => {
    const { data } = await api.get(base + "/setup", { params: opening ? { opening } : {}, ...options });
    setSetup(data);
    setConfig(data.defaults);
    setTopics(data.defaults.topics.join(", "));
  }, [opening]);
  const work = useCallback(async (fn) => {
    if (gate.current) return;
    gate.current = true;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(
        e.response?.data?.message || "Connection interrupted. Reopen the session from History to recover it.",
      );
    } finally {
      gate.current = false;
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    setSession(null);
    setHistory(null);
    work(load);
  }, [load, work]);
  useEffect(() => {
    setAnswer(q?.answer || "");
    setSource(q?.code?.source || "");
    if (q?.code?.language) setLanguage(q.code.language);
    setHint(false);
    setRetry(false);
  }, [q?._id]);
  useEffect(() => {
    if (!session?.deadline || session.status !== "in_progress") return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [session?.deadline, session?.status]);
  const deadline = session?.deadline && Date.parse(session.deadline);
  const timedOut = !!deadline && now >= deadline;
  useEffect(() => {
    if (timedOut && session?.status === "in_progress")
      work(async () => setSession((await api.get(base + "/" + session._id, options)).data.interview));
  }, [timedOut, session?._id, session?.status, work]);
  const set = (field) => (v) => setConfig((c) => ({ ...c, [field]: v }));
  function start() {
    work(async () => {
      const body = {
        ...config,
        topics: topics
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean),
        minutes: Number(config.minutes),
        count: Number(config.count),
      };
      const signature = JSON.stringify(body);
      if (signature !== startKey.current?.signature) startKey.current = { signature, id: key() };
      const { data } = await api.post(base + "/start", { ...body, requestId: startKey.current.id }, options);
      setSession(data.interview);
      startKey.current = null;
    });
  }
  function act(action) {
    work(async () => {
      const { data } = await api.post(
        base + "/" + session._id + "/action",
        {
          action,
          version: session.version,
          questionId: q?._id,
          requestId: key(),
          answer,
          code: q?.problem ? { source, language } : undefined,
        },
        options,
      );
      setSession(data.interview);
      setRetry(false);
    });
  }
  function getHistory(before) {
    work(async () => {
      const { data } = await api.get(base + "/history", { params: before ? { before } : {}, ...options });
      setHistory((prev) => (before ? [...prev, ...data.history] : data.history));
      setCursor(data.next);
      setSession(null);
    });
  }
  function open(id) {
    work(async () => {
      setSession((await api.get(base + "/" + id, options)).data.interview);
      setHistory(null);
    });
  }
  const active = session && session.status !== "completed",
    report = session?.report;
  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Text style={styles.heading}>ForgeInterview AI</Text>
        <View style={styles.row}>
          <Button
            disabled={busy}
            onPress={() => {
              setSession(null);
              setHistory(null);
            }}
          >
            Setup
          </Button>
          <Button disabled={busy} onPress={() => getHistory()}>
            History
          </Button>
        </View>
        {busy && <ActivityIndicator color={COLORS.primary} />}
        {!!error && (
          <View>
            <Text accessibilityRole="alert" style={styles.text}>
              {error}
            </Text>
            <Button onPress={() => (session ? open(session._id) : work(load))}>Refresh</Button>
          </View>
        )}
        {history ? (
          <View style={styles.card}>
            <Text style={styles.title}>Previous interviews</Text>
            {!history.length && <Text style={styles.text}>No interviews yet.</Text>}
            {history.map((h) => (
              <Button key={h._id} onPress={() => open(h._id)} disabled={busy}>
                {h.role} · {h.type} · {h.status === "completed" ? score(h.overallScore) : h.status}
              </Button>
            ))}
            {cursor && (
              <Button disabled={busy} onPress={() => getHistory(cursor)}>
                Older interviews
              </Button>
            )}
          </View>
        ) : !session && setup && config ? (
          <View style={styles.card}>
            <Choice
              title="Interview type"
              values={setup.types}
              value={config.type}
              set={(v) =>
                setConfig((c) => ({
                  ...c,
                  type: v,
                  useJob: v === "Job" || !!c.opening,
                  useResume: v === "Resume" || c.useResume,
                  count: v === "Placement" ? Math.max(5, +c.count) : c.count,
                }))
              }
            />
            <Field title="Target role" value={config.role} set={set("role")} readOnly={!!config.opening} />
            <Field title="Company" value={config.company} set={set("company")} readOnly={!!config.opening} />
            <Field title="Experience" value={config.experience} set={set("experience")} />
            <Field title="Language" value={config.language} set={set("language")} />
            <Choice
              title="Difficulty"
              values={setup.difficulties}
              value={config.difficulty}
              set={set("difficulty")}
            />
            <Choice title="Mode" values={["practice", "real"]} value={config.mode} set={set("mode")} />
            <Field
              title="Minutes (0 for untimed practice)"
              value={config.minutes}
              set={set("minutes")}
              number
            />
            <Field title="Primary questions" value={config.count} set={set("count")} number />
            <Field title="Topics, separated by commas" value={topics} set={setTopics} />
            {setup.weakTopics.length > 0 && (
              <Button
                onPress={() => {
                  setTopics(setup.weakTopics.join(", "));
                  set("weakFocus")(true);
                }}
              >
                Practice my weak topics
              </Button>
            )}
            <Choice
              title="Use saved resume"
              values={["Yes", "No"]}
              value={config.useResume ? "Yes" : "No"}
              set={(v) => set("useResume")(config.type === "Resume" || v === "Yes")}
            />
            <Choice
              title="Adapt to answers"
              values={["Yes", "No"]}
              value={config.adaptive ? "Yes" : "No"}
              set={(v) => set("adaptive")(v === "Yes")}
            />
            {config.useJob && !config.opening && (
              <Field
                title="Job description"
                value={config.jobDescription}
                set={set("jobDescription")}
                multiline
              />
            )}
            <Button disabled={busy} onPress={start}>
              Start interview
            </Button>
          </View>
        ) : active ? (
          <View style={styles.card}>
            <Text style={styles.title}>{session.role}</Text>
            <Text style={styles.text}>
              {session.type} · {session.config.mode} · {session.status}
            </Text>
            {deadline && (
              <Text style={styles.text}>
                {Math.max(0, Math.ceil((deadline - now) / 1000))} seconds remaining
              </Text>
            )}
            {session.status === "configured" ? (
              <Button disabled={busy} onPress={() => act("begin")}>
                Generate first question
              </Button>
            ) : session.status === "paused" ? (
              <Button disabled={busy} onPress={() => act("resume")}>
                Resume interview
              </Button>
            ) : (
              q && (
                <>
                  <Text style={styles.label}>
                    Primary {q.primary || session.currentQuestionIndex + 1} of {session.config.count}
                    {q.parent ? " · Follow-up" : ""}
                  </Text>
                  <Text style={styles.title}>{q.question}</Text>
                  {q.hint && !q.answered && (
                    <Button onPress={() => setHint(!hint)}>{hint ? "Hide hint" : "Show hint"}</Button>
                  )}
                  {hint && <Text style={styles.text}>{q.hint}</Text>}
                  {q.answered && !retry ? (
                    <>
                      <Text style={styles.text}>
                        {score(q.score)} · {q.evaluation}
                      </Text>
                      <Text style={styles.text}>{q.review?.sample}</Text>
                      <Button disabled={busy} onPress={() => act("advance")}>
                        Continue
                      </Button>
                      {q.attempts < 4 && <Button onPress={() => setRetry(true)}>Retry answer</Button>}
                    </>
                  ) : (
                    <>
                      {q.problem && (
                        <>
                          <Text style={styles.text}>
                            {q.problem.constraints}
                            {"\n"}
                            {q.problem.example.input} → {q.problem.example.output}
                          </Text>
                          <Choice
                            title="Programming language"
                            values={q.problem.languages}
                            value={language}
                            set={setLanguage}
                          />
                          <Field title="Code" value={source} set={setSource} multiline />
                          {q.problem.runnable && (
                            <Button
                              disabled={busy}
                              onPress={() =>
                                work(async () => {
                                  const { data } = await api.post(
                                    base + "/" + session._id + "/code",
                                    { questionId: q._id, code: { source, language } },
                                    options,
                                  );
                                  Alert.alert(data.status, data.error || data.output);
                                })
                              }
                            >
                              Run example
                            </Button>
                          )}
                        </>
                      )}
                      <Field
                        title={q.problem ? "Reasoning and complexity" : "Your answer"}
                        value={answer}
                        set={setAnswer}
                        multiline
                      />
                      <Button disabled={busy} onPress={() => act("answer")}>
                        Submit answer
                      </Button>
                      {!q.answered && (
                        <Button disabled={busy} onPress={() => act("skip")}>
                          Skip question
                        </Button>
                      )}
                    </>
                  )}
                  <Button disabled={busy} onPress={() => act("pause")}>
                    Pause interview
                  </Button>
                </>
              )
            )}
            <Button
              disabled={busy}
              onPress={() =>
                Alert.alert("End interview?", "Review the answers submitted so far.", [
                  { text: "Cancel" },
                  { text: "Finish", onPress: () => act("end") },
                ])
              }
            >
              End interview
            </Button>
          </View>
        ) : (
          session && (
            <View style={styles.card}>
              <Text style={styles.heading}>{score(session.overallScore)}</Text>
              <Text style={styles.label}>Estimated practice score</Text>
              <Text style={styles.text}>{session.feedback?.overall}</Text>
              {report?.topics.map((t) => (
                <Text style={styles.text} key={t.name}>
                  {t.name} · {score(t.score)}
                </Text>
              ))}
              {session.questions.map((q) => (
                <View key={q._id}>
                  <Text style={styles.title}>{q.question}</Text>
                  <Text style={styles.text}>{q.answer}</Text>
                  <Text style={styles.text}>{q.evaluation}</Text>
                </View>
              ))}
              {report?.plan?.tasks.map((t, i) => (
                <Text style={styles.text} key={i}>
                  {t.due} · {t.title} · {t.minutes} min
                </Text>
              ))}
              <Button
                onPress={() => {
                  setSession(null);
                  setConfig({
                    ...setup?.defaults,
                    ...session.config,
                    jobDescription: report?.job?.description || "",
                  });
                  setTopics((report?.plan.topics || []).join(", "));
                }}
              >
                Set up a retake
              </Button>
            </View>
          )
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bgPrimary },
  page: { padding: 20, gap: 14, paddingBottom: 48 },
  card: {
    backgroundColor: COLORS.bgCard,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 14,
  },
  heading: { fontSize: 26, fontWeight: "800", color: COLORS.textPrimary },
  title: { fontSize: 17, fontWeight: "700", color: COLORS.textPrimary },
  label: { color: COLORS.textSecondary, fontSize: 13, fontWeight: "600", marginBottom: 5 },
  text: { color: COLORS.textSecondary, lineHeight: 21 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  input: {
    borderRadius: 10,
    borderColor: COLORS.border,
    borderWidth: 1,
    color: COLORS.textPrimary,
    padding: 10,
  },
  chip: { padding: 7, borderWidth: 1, borderRadius: 9, borderColor: COLORS.border },
  selected: { backgroundColor: COLORS.primaryLight, borderColor: COLORS.primary },
  button: {
    paddingHorizontal: 13,
    paddingVertical: 10,
    alignItems: "center",
    borderRadius: 10,
    backgroundColor: COLORS.primary,
  },
  buttonText: { color: "#fff", fontWeight: "600" },
});
