import { Link } from "react-router-dom";

const rows = [
  ["Profile match", j => j.match.percent == null ? "Insufficient data" : j.match.percent + "%"],
  ["Matching skills", j => j.match.matched.join(", ") || "None recorded"],
  ["Missing from profile", j => j.match.missing.join(", ") || "None identified"],
  ["Qualifications", j => j.qualifications],
  ["Experience", j => j.experience || j.level],
  ["Graduation years", j => j.graduationYears?.join(", ")],
  ["Location", j => j.location],
  ["Deadline", j => j.closesAt && new Date(j.closesAt).toLocaleDateString()],
  ["Authenticity", j => j.risk + " · " + (j.authenticity ?? "Unscored")],
  ["Board checked", j => j.checkedAt && new Date(j.checkedAt).toLocaleDateString()],
];
export default function ComparisonCard({ jobs }) {
  return <section className="fa-card fa-comparison"><table>
    <caption>Your selected openings</caption>
    <thead><tr><th scope="col">Opening</th>{jobs.map(j => <th scope="col" key={j.key}>{j.unavailable ? j.key : j.title + " · " + j.company}</th>)}</tr></thead>
    <tbody>{rows.map(([name, read]) => <tr key={name}><th scope="row">{name}</th>{jobs.map(j =>
      <td key={j.key}>{j.unavailable ? "Listing unavailable" : read(j) || "Not stated"}</td>)}</tr>)}
      <tr><th scope="row">Application</th>{jobs.map(j => <td key={j.key}>{j.apply === "/opportunities/apply/" + j.key
        ? <Link to={j.apply} target="_blank" rel="noopener">Employer application</Link> : "Unavailable"}</td>)}</tr>
    </tbody>
  </table></section>;
}
