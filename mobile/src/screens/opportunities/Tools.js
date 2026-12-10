import React, { useState } from "react";
import { Platform, Text, View, Switch } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { ApplyButton, Btn, Field, useAction, useRemote, keyOf, open, s, date, riskColor } from "./ui";

export function Evidence({ report }) {
  if (!report) return null;
  return (
    <View style={s.box}>
      <Text style={s.heading}>{report.findings?.length ? "Detected red flags" : "Verification report"}</Text>
      {report.findings?.map((f, i) => (
        <Text key={i} style={s.body}>
          ⚠ {f.label} · {f.evidence}
        </Text>
      ))}
      {!report.findings?.length &&
        report.positives?.map((v) => (
          <Text key={v} style={s.body}>
            ✓ {v}
          </Text>
        ))}
    </View>
  );
}
export function Verify({ job, savedChecks, onSaved }) {
  const [body, set] = useState({
      message: "",
      url: job?.url || "",
      company: job?.company || "",
      recruiter: "",
      location: "",
      ai: false,
      save: false,
    }),
    [issue, setIssue] = useState("");
  const review = useAction(),
    ocr = useAction();
  function edit(key, value) {
    review.clear();
    set((previous) => ({ ...previous, [key]: value }));
  }
  async function pick() {
    try {
      const file = (
        await DocumentPicker.getDocumentAsync({
          type: ["image/png", "image/jpeg", "text/plain", "message/rfc822"],
          copyToCacheDirectory: true,
        })
      ).assets?.[0];
      if (!file) return;
      if (!file.size || file.size > 3 * 1024 * 1024) {
        setIssue("Choose a file under 3 MB.");
        return;
      }
      setIssue("");
      if (file.mimeType === "text/plain" || /\.(eml|txt)$/i.test(file.name)) {
        if (file.size > 64000) {
          setIssue("Choose a text file under 64 KB.");
          return;
        }
        const text =
          Platform.OS === "web" && file.file ? await file.file.text() : await (await fetch(file.uri)).text();
        edit("message", text.slice(0, 16000));
        return;
      }
      const data = new FormData();
      data.append(
        "image",
        Platform.OS === "web" ? file.file : { uri: file.uri, name: file.name, type: file.mimeType },
      );
      const result = await ocr.run("post", "/tools/ocr", data, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      if (result) edit("message", result.text);
    } catch {
      setIssue("Could not read the selected file.");
    }
  }
  return (
    <View style={s.box}>
      <Text style={s.heading}>Verify a Job Post</Text>
      <Text style={s.muted}>
        When reputation lookup is configured, up to three links are sent to Google Web Risk.
      </Text>
      {[
        ["url", "Posting URL"],
        ["message", "Posting or recruiter message"],
        ["company", "Claimed company"],
        ["location", "Claimed location"],
        ["recruiter", "Recruiter email"],
      ].map(([k, l]) => (
        <Field
          key={k}
          label={l}
          multiline={k === "message"}
          value={body[k]}
          maxLength={k === "message" ? 16000 : k === "url" ? 2048 : k === "company" ? 120 : 254}
          onChangeText={(v) => edit(k, v)}
        />
      ))}
      <Btn onPress={pick} disabled={ocr.busy}>
        {ocr.busy ? "Reading…" : "Import English/Hindi screenshot or message"}
      </Btn>
      <View style={s.row}>
        <Switch accessibilityLabel="Include AI review" value={body.ai} onValueChange={(v) => edit("ai", v)} />
        <Text style={s.body}>Include Groq AI review</Text>
      </View>
      {onSaved && (
        <View style={s.row}>
          <Switch
            accessibilityLabel="Save verification summary"
            value={body.save}
            onValueChange={(v) => edit("save", v)}
          />
          <Text style={s.body}>Save a private summary for 60 days</Text>
        </View>
      )}
      {savedChecks?.length > 0 && (
        <View style={s.box}>
          <Text style={s.heading}>Recent saved checks</Text>
          {savedChecks.map((c) => (
            <Text key={c._id} style={s.muted}>
              {c.title} · {c.risk} · {date(c.reviewedAt)}
            </Text>
          ))}
        </View>
      )}
      <Btn
        primary
        disabled={review.busy || (!body.message.trim() && !body.url.trim())}
        onPress={async () => {
          const r = await review.run("post", "/tools/verify", body);
          if (r?.saved) onSaved?.();
        }}
      >
        {review.busy ? "Reviewing…" : "Verify posting"}
      </Btn>
      {!!(issue || review.error || ocr.error) && (
        <Text style={s.body}>{issue || review.error || ocr.error}</Text>
      )}
      {review.data && (
        <>
          <Text style={[s.heading, { color: riskColor(review.data.risk) }]}>
            {review.data.risk} ·{" "}
            {review.data.score == null ? "Insufficient evidence" : review.data.score + "/100"}
          </Text>
          <Evidence report={review.data} />
          <Text style={s.muted}>Confidence · {review.data.confidence}</Text>
          <Text style={s.body}>
            {[
              ...review.data.missing,
              review.data.explanation,
              review.data.aiStatus,
              review.data.advice,
              review.data.reputation,
              review.data.destination,
            ]
              .filter(Boolean)
              .join("\n")}
          </Text>
          {review.data.sources?.map((j) => (
            <Btn key={j.url} onPress={() => open(j.url)}>
              {j.company} · {j.title}
            </Btn>
          ))}
          {review.data.related?.map((j) => (
            <Btn key={j.url} onPress={() => open(j.url)}>
              Similar employer posting · {j.title}
            </Btn>
          ))}
          {review.data.careers && <Btn onPress={() => open(review.data.careers)}>Official careers page</Btn>}
        </>
      )}
    </View>
  );
}
export function JobDetails({ job, navigation, compare }) {
  const id = keyOf(job),
    details = useRemote("/" + id + "/details"),
    match = useAction(),
    prep = useAction(),
    flag = useAction();
  const [reason, setReason] = useState("");
  return (
    <>
      <Text style={s.title}>{job.title}</Text>
      <Text style={s.muted}>
        {job.company} · {job.location} · Checked {date(job.checkedAt)}
      </Text>
      <Evidence report={job.verification} />
      <Text style={s.muted}>
        Confidence · {job.verification.confidence}. {job.verification.advice}
      </Text>
      <Text style={s.body}>{details.data?.description || details.error || "Loading job details…"}</Text>
      <Text style={s.body}>
        Employer pay ranges · {details.data?.payRanges?.join(" / ") || job.salary?.label || "Not specified"}
        {"\n"}Qualifications · {job.qualifications || "Not specified"}
        {"\n"}Experience · {job.experience || "Not specified"}
        {"\n"}Deadline · {date(job.closesAt)}
      </Text>
      <Text style={s.body}>
        Industry · {details.data?.industry || "Not specified"}
        {"\n"}Hiring offices · {details.data?.offices?.join(", ") || "Not specified"}
      </Text>
      <Btn onPress={() => open(job.careers)}>Employer careers page</Btn>
      <ApplyButton job={job} />
      <Btn onPress={() => compare(job)}>Compare opening</Btn>
      <Text style={s.heading}>Placement eligibility</Text>
      {job.eligibility?.checks.map(c => (
        <Text key={c.label} style={s.body}>{c.label} · {{match: "Matches", gap: "Check requirement", unknown: "Unconfirmed"}[c.result]}
          {"\n"}{c.evidence || "Employer did not specify this criterion."}{"\n"}{c.detail}</Text>
      ))}
      <Btn onPress={() => navigation.navigate("MainTabs", { screen: "ProfileTab" })}>Edit placement profile</Btn>
      <Text style={s.heading}>Career insights</Text>
      <Text style={s.body}>
        Matched skills · {job.match.matched.join(", ") || "None identified"}
        {"\n"}Learning topics · {job.match.missing.join(", ") || "None identified"}
      </Text>
      <Btn disabled={match.busy} onPress={() => match.run("post", "/" + id + "/match", {})}>
        {match.busy ? "Comparing…" : "Compare resume with Groq"}
      </Btn>
      <Btn onPress={() => navigation.navigate("Interview", { opening: job.board + "/" + job.id })}>Prepare for this job</Btn>
      <Btn onPress={() => navigation.navigate("Resume")}>Upload resume</Btn>
      {match.data && (
        <Text style={s.body}>
          {match.data.matched} of {match.data.total} reviewed requirements have supporting resume evidence.
        </Text>
      )}
      {match.data?.requirements.map((r) => (
        <Text key={r.quote} style={s.body}>
          {r.quote}
          {"\n"}
          {r.evidence || "No supporting excerpt found"}
        </Text>
      ))}
      <View style={s.row}>
        {["Cover letter", "Interview practice", "Learning roadmap"].map((kind) => (
          <Btn
            disabled={prep.busy}
            key={kind}
            onPress={() => prep.run("post", "/tools/career/" + id, { kind })}
          >
            {kind}
          </Btn>
        ))}
      </View>
      {!!(prep.data || prep.busy || prep.error || match.error) && (
        <Text style={s.body}>{prep.data?.text || prep.error || match.error || "Preparing…"}</Text>
      )}
      <Verify job={job} />
      <Field label="Report suspicious job" value={reason} maxLength={1500} onChangeText={setReason} />
      <Btn
        disabled={flag.busy || reason.trim().length < 5}
        onPress={() => flag.run("put", "/workspace/" + id + "/report", { reason })}
      >
        Submit report
      </Btn>
      {(flag.error || flag.data !== undefined) && (
        <Text style={s.body}>{flag.error || "Report received."}</Text>
      )}
    </>
  );
}
