import { Link, useLocation } from "react-router";
import {
  BriefcaseBusiness,
  FileText,
  Sparkles,
  Kanban,
  ArrowRight,
} from "lucide-react";
const pages: Record<string, [string, string, string[][]]> = {
  "/features": [
    "Product features",
    "Explore the tools in a workspace with sample data.",
    [
      [
        "Job discovery",
        "Filter roles by location and review the evidence behind each sample match.",
        "jobs",
      ],
      [
        "Resume workspace",
        "Compare your experience with job requirements and review suggested changes line by line.",
        "resume",
      ],
      [
        "Career copilot",
        "Browse example questions and practice talking through your work.",
        "copilot",
      ],
      [
        "Application tracker",
        "Move a role through the hiring process and see the pipeline update.",
        "tracker",
      ],
    ],
  ],
  "/how-it-works": [
    "How it works",
    "Try a complete job search with a fictional profile.",
    [
      [
        "01   Review the resume",
        "Start with Alex’s work experience and check the skills used for matching.",
        "resume",
      ],
      [
        "02   Choose a role",
        "Review the requirements and see which ones have supporting evidence.",
        "jobs",
      ],
      [
        "03   Prepare your application",
        "Choose which sample edits to keep, then rehearse an interview question.",
        "tailoring",
      ],
      [
        "04   Follow your progress",
        "Update a stage and check the effect on your dashboard.",
        "tracker",
      ],
    ],
  ],
  "/privacy": [
    "Privacy policy",
    "Scope of this UI preview",
    [
      [
        "Demo information",
        "The workspace uses fictional records. Edits stay in memory and reset when you reload. Keep personal and confidential details out of the demo.",
      ],
      [
        "Files and accounts",
        "Demo files stay local. Account uploads are stored in private database records until account deletion. We store password hashes and session records. Resend processes verification and recovery mail. Google sign-in shares your verified email and account identifier. Security events remain for 90 days.",
      ],
      [
        "Browser and service data",
        "Your theme preference stays in local storage until you clear site data. The status page requests service availability. The API logs request identifiers, method, status and timing.",
      ],
    ],
  ],
  "/terms": [
    "Terms of use",
    "Terms for exploring this product preview",
    [
      [
        "Preview access",
        "Use the demo for evaluation with fictional information only. Do not attempt to disrupt service or access another person’s data.",
      ],
      [
        "Sample results",
        "All sample job listings, scores and coaching examples are illustrative. They do not represent open positions, hiring decisions or employment advice.",
      ],
      [
        "Availability",
        "The preview may change or become unavailable. Changes to the workspace are temporary. No applications are submitted to employers.",
      ],
    ],
  ],
};

const icons = [BriefcaseBusiness, FileText, Sparkles, Kanban];
export default function Info() {
  const { pathname } = useLocation();
  const [title, intro, rows] = pages[pathname]!;
  const steps = pathname === "/how-it-works";
  const features = pathname === "/features";
  return (
    <article
      className={"article " + (features ? "features" : steps ? "steps" : "")}
    >
      <h1>{title}</h1>
      <p>{intro}</p>
      <div>
        {rows.map(([heading, body, path], i) => {
          const Icon = icons[i]!;
          return (
            <section key={heading}>
              {steps && <span className="step">{i + 1}</span>}
              {features && <Icon />}
              <div>
                <h2>{steps ? heading?.slice(5) : heading}</h2>
                <p>{body}</p>
                {path && (
                  <Link
                    className="textlink row"
                    to={"/demo/" + path}
                    aria-label={"Try in demo — " + heading}
                  >
                    Try in demo <ArrowRight />
                  </Link>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </article>
  );
}
