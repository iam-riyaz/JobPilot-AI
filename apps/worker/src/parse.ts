import { unzipSync, strFromU8 } from "fflate";
import { SaxesParser } from "saxes";
import { readFileSync } from "node:fs";
const fail = (message: string): never => {
  throw Error(message);
};
function docx(bytes: Uint8Array) {
  let count = 0,
    total = 0;
  const files = unzipSync(bytes, {
    filter: (f) => {
      if (
        ++count > 500 ||
        (total += f.originalSize) > 20000000 ||
        /vbaProject|embeddings\/|\.\.\//i.test(f.name)
      )
        fail("unsafe");
      return [
        "word/document.xml",
        "docProps/app.xml",
        "[Content_Types].xml",
      ].includes(f.name);
    },
  });
  const file = files["word/document.xml"];
  if (!file || !files["[Content_Types].xml"] || file.length > 4000000)
    throw Error("malformed");
  const pages = Number(
    strFromU8(files["docProps/app.xml"] ?? new Uint8Array()).match(
      /<Pages>(\d+)/,
    )?.[1] ?? 1,
  );
  let text = "",
    capture = false,
    breaks = 0,
    rendered = 0;
  const parser = new SaxesParser({ xmlns: true });
  parser.on("doctype", () => fail("unsafe"));
  parser.on("opentag", (node) => {
    if (node.local === "t") capture = true;
    if (node.local === "lastRenderedPageBreak") rendered++;
    if (node.local === "br" || node.local === "pageBreakBefore") {
      text += "\n";
      if (
        node.local === "pageBreakBefore" ||
        node.attributes["w:type"]?.value === "page"
      )
        breaks++;
    }
    if (node.local === "tab") text += " ";
  });
  parser.on("text", (value) => {
    if (capture) text += value;
  });
  parser.on("closetag", (node) => {
    if (node.local === "t") capture = false;
    if (node.local === "p") text += "\n";
  });
  parser.write(strFromU8(file)).close();
  if (Math.max(pages, breaks + 1, rendered + 1) > 20) fail("pages");
  return text;
}
async function pdf(bytes: Uint8Array) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await getDocument({
    data: bytes,
    stopAtErrors: true,
    verbosity: 0,
    useSystemFonts: false,
  }).promise;
  if (doc.numPages > 20) fail("pages");
  let text = "";
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    for (const part of content.items)
      if ("str" in part) {
        text += part.str + (part.hasEOL ? "\n" : " ");
        if (text.length > 48000) fail("limit");
      }
    text += "\n";
    page.cleanup();
  }
  return text;
}
try {
  const bytes = new Uint8Array(readFileSync(0));
  const ext = process.argv[2];
  const raw =
    ext === "pdf"
      ? await pdf(bytes)
      : ext === "docx"
        ? docx(bytes)
        : new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const lines = raw
    .normalize("NFKC")
    .replace(/[\u200B-\u200F\u202A-\u202E]/g, "")
    .split(/[\r\n]+/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (
    lines.length > 500 ||
    lines.join("\n").length > 24000 ||
    lines.some((l) => l.length > 800)
  )
    fail("limit");
  if (
    (lines.join("").match(/\p{L}/gu)?.length ?? 0) >= 20 &&
    !raw.includes("\u0000")
  )
    process.stdout.write(JSON.stringify({ lines }));
  else fail("unreadable");
} catch (e) {
  const code = e instanceof Error ? e.message : "";
  process.stdout.write(
    JSON.stringify({
      error: ["pages", "limit", "unreadable", "unsafe"].includes(code)
        ? code
        : "malformed",
    }),
  );
}
