import { zipSync, strToU8 } from "fflate";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

function escape(text: string) {
  return text.replace(/[&<>]/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : "&gt;",
  );
}
export function word(lines: string[]) {
  const body = lines
    .map(
      (line) =>
        '<w:p><w:pPr><w:spacing w:after="130"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">' +
        escape(line) +
        "</w:t></w:r></w:p>",
    )
    .join("");
  return zipSync({
    "[Content_Types].xml": strToU8(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    ),
    "_rels/.rels": strToU8(
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    ),
    "word/document.xml": strToU8(
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
        body +
        '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>',
    ),
  });
}
export async function pdf(lines: string[]) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  let page = doc.addPage([595, 842]),
    y = 778;
  const draw = (text: string) => {
    if (y < 60) {
      page = doc.addPage([595, 842]);
      y = 778;
    }
    page.drawText(text, {
      x: 54,
      y,
      font,
      size: 11,
      color: rgb(0.09, 0.13, 0.21),
    });
    y -= 16;
  };
  for (const line of lines) {
    let text = "";
    for (const token of line.replaceAll("\t", " ").split(/(\s+)/)) {
      if (font.widthOfTextAtSize(text + token, 11) > 485 && text) {
        draw(text.trimEnd());
        text = "";
      }
      for (const c of token) {
        if (font.widthOfTextAtSize(text + c, 11) > 485) {
          draw(text);
          text = "";
        }
        text += c;
      }
    }
    draw(text);
    y -= 4;
  }
  return doc.save();
}
export async function download(
  lines: string[],
  title: string,
  format: "pdf" | "docx",
) {
  const bytes = format === "pdf" ? await pdf(lines) : word(lines);
  const url = URL.createObjectURL(
    new Blob([new Uint8Array(bytes)], {
      type:
        format === "pdf"
          ? "application/pdf"
          : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = title + "." + format;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
