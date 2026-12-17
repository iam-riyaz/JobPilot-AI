import { createContext, useContext, useState, type ReactNode } from "react";
export const stages = ["Saved", "Applied", "Interview", "Offer"] as const;
export type Stage = (typeof stages)[number];
export type Entry = {
  id: string;
  role: string;
  company: string;
  stage: Stage;
  day: number;
};
export const jobs = [
  {
    company: "Orbit",
    role: "Senior Product Designer",
    location: "San Francisco",
    mode: "Hybrid",
    pay: "$155k – $195k",
    focus:
      "Shape the onboarding experience for teams adopting a new collaboration platform.",
    skills: [
      "Product design",
      "Figma",
      "User research",
      "Design systems",
      "Prototyping",
      "Accessibility",
      "Usability testing",
      "SQL",
    ],
  },
  {
    company: "Forma",
    role: "Product Designer",
    location: "New York",
    mode: "Remote",
    pay: "$135k – $168k",
    focus:
      "Design tools that help creative teams publish work and gather feedback.",
    skills: [
      "Design systems",
      "Figma",
      "Prototyping",
      "User research",
      "Product design",
      "Motion design",
    ],
  },
  {
    company: "Layers",
    role: "Design Systems Lead",
    location: "Seattle",
    mode: "Remote",
    pay: "$160k – $200k",
    focus:
      "Build an accessible foundation for a growing suite of data products.",
    skills: [
      "Design systems",
      "Accessibility",
      "Figma",
      "Prototyping",
      "React",
    ],
  },
  {
    company: "Luma",
    role: "UX Designer",
    location: "Boston",
    mode: "On-site",
    pay: "$118k – $150k",
    focus:
      "Study how analysts interpret complex data and design clearer workflows.",
    skills: ["User research", "Figma", "Usability testing", "SQL"],
  },
  {
    company: "Mosaic",
    role: "Staff Product Designer",
    location: "Chicago",
    mode: "Hybrid",
    pay: "$172k – $210k",
    focus: "Lead product design for a mobile finance team.",
    skills: [
      "Product design",
      "Prototyping",
      "Native mobile design",
      "Motion design",
    ],
  },
];
export const facts = [
  {
    heading: "Product Designer · Northline",
    original:
      "Led product design for onboarding and ran user research with 12 customers.",
    edit: "Led onboarding design, drawing on research with 12 customers.",
    skills: ["Product design", "User research"],
  },
  {
    heading: "Design systems · Northline",
    original:
      "Created a Figma library of 48 reusable components with accessibility guidelines.",
    edit: "Built an accessible design system in Figma with 48 reusable components and usage guidelines.",
    skills: ["Figma", "Accessibility", "Design systems"],
  },
  {
    heading: "UX Designer · Fable Works",
    original:
      "Created interactive prototypes and conducted five usability testing sessions.",
    edit: "Tested interactive prototypes in five usability sessions.",
    skills: ["Prototyping", "Usability testing"],
  },
];
export const evidence = (skill: string) =>
  facts.find((f) => f.skills.includes(skill));
export const score = (job: (typeof jobs)[number]) =>
  Math.round((100 * job.skills.filter(evidence).length) / job.skills.length);
export const date = (day: number) =>
  new Date(2026, 4, day).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
const counts = [
  1, 2, 1, 0, 2, 3, 2, 1, 2, 3, 1, 2, 0, 2, 3, 4, 1, 2, 3, 2, 1, 0, 2, 3, 2, 4,
  3, 2, 4, 5,
];
const companies = [
  "Vertex",
  "Arcade",
  "Splineworks",
  "Helm",
  "Latticeway",
  "Alto",
  "Shift",
  "Index",
  "Relay",
  "Tidal",
  "Studio K",
  "Acorn",
  "Blink",
  "Cobalt",
  "Luminary",
];
function seed(): Entry[] {
  let n = 0;
  return counts
    .flatMap((count, i) =>
      Array.from({ length: count }, () => {
        const id = n++;
        return {
          id: String(id),
          company: companies[id % companies.length]!,
          role: jobs[Math.floor(id / companies.length) % jobs.length]!.role,
          stage:
            id % 19 === 0
              ? "Offer"
              : id % 5 === 2
                ? "Interview"
                : id % 4 === 1
                  ? "Saved"
                  : "Applied",
          day: i + 1,
        } as Entry;
      }),
    )
    .reverse();
}
function useRecords() {
  const [entries, set] = useState(seed);
  const [name, rename] = useState("Alex Morgan");
  const [accepted, accept] = useState<number[]>([]);
  return { entries, set, name, rename, accepted, accept };
}
const Data = createContext<ReturnType<typeof useRecords> | null>(null);
export function Workspace({ children }: { children: ReactNode }) {
  return <Data.Provider value={useRecords()}>{children}</Data.Provider>;
}
export function useDemo() {
  const data = useContext(Data);
  if (!data) throw Error("Demo data unavailable");
  return data;
}
