import { useId } from "react";
import {
  BriefcaseBusiness,
  MessagesSquare,
  Bookmark,
  Trophy,
  CalendarDays,
  ChevronDown,
} from "lucide-react";
import { type Entry, date } from "./model";
export function Range({
  days,
  set,
}: {
  days: number;
  set: (n: number) => void;
}) {
  return (
    <label className="period">
      <CalendarDays />
      <select
        aria-label="Reporting period"
        value={days}
        onChange={(e) => set(Number(e.target.value))}
      >
        {[30, 14, 7].map((n) => (
          <option key={n} value={n}>
            Last {n} days
          </option>
        ))}
      </select>
      <ChevronDown />
    </label>
  );
}
const groups = [
  ["Applications", BriefcaseBusiness, (e: Entry) => e.stage !== "Saved"],
  [
    "Interviews",
    MessagesSquare,
    (e: Entry) => e.stage === "Interview" || e.stage === "Offer",
  ],
  ["Offers", Trophy, (e: Entry) => e.stage === "Offer"],
  ["Saved jobs", Bookmark, (e: Entry) => e.stage === "Saved"],
] as const;
function series(rows: Entry[], days: number) {
  return Array.from(
    { length: days },
    (_, i) => rows.filter((r) => r.day === 31 - days + i).length,
  );
}
function curve(values: number[], max: number) {
  const step = 600 / (values.length - 1);
  const heights = values.map((n) => 156 - (n * 150) / max);
  const slope = (i: number) => {
    const left = heights[i]! - heights[i - 1]!;
    const right = heights[i + 1]! - heights[i]!;
    return left * right > 0 ? (left + right) / 6 : 0;
  };
  return values
    .map((n, i) => {
      const y = 156 - (n * 150) / max;
      const x = i * step;
      const point =
        i === 0
          ? "M0 " + y
          : `C${x - (step * 2) / 3} ${heights[i - 1]! + slope(i - 1)} ${x - step / 3} ${y - slope(i)} ${x} ${y}`;
      return point;
    })
    .join(" ");
}
function Plot({ values, mini = false }: { values: number[]; mini?: boolean }) {
  const id = useId();
  const max = mini
    ? Math.max(1, ...values)
    : Math.max(4, Math.ceil(Math.max(...values) / 4) * 4);
  const path = curve(values, max);
  return (
    <div className={mini ? "mini" : "plot"} aria-hidden="true">
      {!mini &&
        [0, 1, 2, 3, 4].map((n) => (
          <span key={n} style={{ bottom: (4 + 37.5 * n) / 1.6 + "%" }}>
            {(max * n) / 4}
          </span>
        ))}
      <svg viewBox="0 0 600 160" preserveAspectRatio="none">
        <defs>
          <linearGradient id={id} x2="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".24" />
            <stop offset="1" stopColor="currentColor" stopOpacity=".015" />
          </linearGradient>
        </defs>
        <path fill={"url(#" + id + ")"} d={path + " V160 H0 Z"} />
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth={mini ? 1.7 : 2.5}
          vectorEffect="non-scaling-stroke"
          d={path}
        />
      </svg>
    </div>
  );
}
export function Metrics({ rows, days }: { rows: Entry[]; days: number }) {
  return (
    <section aria-label="Summary" className="metrics">
      {groups.map(([name, Icon, filter], i) => {
        const data = rows.filter(filter);
        const values = series(data, days);
        return (
          <div className={"panel metric m" + i} key={name}>
            <div className="row">
              <Icon />
              {name}
            </div>
            <div className="between">
              <b>{data.length}</b>
              <Plot
                mini
                values={values.map((_, i) =>
                  values.slice(0, i + 1).reduce((a, b) => a + b, 0),
                )}
              />
            </div>
          </div>
        );
      })}
    </section>
  );
}
export function Activity({ rows, days }: { rows: Entry[]; days: number }) {
  const counts = series(rows.filter(groups[0][2]), days);
  const labels = [0, 1, 2, 3, 4, 5].map((n) =>
    date(31 - days + Math.round((n * (days - 1)) / 5)),
  );
  return (
    <section className="panel activity">
      <div className="between">
        <h2>Application activity</h2>
        <span className="legend">Applications</span>
      </div>
      <div
        role="img"
        aria-label={
          "Applications by date added. " +
          counts.map((v, i) => date(31 - days + i) + " " + v).join(", ")
        }
      >
        <Plot values={counts} />
        <div className="between axis">
          {labels.map((l) => (
            <span key={l}>{l}</span>
          ))}
        </div>
      </div>
    </section>
  );
}
