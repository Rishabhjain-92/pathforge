import { Link } from "react-router-dom";
import { scoreText } from "./api";
export const label = (key) => key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
export function AnswerReview({ question: q, ideal }) {
  const r = q.review;
  return (
    <div className="fi-review">
      <h3>{scoreText(q.score)}</h3>
      {q.attempts > 1 && <p>Practice attempts · {q.attempts}</p>}
      {r?.resources?.length > 0 && (
        <p>
          Saved learning resources · {r.resources.join(" · ")} ·{" "}
          <Link to="/recommendations">Open recommendations</Link>
        </p>
      )}
      <p>{q.evaluation || (q.skipped ? "Question skipped." : "No evaluation recorded.")}</p>
      {r && (
        <>
          <dl>
            {Object.entries(r.dimensions).map(([k, v]) => (
              <div key={k}>
                <dt>
                  {label(k)} · {scoreText(v.score)}
                </dt>
                {v.evidence && <dd>{v.evidence}</dd>}
              </div>
            ))}
          </dl>
          {[
            [r.correct, "Demonstrated"],
            [r.missing, "Missing"],
            [r.incorrect, "Incorrect"],
            [r.revision, "Revise"],
          ]
            .filter(([v]) => v?.length)
            .map(([v, title]) => (
              <p key={title}>
                <strong>{title}</strong> · {v.join(" · ")}
              </p>
            ))}
          <p>Evidence confidence · {r.confidence}</p>
        </>
      )}
      {(r?.sample || ideal) && (
        <details>
          <summary>Improved sample answer</summary>
          <p>{r?.sample || ideal}</p>
        </details>
      )}
      {r?.recommendation && (
        <p>
          <strong>Next exercise</strong> · {r.recommendation}
        </p>
      )}
      {q.speech && (
        <p>
          Recorded speaking time · {q.speech.durationSeconds}s
          {q.speech.wordsPerMinute != null && " · " + q.speech.wordsPerMinute + " words/min"}
          {q.speech.fillerCount != null && " · " + q.speech.fillerCount + " filler words"} ·{" "}
          {q.speech.longPauses} detected pauses over two seconds
        </p>
      )}
      {q.speech?.repeatedPhrases?.length > 0 && (
        <p>
          Repeated phrases ·{" "}
          {q.speech.repeatedPhrases.map((p) => p.phrase + " (" + p.count + ")").join(" · ")}
        </p>
      )}
    </div>
  );
}
