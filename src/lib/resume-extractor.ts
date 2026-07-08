/**
 * Client-side resume text extractor.
 * Supports: PDF (via pdfjs-dist), DOCX (via mammoth), TXT/plain.
 * All extraction happens in the browser — no file is sent to any server.
 */

export type ExtractResult =
  | { ok: true; text: string; fileType: string }
  | { ok: false; error: string };

export async function extractTextFromFile(file: File): Promise<ExtractResult> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const mime = file.type.toLowerCase();

  // ── TXT ──────────────────────────────────────────────────────────────────
  if (ext === "txt" || mime === "text/plain") {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ ok: true, text: reader.result as string, fileType: "txt" });
      reader.onerror = () => resolve({ ok: false, error: "Could not read the text file." });
      reader.readAsText(file);
    });
  }

  // ── DOCX ─────────────────────────────────────────────────────────────────
  if (
    ext === "docx" ||
    mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    try {
      const mammoth = await import("mammoth");
      const arrayBuffer = await file.arrayBuffer();
      const result = await mammoth.extractRawText({ arrayBuffer });
      if (!result.value.trim()) {
        return { ok: false, error: "The DOCX file appears to be empty or could not be read." };
      }
      return { ok: true, text: result.value, fileType: "docx" };
    } catch (err) {
      return {
        ok: false,
        error: `Could not read the DOCX file. ${err instanceof Error ? err.message : "Unknown error"}`,
      };
    }
  }

  // ── PDF ───────────────────────────────────────────────────────────────────
  if (ext === "pdf" || mime === "application/pdf") {
    try {
      const pdfjsLib = await import("pdfjs-dist");
      // Point worker to the bundled worker from pdfjs-dist
      pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/build/pdf.worker.mjs",
        import.meta.url,
      ).toString();

      const arrayBuffer = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      const textParts: string[] = [];

      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        const textItems = content.items
          .map((item) => {
            if (!("str" in item) || !item.str.trim()) return null;
            const transform = "transform" in item && Array.isArray(item.transform)
              ? item.transform
              : [0, 0, 0, 0, 0, 0];
            return {
              str: item.str,
              x: Number(transform[4] ?? 0),
              y: Number(transform[5] ?? 0),
            };
          })
          .filter((item): item is { str: string; x: number; y: number } => Boolean(item));
        const rows = new Map<number, Array<{ str: string; x: number }>>();

        for (const item of textItems) {
          const y = Math.round(item.y / 3) * 3;
          rows.set(y, [...(rows.get(y) ?? []), { str: item.str, x: item.x }]);
        }

        const pageText = Array.from(rows.entries())
          .sort(([a], [b]) => b - a)
          .map(([, row]) =>
            row
              .sort((a, b) => a.x - b.x)
              .map((item) => item.str)
              .join(" ")
              .replace(/\s+/g, " ")
              .trim(),
          )
          .filter(Boolean)
          .join("\n");
        textParts.push(pageText);
      }

      const text = textParts.join("\n").replace(/\s{3,}/g, "\n").trim();
      if (!text) {
        return {
          ok: false,
          error: "Could not extract text from this PDF. It may be a scanned image. Try converting to DOCX or TXT first.",
        };
      }
      return { ok: true, text, fileType: "pdf" };
    } catch (err) {
      return {
        ok: false,
        error: `Could not read the PDF. ${err instanceof Error ? err.message : "Unknown error"}`,
      };
    }
  }

  return {
    ok: false,
    error: `Unsupported file type ".${ext}". Please upload a PDF, DOCX, or TXT file.`,
  };
}
