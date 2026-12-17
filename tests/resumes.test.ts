import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { zipSync, strToU8 } from "fflate";
import { extract } from "../apps/worker/dist/extract.js";
import { grounded, profile } from "../packages/contracts/dist/index.js";
const sample = "Synthetic developer with React and SQL experience";
function docx(text: string, pages = 1) {
  return Buffer.from(
    zipSync({
      "[Content_Types].xml": strToU8(
        '<Types><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
      ),
      "word/document.xml": strToU8(
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>' +
          text +
          "</w:t></w:r></w:p></w:body></w:document>",
      ),
      "docProps/app.xml": strToU8(
        "<Properties><Pages>" + pages + "</Pages></Properties>",
      ),
    }),
  );
}
async function pdf(text: string, pages = 1) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage().drawText(text);
  return Buffer.from(await doc.save());
}
await test("synthetic PDF and DOCX extraction, normalization and bounds", async () => {
  for (let i = 0; i < 10; i++) {
    const text = sample + " " + i;
    assert.deepEqual(await extract(docx(text), "docx"), [text]);
    assert.deepEqual(await extract(await pdf(text), "pdf"), [text]);
  }
  await assert.rejects(extract(await pdf(""), "pdf"), /unreadable/);
  await assert.rejects(extract(await pdf(sample, 21), "pdf"), /pages/);
  await assert.rejects(extract(docx(sample, 21), "docx"), /pages/);
  await assert.rejects(
    extract(Buffer.from("%PDF-1.7\n%%EOF"), "pdf"),
    /malformed/,
  );
  await assert.rejects(extract(Buffer.from("invalid"), "docx"), /malformed/);
  await assert.rejects(extract(Buffer.alloc(5242881), "txt"), /limit/);
  await assert.rejects(extract(Buffer.from("x".repeat(24001)), "txt"), /limit/);
  assert.equal(
    grounded([{ line: 1, quote: "Kubernetes", category: "skills" }], [sample]),
    false,
  );
  assert.equal(
    profile.safeParse({ claims: [{ category: "unknown" }] }).success,
    false,
  );
});
