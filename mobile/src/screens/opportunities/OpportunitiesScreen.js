import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, ScrollView, Text, TextInput, View, Switch } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ApplyButton, Btn, Field, date, keyOf, riskColor, s, useAction, useRemote } from "./ui";
import api from "../../config/api";
import { COLORS } from "../../styles/theme";
import { Evidence, JobDetails, Verify } from "./Tools";

const choices = {
  type: ["Jobs", "Internship", "Full-time", "Part-time", "Contract"],
  mode: ["Remote", "Hybrid", "On-site"],
  level: ["Fresher", "Experienced"],
  sort: ["Relevant", "Recent", "Authenticity", "Salary", "Profile match", "Deadline"],
  currency: ["INR", "USD", "GBP", "EUR", "$"],
  period: ["month", "year", "hour", "week"],
};
const collections = {
  "Recommended for you": {},
  "Internships in India": { role: "", type: "Internship", market: "India only" },
  "India · internships and fresher roles": { role: "", level: "Fresher", market: "India only" },
  "Latest opportunities": { role: "", sort: "Recent" },
  "Best matches": { role: "", sort: "Profile match" },
  "Fresher-friendly jobs": { role: "", level: "Fresher" },
  "Remote internships": { role: "", type: "Internship", mode: "Remote" },
  "Low-risk opportunities": { role: "", lowRisk: "true" },
  "Official company openings": { role: "", official: "true" },
  "Closing soon": { role: "", closing: "14", sort: "Deadline" },
};
function cleanFilters(filters) {
  return Object.fromEntries(
    Object.entries(filters)
      .filter(([k, v]) => k === "role" || (v != null && v !== "" && v !== false))
      .map(([k, v]) => [k, String(v)]),
  );
}
const labels = {
  role: "Role",
  location: "Location",
  skill: "Required skills",
  graduation: "Graduation year",
  duration: "Internship duration",
  companyType: "Company type",
  minPay: "Minimum pay",
  maxPay: "Maximum pay",
  minScore: "Minimum authenticity",
  minMatch: "Minimum profile match",
  since: "Posted in last N days",
  closing: "Deadline in next N days",
};
function Job({ job, saved, save, details, disabled }) {
  const [showEvidence, setShowEvidence] = useState(false);
  const risk = job.verification,
    score = job.match.percent;
  return (
    <View style={s.job}>
      <View style={[s.row, { alignItems: "flex-start", flexWrap: "nowrap" }]}>
        <View style={s.icon}>
          {job.logo ? (
            <Image source={{ uri: job.logo }} style={{ width: 30, height: 30 }} resizeMode="contain" />
          ) : (
            <Text style={s.initials}>
              {job.company
                .split(/\s+/)
                .slice(0, 2)
                .map((word) => word[0])
                .join("")
                .toUpperCase()}
            </Text>
          )}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.heading}>{job.title}</Text>
          {!!job.eligibility && <Text style={s.muted}>{job.eligibility.summary}</Text>}
          <Text style={s.muted}>
            {job.company} · {job.location || "Not specified"}
          </Text>
          <Text style={s.body}>{job.salary?.summary || job.salary?.label || "Pay not specified"}</Text>
          <Text style={s.muted}>
            {job.postedAt ? "Posted " + date(job.postedAt) : "Posting date not specified"} ·{" "}
            {job.duration || job.type}
          </Text>
        </View>
        <Btn
          label={saved ? "Remove saved job" : "Save job"}
          disabled={disabled}
          selected={saved}
          onPress={save}
        >
          {saved ? "★" : "☆"}
        </Btn>
      </View>
      {!!job.skills?.length && (
        <View style={s.row}>
          {job.skills.slice(0, 6).map((v) => (
            <Text key={v} style={s.tags}>
              {v}
            </Text>
          ))}
        </View>
      )}
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Text style={s.muted}>Authenticity score</Text>
          <Text style={[s.metric, { color: riskColor(risk.risk) }]}>
            {risk.score == null ? "—" : risk.score + "/100"}
          </Text>
          <Text style={[s.muted, { color: riskColor(risk.risk) }]}>{risk.risk}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.muted}>Profile match</Text>
          <Text style={[s.metric, { color: score >= 70 ? COLORS.success : COLORS.textPrimary }]}>
            {score == null ? "—" : score + "%"}
          </Text>
          <Text style={s.muted}>Based on listed skills</Text>
        </View>
      </View>
      {risk.findings?.length ? (
        <Evidence report={risk} />
      ) : (
        <>
          <Btn selected={showEvidence} onPress={() => setShowEvidence(!showEvidence)}>
            {showEvidence ? "Hide verification report" : "View verification report"}
          </Btn>
          {showEvidence && <Evidence report={risk} />}
        </>
      )}
      {!risk.allowApply && <Text style={s.muted}>{job.closed ? "Opening unavailable" : risk.advice}</Text>}
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <ApplyButton job={job} />
        </View>
        <View style={{ flex: 1 }}>
          <Btn onPress={details}>View Details</Btn>
        </View>
      </View>
      <Text style={[s.muted, { textAlign: "center" }]}>Application source · {job.company} careers</Text>
    </View>
  );
}
function EditEntry({ entry, statuses, changed }) {
  const [edit, setEdit] = useState(false),
    [form, setForm] = useState({
      status: entry.status,
      notes: entry.notes || "",
      appliedAt: entry.appliedAt || "",
      interviewAt: entry.interviewAt || "",
      remindAt: entry.remindAt || "",
    });
  const action = useAction();
  return (
    <View style={s.box}>
      <Btn onPress={() => setEdit(!edit)}>
        {entry.job.title} · {entry.status}
      </Btn>
      {edit && (
        <>
          <View style={s.row}>
            {statuses.map((v) => (
              <Btn key={v} selected={form.status === v} onPress={() => setForm({ ...form, status: v })}>
                {v}
              </Btn>
            ))}
          </View>
          {Object.entries({
            notes: "Notes",
            appliedAt: "Applied on (YYYY-MM-DD)",
            interviewAt: "Interview time (ISO date/time)",
            remindAt: "Reminder (ISO date/time)",
          }).map(([k, label]) => (
            <Field key={k} label={label} value={form[k]} onChangeText={(v) => setForm({ ...form, [k]: v })} />
          ))}
          <Btn
            disabled={action.busy}
            onPress={async () => {
              if (await action.run("patch", "/workspace/" + entry.key, { ...form, version: entry.updatedAt }))
                changed();
            }}
          >
            Save changes
          </Btn>
          {entry.listingChanges?.slice().reverse().map(event => (
            <Text key={event.at} style={s.body}>{date(event.at)} · {event.fields.map(f => f.label + ": " + f.from + " → " + f.to).join("\n")}</Text>
          ))}
          {entry.history.map((v, i) => (
            <Text key={i} style={s.muted}>
              {date(v.at)} · {v.status}
            </Text>
          ))}
        </>
      )}
      {action.error && <Text style={s.body}>{action.error}</Text>}
    </View>
  );
}

