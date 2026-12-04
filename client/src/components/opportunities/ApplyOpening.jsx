import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useLoad } from "./api";
import "../../pages/Opportunities.css";

export default function ApplyOpening() {
  const { board, id } = useParams();
  const [attempt, retry] = useState(0);
  const { data, error } = useLoad(
    "/" + encodeURIComponent(board) + "/" + encodeURIComponent(id) + "/application",
    attempt,
  );
  useEffect(() => {
    if (data?.url) window.location.replace(data.url);
  }, [data?.url]);
  return (
    <section className="op">
      <h1>Employer application</h1>
      {error ? (
        <>
          <p role="alert">{error}</p>
          <div className="op-row">
            <button onClick={() => retry((n) => n + 1)}>Try again</button>
            <Link to="/opportunities">Back to openings</Link>
          </div>
        </>
      ) : (
        <p role="status">
          {data ? "Opening the employer’s application…" : "Checking the employer’s current posting…"}
        </p>
      )}
    </section>
  );
}
