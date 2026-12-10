import { scoreText } from "./api";

export default function InterviewScore({ value }) {
  if (!Number.isFinite(value)) return <span className="fi-unscored">{scoreText(value)}</span>;
  return (
    <div className="fi-score-ring" role="meter" aria-label="Interview score" aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={value} style={{ "--fi-fill": Math.min(100, Math.max(0, value)) + "%" }}>
      <span aria-hidden="true"><b>{value}</b><small>/100</small></span>
    </div>
  );
}
