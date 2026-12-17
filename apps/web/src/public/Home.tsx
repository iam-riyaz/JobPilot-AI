import { ArrowRight, Play } from "lucide-react";
import { Link } from "react-router";
import { useUI } from "../shared/ui";
function Sky() {
  return (
    <svg
      aria-hidden="true"
      className="sky"
      viewBox="0 0 1440 780"
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id="fold" x2=".7" y2="1">
          <stop stopColor="#89bbff" />
          <stop offset="1" stopColor="#2866ff" />
        </linearGradient>
        <linearGradient id="wing" x2=".9" y2=".35">
          <stop stopColor="#1643e6" />
          <stop offset="1" stopColor="#488bff" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="currentColor" strokeWidth=".8" opacity=".33">
        {Array.from({ length: 38 }, (_, i) => (
          <path
            key={i}
            d={`M-20 ${196 + i * 10} C 180 ${201 + i * 4} 270 ${512 + i * 3} 580 ${445 + i * 5} S 980 ${410 + i * 9} 1210 ${364 + i * 5} S 1400 ${234 + i * 6} 1490 ${263 + i * 9}`}
          />
        ))}
      </g>
      <g
        fill="none"
        stroke="currentColor"
        strokeDasharray="5 7"
        strokeLinecap="round"
        strokeWidth="1.7"
      >
        <path d="M-10 157C100 116 242 169 208 245C177 310 98 211 195 204S320 380 390 501" />
        <path d="M889 522C1080 326 1177 231 1133 206C1088 180 1066 289 1198 174" />
      </g>
      <g transform="translate(1180 100) rotate(-9 60 54)">
        <path fill="url(#fold)" d="M0 35 132 0 45 58Z" />
        <path fill="#1134b5" d="m45 58 87-58-80 95Z" />
        <path fill="#749efa" d="m52 95 12-32 68-63Z" />
        <path fill="url(#wing)" d="M60 63 132 0 101 100Z" />
      </g>
    </svg>
  );
}
export default function Home() {
  const dark = useUI((s) => s.dark);
  return (
    <section className="landing">
      <Sky />
      <div className="hero">
        <h1>
          Your job search, <span>simplified.</span>
        </h1>
        <p>
          Find the right jobs, tailor your resume, and track every application
          with your AI-powered career copilot.
        </p>
        <div className="actions">
          <Link className="btn primary" to="/register">
            Get started <ArrowRight />
          </Link>
          <Link className="btn" to="/demo">
            <Play size={16} />
            Explore demo
          </Link>
        </div>
      </div>
      <Link
        to="/demo"
        className="preview"
        aria-label="Explore the interactive demo with sample data"
      >
        <picture>
          <source
            media="(max-width: 620px)"
            srcSet={"/mobile" + (dark ? "-dark" : "") + ".webp"}
          />
          <img
            width="1280"
            height="800"
            alt="Demo dashboard with sample applications and job matches"
            src={"/dashboard" + (dark ? "-dark" : "") + ".webp"}
          />
        </picture>
      </Link>
    </section>
  );
}