export default function OpportunitiesScreen({ navigation }) {
  const [tab, setTab] = useState("Discover"),
    [advanced, setAdvanced] = useState(false),
    [filters, setFilters] = useState({}),
    [draft, setDraft] = useState({});
  const [rev, refresh] = useState(0),
    [retry, setRetry] = useState(0),
    [focused, setFocused] = useState(null),
    [compare, setCompare] = useState([]),
    [feedback, say] = useState(""),
    [email, setEmail] = useState(null),
    [frequency, setFrequency] = useState(null),
    [clearConfirm, setClearConfirm] = useState(false),
    [confirmRemove, setConfirmRemove] = useState("");
  const contentRef = useRef(null);
  useEffect(() => {
    contentRef.current?.scrollTo({ y: 0, animated: false });
  }, [tab, focused]);
  const state = useRemote("/workspace", rev),
    action = useAction(),
    intent = useAction();
  const params = Object.entries(cleanFilters(filters))
    .map(([k, v]) => encodeURIComponent(k) + "=" + encodeURIComponent(v))
    .join("&");
  const found = useRemote("/?" + params, retry),
    workspace = state.data,
    results = found.data;
  const role = draft.role ?? filters.role ?? results?.role ?? "";
  function change(k, v) {
    setDraft({ ...draft, [k]: v });
  }
  function apply(next) {
    setFilters({ ...next, page: 1 });
    setDraft(next);
    setAdvanced(false);
    setTab("Discover");
  }
  async function submit() {
    const next = { ...draft, role };
    if (
      /\b(find|jobs?|intern(?:ship)?s?|graduates?|stipend above|salary above|lpa|worldwide|globally|indian companies|in india|remote|hybrid|on[- ]site|full[- ]time|part[- ]time)\b/i.test(
        role,
      )
    ) {
      const r = await intent.run("post", "/tools/intent", { query: role });
      if (!r) return;
      for (const [k, v] of Object.entries(r.filters))
        if (k === "role" || (v && k !== "page")) next[k] = String(v);
    }
    apply(next);
    if (next.role) api.post("/api/opportunities/workspace/history", { role: next.role }).catch(() => {});
  }
  const saved = new Set(workspace?.entries.map((e) => e.key) || []);
  async function save(job) {
    const k = keyOf(job);
    if (saved.has(k) && confirmRemove !== k) {
      setConfirmRemove(k);
      say("Tap the saved star again to remove this opening and its tracking history.");
      return;
    }
    const result = await action.run(saved.has(k) ? "delete" : "put", "/workspace/" + k, {});
    if (result !== undefined) {
      refresh((v) => v + 1);
      setConfirmRemove("");
      say(saved.has(k) ? "Opening removed." : "Opening saved.");
    }
  }
  function toggleCompare(job) {
    if (compare.some((v) => keyOf(v) === keyOf(job)))
      setCompare(compare.filter((v) => keyOf(v) !== keyOf(job)));
    else if (compare.length < 3) setCompare([...compare, job]);
    else say("Compare up to three jobs.");
  }
  const card = (job) => (
    <Job
      key={keyOf(job)}
      job={job}
      saved={saved.has(keyOf(job))}
      disabled={action.busy || !workspace}
      save={() => save(job)}
      details={() => setFocused(job)}
    />
  );
  const show = (t) => {
    setFocused(null);
    setTab(t);
    say("");
  };
  return (
    <SafeAreaView style={s.screen}>
      <ScrollView ref={contentRef} keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
        <View style={s.row}>
          <Text accessibilityRole="header" style={[s.title, { flex: 1 }]}>
            {focused ? "Job details" : "Jobs & internships"}
          </Text>
          <Btn onPress={() => navigation.goBack()}>Dashboard</Btn>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={s.nav}
        >
          {[
            "Discover",
            "Verify a Job Post",
            "Saved jobs",
            "Application tracker",
            "Job alerts",
            "Compare jobs",
          ].map((t) => (
            <Btn key={t} selected={!focused && tab === t} onPress={() => show(t)}>
              {t}
            </Btn>
          ))}
        </ScrollView>
        {focused && (
          <Btn onPress={() => setFocused(null)}>
            ‹ Back to {tab === "Saved jobs" ? "saved jobs" : "results"}
          </Btn>
        )}
        {!!(feedback || action.error || intent.error) && (
          <Text accessibilityLiveRegion="polite" style={s.body}>
            {action.error || intent.error || feedback}
          </Text>
        )}
        {focused ? (
          <JobDetails job={focused} navigation={navigation} compare={toggleCompare} />
        ) : (
          <>
            {tab === "Discover" && (
              <>
                <Text style={s.muted}>Discover jobs and internships in India and around the world.</Text>
                <View style={s.box}>
                  <View style={s.row}>
                    <TextInput
                      accessibilityLabel="Search opportunities"
                      style={[s.input, { flex: 1 }]}
                      value={role}
                      onChangeText={(v) => change("role", v)}
                      onSubmitEditing={submit}
                      returnKeyType="search"
                      maxLength={200}
                      placeholder="Search roles or skills…"
                      placeholderTextColor={COLORS.textSecondary}
                    />
                    <Btn onPress={() => setAdvanced(!advanced)}>☷ Filters</Btn>
                  </View>
                  <View style={s.row}>
                    <Text style={s.muted}>Job market</Text>
                    {["India first", "India only", "Worldwide"].map((m) => (
                      <Btn
                        key={m}
                        selected={(filters.market || "India first") === m}
                        onPress={() => apply({ ...filters, market: m })}
                      >
                        {m}
                      </Btn>
                    ))}
                  </View>
                  <View style={s.row}>
                    {[
                      ["Indian companies", "indianEmployer", "true"],
                      ["Internship", "type", "Internship"],
                      ["Remote", "mode", "Remote"],
                      ["Low risk only", "lowRisk", "true"],
                    ].map(([l, k, v]) => (
                      <Btn
                        key={k}
                        selected={filters[k] === v}
                        onPress={() => apply({ ...draft, role, [k]: filters[k] === v ? "" : v })}
                      >
                        {l}
                      </Btn>
                    ))}
                  </View>
                </View>
                {advanced && (
                  <View style={s.box}>
                    <Text style={s.heading}>Browse collections</Text>
                    <View style={s.row}>
                      {Object.entries(collections).map(([name, values]) => (
                        <Btn
                          key={name}
                          onPress={() =>
                            apply({
                              market: filters.market,
                              indianEmployer: filters.indianEmployer,
                              ...values,
                            })
                          }
                        >
                          {name}
                        </Btn>
                      ))}
                    </View>
                    {Object.entries(choices).map(([k, vs]) => (
                      <View key={k}>
                        <Text style={s.muted}>{k}</Text>
                        <View style={s.row}>
                          {vs.map((v) => (
                            <Btn
                              key={v}
                              selected={draft[k] === v}
                              onPress={() => change(k, draft[k] === v ? "" : v)}
                            >
                              {v}
                            </Btn>
                          ))}
                        </View>
                      </View>
                    ))}
                    {Object.entries(labels)
                      .filter(([k]) => k !== "role")
                      .map(([k, l]) => (
                        <Field
                          key={k}
                          label={l}
                          value={String(draft[k] || "")}
                          onChangeText={(v) => change(k, v)}
                        />
                      ))}
                    <Btn selected={draft.includeUnknownBatch === "true"}
                      onPress={() => change("includeUnknownBatch", draft.includeUnknownBatch === "true" ? "" : "true")}>
                      Include unspecified graduation batches
                    </Btn>
                    <Btn primary onPress={submit}>
                      Search
                    </Btn>
                    <Btn onPress={() => apply({ role: "" })}>Clear filters</Btn>
                  </View>
                )}
                {intent.busy && <ActivityIndicator color={COLORS.primary} />}
                {!results && !found.error && <ActivityIndicator color={COLORS.primary} />}
                {found.error && (
                  <>
                    <Text style={s.body}>{found.error}</Text>
                    <Btn onPress={() => setRetry((n) => n + 1)}>Retry</Btn>
                  </>
                )}
                {results && (
                  <>
                    <Text style={s.muted}>{results.total} openings</Text>
                    {results.sources.some((b) => b.delayed) && (
                      <Text style={s.muted}>
                        Delayed boards ·{" "}
                        {results.sources
                          .filter((b) => b.delayed)
                          .map((b) => b.company)
                          .join(", ")}
                      </Text>
                    )}
                    {results.jobs.map(card)}
                    {!results.jobs.length && (
                      <Btn onPress={() => apply({ role: "" })}>No matching openings · Browse all</Btn>
                    )}
                    {results.pages > 1 && (
                      <View style={s.row}>
                        <Btn
                          disabled={results.page === 1}
                          onPress={() => setFilters({ ...filters, page: results.page - 1 })}
                        >
                          Previous
                        </Btn>
                        <Text style={s.body}>
                          {results.page} / {results.pages}
                        </Text>
                        <Btn
                          disabled={results.page >= results.pages}
                          onPress={() => setFilters({ ...filters, page: results.page + 1 })}
                        >
                          Next
                        </Btn>
                      </View>
                    )}
                  </>
                )}
              </>
            )}
            {tab === "Verify a Job Post" && (
              <Verify savedChecks={workspace?.savedChecks} onSaved={() => refresh((n) => n + 1)} />
            )}
            {["Saved jobs", "Application tracker", "Job alerts"].includes(tab) && !workspace && (
              <Text style={s.body}>{state.error || "Loading workspace…"}</Text>
            )}
            {tab === "Saved jobs" && workspace && (
              <>
                {workspace.entries.map((e) => card(e.job))}
                {!saved.size && <Text style={s.body}>Save an opening using its bookmark.</Text>}
              </>
            )}
            {tab === "Application tracker" && workspace && (
              <>
                <Text style={s.muted}>
                  {workspace.entries.length} tracked ·{" "}
                  {workspace.entries.filter((e) => e.status !== "Saved").length} applications
                </Text>
                {workspace.entries.map((e) => (
                  <EditEntry
                    key={e.key + e.updatedAt}
                    entry={e}
                    statuses={workspace.statuses}
                    changed={() => refresh((v) => v + 1)}
                  />
                ))}
              </>
            )}
            {tab === "Job alerts" && workspace && (
              <>
                <Text style={s.muted}>
                  Matches for your current discovery filters. Alert {workspace.alert ? "on" : "off"}.
                </Text>
                <View style={s.row}>
                  <Btn
                    selected={(frequency ?? workspace.alert?.frequency ?? "new") === "new"}
                    onPress={() => setFrequency("new")}
                  >
                    New matches
                  </Btn>
                  <Btn
                    selected={(frequency ?? workspace.alert?.frequency) === "daily"}
                    onPress={() => setFrequency("daily")}
                  >
                    Daily summary
                  </Btn>
                  <Switch
                    accessibilityLabel="Email alerts"
                    disabled={!workspace.emailAvailable}
                    value={email ?? Boolean(workspace.alert?.email)}
                    onValueChange={setEmail}
                  />
                  <Text style={s.body}>Email summaries</Text>
                </View>
                <Btn
                  onPress={async () => {
                    if (
                      await action.run("put", "/workspace/alert", {
                        enabled: true,
                        email: email ?? Boolean(workspace.alert?.email),
                        frequency: frequency ?? workspace.alert?.frequency ?? "new",
                        filters: cleanFilters({
                          ...filters,
                          role: filters.role ?? results?.role ?? "",
                          page: undefined,
                        }),
                      })
                    )
                      refresh((v) => v + 1);
                  }}
                >
                  Save search alert
                </Btn>
                {workspace.alert && (
                  <Btn
                    onPress={async () => {
                      if (await action.run("put", "/workspace/alert", { enabled: false }))
                        refresh((v) => v + 1);
                    }}
                  >
                    Disable alert
                  </Btn>
                )}
                {workspace.notices.some((n) => !n.read) && (
                  <Btn
                    onPress={async () => {
                      if ((await action.run("patch", "/workspace/notices", {})) !== undefined)
                        refresh((v) => v + 1);
                    }}
                  >
                    Mark notifications as read
                  </Btn>
                )}
                <Btn
                  onPress={async () => {
                    if (!clearConfirm) {
                      setClearConfirm(true);
                      return;
                    }
                    if ((await action.run("delete", "/workspace")) !== undefined) {
                      refresh((v) => v + 1);
                      setClearConfirm(false);
                    }
                  }}
                >
                  {clearConfirm
                    ? "Confirm deletion of saved jobs, reports, tracking and alerts"
                    : "Delete opportunity data"}
                </Btn>
                {clearConfirm && <Btn onPress={() => setClearConfirm(false)}>Cancel</Btn>}
                {workspace.notices.map((n) => (
                  <View key={n._id} style={s.box}>
                    <Text style={s.heading}>{n.title}</Text>
                    <Text style={s.body}>{n.text}</Text>
                  </View>
                ))}
              </>
            )}
            {tab === "Compare jobs" && (
              <>
                {!compare.length && <Text style={s.body}>Select Compare opening in job details.</Text>}
                {compare.map((j) => (
                  <View style={s.box} key={keyOf(j)}>
                    <Text style={s.heading}>
                      {j.title} · {j.company}
                    </Text>
                    <Text style={s.body}>
                      {[
                        j.location,
                        j.salary?.summary,
                        j.salary?.label || "Pay not specified",
                        j.qualifications,
                        j.skills?.join(", "),
                        j.verification.risk,
                        j.match.percent != null ? j.match.percent + "% skill match" : "Match unavailable",
                      ]
                        .filter(Boolean)
                        .join("\n")}
                    </Text>
                    <Btn onPress={() => toggleCompare(j)}>Remove</Btn>
                  </View>
                ))}
              </>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
