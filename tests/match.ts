import { test } from "node:test";
import assert from "node:assert/strict";
import {
  score,
  defaults,
  skills,
  draft,
  cosine,
  requirements,
  type Input,
} from "../packages/contracts/dist/index.js";
import { pdf, word } from "../apps/web/src/match/export.ts";
import { extract } from "../apps/worker/dist/extract.js";
const input: Input = {
  job: {
    title: "Web engineer",
    company: "Example",
    description: "Required: React, Node.js\nPreferred: JavaScript",
    employment: "full-time",
    mode: "remote",
    location: "Berlin",
    years: 4,
  },
  lines: [
    "Skills",
    "ReactJS and NodeJS",
    "JS",
    "Experience",
    "4 years of experience",
  ],
  claims: [],
  confirmed: [2, 3, 5],
  similarity: 1,
};
await test("fixed score, recomputed weights and explicit unknowns", () => {
  const r = score(input);
  assert.deepEqual(score(input), r);
  assert.equal(r.overall, 100);
  assert.deepEqual(r.matched, ["React", "Node.js", "JavaScript"]);
  assert.equal(score({ ...input, confirmed: [] }).overall, 30);
  assert.equal(score({ ...input, confirmed: [2] }).overall, 65);
  assert.equal(
    score({ ...input, lines: [], confirmed: [], similarity: 0 }).overall,
    0,
  );
  const { similarity, ...local } = input;
  assert.equal(similarity, 1);
  assert.equal(score(local).breakdown[0]?.effective, 35 / 80);
  assert.equal(
    score({
      ...local,
      job: { ...input.job, description: "No experience", years: 0 },
    }).overall,
    null,
  );
  assert.throws(() =>
    score({ ...input, weights: { ...defaults, required: -1 } }),
  );
  assert.throws(() =>
    score({ ...input, weights: { ...defaults, required: 36 } }),
  );
  assert.throws(() => score({ ...input, similarity: 1.1 }));
});
await test("thirty duration cases reproduce a capped linear rubric", () => {
  for (let years = 1; years <= 30; years++) {
    const r = score({
      ...input,
      job: { ...input.job, years: 20 },
      lines: [years + " years of experience"],
      confirmed: [1],
      weights: {
        required: 0,
        experience: 100,
        semantic: 0,
        preferred: 0,
        structure: 0,
      },
    });
    assert.equal(r.overall, Math.min(100, 5 * years));
    assert.equal(r.experience.line, 1);
  }
});
await test("aliases, alternatives, negation, partial support and unrelated data", () => {
  assert.deepEqual(
    skills("JavaScript MySQL React Native").map((v) => v.skill),
    ["React Native", "JavaScript", "MySQL"],
  );
  assert.deepEqual(skills("No Java experience"), []);
  assert.equal(requirements("Required: Java or Python").length, 0);
  const r = score({
    ...input,
    lines: ["Learning React", "No Node.js"],
    confirmed: [1, 2],
  });
  assert.deepEqual(r.partial, ["React"]);
  assert.deepEqual(r.missing, ["Node.js", "JavaScript"]);
  assert.equal(r.breakdown[0]?.value, 0.25);
  assert.equal(
    score({
      ...input,
      lines: [...input.lines, "Gender: female", "Age 47", "test@example.org"],
    }).overall,
    100,
  );
  assert.equal(
    score({ ...input, lines: ["5 years of Node.js"], confirmed: [1] })
      .experience.years,
    null,
  );
});
await test("draft refuses fabricated and unconfirmed skills, preserves the source", () => {
  const r = score({ ...input, confirmed: [2] });
  const output = draft(input.job, input.lines, r, [
    "React",
    "JavaScript",
    "CEO",
    "100%",
  ]);
  assert.equal(output.highlight, "Relevant qualifications: React");
  assert.deepEqual(output.resume.slice(2), input.lines);
  assert.doesNotMatch(output.letter.join(" "), /CEO|100%|JavaScript/);
  assert.equal(draft(input.job, input.lines, r, ["CEO"]).letter.length, 0);
});
await test("semantic vectors require valid dimensions and norms", () => {
  assert.throws(() => cosine([], []));
  assert.throws(() => cosine(Array(768).fill(0), Array(768).fill(1)));
  assert.ok(cosine(Array(768).fill(1), Array(768).fill(1)) > 0.999);
});
await test("machine-readable PDF and DOCX round trip through the resume parser", async () => {
  const lines = [
    "Synthetic candidate with React & SQL skills",
    "Experience",
    "Developed internal dashboards for Example.",
  ];
  for (const ext of ["pdf", "docx"]) {
    const text = await extract(
      ext === "pdf" ? await pdf(lines) : word(lines),
      ext,
    );
    assert.match(JSON.stringify(text), /React & SQL/);
  }
});
