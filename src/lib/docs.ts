"use client";

// Textextraktion aus hochgeladenen Dokumenten – vollständig im Browser.
// PDF über pdf.js, DOCX über mammoth, TXT direkt.

import { BASE_PATH } from "./repo";

export const ACCEPT = ".pdf,.docx,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

async function pdfText(file: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = `${BASE_PATH}/pdf.worker.min.mjs`;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    // Zeilen anhand der y-Koordinate rekonstruieren.
    const rows = new Map<number, { x: number; s: string }[]>();
    for (const item of content.items) {
      if (!("str" in item) || !item.str) continue;
      const y = Math.round(item.transform[5] / 3) * 3;
      (rows.get(y) ?? rows.set(y, []).get(y)!).push({ x: item.transform[4], s: item.str });
    }
    pages.push([...rows.entries()].sort((a, b) => b[0] - a[0]).map(([, parts]) => parts.sort((a, b) => a.x - b.x).map((p) => p.s).join(" ").replace(/\s+/g, " ").trim()).join("\n"));
  }
  return pages.join("\n\n");
}

async function docxText(file: File): Promise<string> {
  const mammoth = await import("mammoth");
  const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return value;
}

export async function extractText(file: File): Promise<string> {
  if (file.size > MAX_FILE_BYTES) throw new Error("Datei ist grösser als 10 MB.");
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf") || file.type === "application/pdf") {
    const t = await pdfText(file);
    if (t.replace(/\s/g, "").length < 40) throw new Error("Das PDF enthält keinen auslesbaren Text (vermutlich ein Scan). Bitte ein Text-PDF, DOCX oder TXT hochladen.");
    return t;
  }
  if (name.endsWith(".docx")) return docxText(file);
  if (name.endsWith(".txt") || file.type.startsWith("text/")) return file.text();
  throw new Error("Nicht unterstütztes Format. Erlaubt sind PDF, DOCX und TXT.");
}
