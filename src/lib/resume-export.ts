/**
 * Resume export utilities.
 * Supports: DOCX (via docx library), LaTeX source, Print-to-PDF (browser).
 */

import {
  Document, Packer, Paragraph, TextRun, HeadingLevel,
  AlignmentType, BorderStyle, Table, TableRow, TableCell,
  WidthType, ShadingType,
} from "docx";

type ResumeData = {
  name: string;
  email?: string;
  phone?: string;
  location?: string;
  linkedin?: string;
  github?: string;
  education?: string;
  graduationYear?: string;
  skills: string[];
  summary: string;
  projectBullets: string[];
  internships: Array<{
    company: string;
    role: string;
    duration: string;
    description: string;
  }>;
};

// ── DOCX Export ───────────────────────────────────────────────────────────────

export async function downloadDocx(data: ResumeData, slug: string): Promise<void> {
  const contactLine = [data.email, data.phone, data.location, data.linkedin, data.github]
    .filter(Boolean)
    .join(" | ");

  const divider = new Paragraph({
    border: { bottom: { color: "CCCCCC", space: 1, style: BorderStyle.SINGLE, size: 6 } },
    spacing: { after: 0 },
    text: "",
  });

  const sectionHeading = (text: string) =>
    new Paragraph({
      text: text.toUpperCase(),
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 280, after: 80 },
      border: { bottom: { color: "222222", space: 1, style: BorderStyle.SINGLE, size: 4 } },
    });

  const bullet = (text: string) =>
    new Paragraph({
      text,
      bullet: { level: 0 },
      spacing: { after: 60 },
    });

  const doc = new Document({
    styles: {
      paragraphStyles: [
        {
          id: "Normal",
          name: "Normal",
          run: { font: "Calibri", size: 22 },
        },
        {
          id: "Heading2",
          name: "Heading 2",
          run: { font: "Calibri", size: 24, bold: true, color: "111111" },
          paragraph: { spacing: { before: 200 } },
          basedOn: "Normal",
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            margin: { top: 720, bottom: 720, left: 900, right: 900 },
          },
        },
        children: [
          // Name
          new Paragraph({
            children: [new TextRun({ text: data.name, bold: true, size: 36, font: "Calibri" })],
            alignment: AlignmentType.CENTER,
            spacing: { after: 60 },
          }),
          // Contact
          new Paragraph({
            children: [new TextRun({ text: contactLine, size: 18, color: "555555", font: "Calibri" })],
            alignment: AlignmentType.CENTER,
            spacing: { after: 160 },
          }),
          divider,

          // Summary
          sectionHeading("Professional Summary"),
          new Paragraph({ text: data.summary, spacing: { after: 160 } }),

          // Education
          ...(data.education
            ? [
                sectionHeading("Education"),
                new Paragraph({
                  children: [new TextRun({ text: data.education, bold: true })],
                  spacing: { after: 40 },
                }),
                ...(data.graduationYear
                  ? [new Paragraph({ text: `Graduation: ${data.graduationYear}`, spacing: { after: 160 } })]
                  : []),
              ]
            : []),

          // Skills
          ...(data.skills.length > 0
            ? [
                sectionHeading("Skills"),
                new Paragraph({
                  text: data.skills.join(" · "),
                  spacing: { after: 160 },
                }),
              ]
            : []),

          // Projects
          ...(data.projectBullets.length > 0
            ? [
                sectionHeading("Projects"),
                ...data.projectBullets.map((b) => bullet(b.replace(/^[•\-]\s*/, ""))),
                new Paragraph({ text: "", spacing: { after: 80 } }),
              ]
            : []),

          // Experience
          ...(data.internships.length > 0
            ? [
                sectionHeading("Internships / Experience"),
                ...data.internships.flatMap((intern) => [
                  new Paragraph({
                    children: [
                      new TextRun({ text: intern.role, bold: true }),
                      new TextRun({ text: `  |  ${intern.company}`, color: "555555" }),
                      new TextRun({ text: `  |  ${intern.duration}`, color: "888888", italics: true }),
                    ],
                    spacing: { before: 120, after: 40 },
                  }),
                  new Paragraph({ text: intern.description, spacing: { after: 100 } }),
                ]),
              ]
            : []),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, `${slug}-resume.docx`, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
}

// ── LaTeX Export ──────────────────────────────────────────────────────────────

export function downloadLatex(data: ResumeData, slug: string): void {
  const escape = (s: string) =>
    s.replace(/&/g, "\\&").replace(/%/g, "\\%").replace(/_/g, "\\_").replace(/#/g, "\\#")
     .replace(/\$/g, "\\$").replace(/\{/g, "\\{").replace(/\}/g, "\\}").replace(/~/g, "\\textasciitilde{}");

  const contactParts = [data.email, data.phone, data.location].filter((x): x is string => Boolean(x)).map(escape);
  const links = [data.linkedin, data.github].filter((x): x is string => Boolean(x)).map(escape);

  const latex = `\\documentclass[11pt,a4paper]{article}
\\usepackage[margin=1in]{geometry}
\\usepackage{hyperref}
\\usepackage{enumitem}
\\usepackage{titlesec}
\\usepackage{parskip}

\\hypersetup{colorlinks=true, urlcolor=blue}
\\titleformat{\\section}{\\large\\bfseries}{}{0em}{}[\\titlerule]
\\setlist[itemize]{noitemsep, topsep=2pt, leftmargin=*}
\\pagestyle{empty}

\\begin{document}

% ── HEADER ──────────────────────────────────────────────────────────────────
\\begin{center}
  {\\LARGE \\textbf{${escape(data.name)}}}\\\\[4pt]
  ${contactParts.join(" $|$ ")}${links.length > 0 ? ` $|$ ${links.join(" $|$ ")}` : ""}
\\end{center}

% ── SUMMARY ─────────────────────────────────────────────────────────────────
\\section*{Professional Summary}
${escape(data.summary)}

${data.education ? `% ── EDUCATION ───────────────────────────────────────────────────────────────
\\section*{Education}
\\textbf{${escape(data.education)}}${data.graduationYear ? ` \\hfill ${escape(data.graduationYear)}` : ""}
` : ""}
${data.skills.length > 0 ? `% ── SKILLS ─────────────────────────────────────────────────────────────────
\\section*{Skills}
${data.skills.map(escape).join(" $\\cdot$ ")}
` : ""}
${data.projectBullets.length > 0 ? `% ── PROJECTS ───────────────────────────────────────────────────────────────
\\section*{Projects}
\\begin{itemize}
${data.projectBullets.map((b) => `  \\item ${escape(b.replace(/^[•\-]\s*/, ""))}`).join("\n")}
\\end{itemize}
` : ""}
${data.internships.length > 0 ? `% ── EXPERIENCE ─────────────────────────────────────────────────────────────
\\section*{Internships / Experience}
${data.internships.map((i) => `\\textbf{${escape(i.role)}} $|$ ${escape(i.company)} \\hfill \\textit{${escape(i.duration)}}\\\\
${escape(i.description)}\n`).join("\n")}
` : ""}
\\end{document}
`;

  const blob = new Blob([latex], { type: "text/plain" });
  triggerDownload(blob, `${slug}-resume.tex`, "text/plain");
}

// ── Print / PDF ───────────────────────────────────────────────────────────────

export function printResumeToPDF(data: ResumeData): void {
  const contactLine = [data.email, data.phone, data.location, data.linkedin, data.github]
    .filter(Boolean)
    .join(" &nbsp;&bull;&nbsp; ");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${data.name} — Resume</title>
<style>
  body { font-family: 'Calibri', Georgia, serif; font-size: 11pt; color: #111; margin: 0.9in; line-height: 1.4; }
  h1 { font-size: 22pt; margin: 0 0 4px; text-align: center; }
  .contact { text-align: center; color: #555; font-size: 9.5pt; margin-bottom: 14px; }
  h2 { font-size: 11.5pt; text-transform: uppercase; letter-spacing: 0.06em; border-bottom: 1.5px solid #222; padding-bottom: 2px; margin: 16px 0 6px; }
  p { margin: 0 0 8px; }
  ul { margin: 0 0 8px; padding-left: 18px; }
  li { margin-bottom: 3px; }
  .exp-header { font-weight: bold; margin-bottom: 2px; }
  .exp-sub { color: #555; font-size: 9.5pt; }
  @media print { body { margin: 0.7in; } }
</style>
</head>
<body>
<h1>${data.name}</h1>
<div class="contact">${contactLine}</div>
<h2>Professional Summary</h2>
<p>${data.summary}</p>
${data.education ? `<h2>Education</h2><p><strong>${data.education}</strong>${data.graduationYear ? ` &mdash; ${data.graduationYear}` : ""}</p>` : ""}
${data.skills.length > 0 ? `<h2>Skills</h2><p>${data.skills.join(" &bull; ")}</p>` : ""}
${data.projectBullets.length > 0 ? `<h2>Projects</h2><ul>${data.projectBullets.map((b) => `<li>${b.replace(/^[•\-]\s*/, "")}</li>`).join("")}</ul>` : ""}
${data.internships.length > 0 ? `<h2>Internships / Experience</h2>${data.internships.map((i) => `<div class="exp-header">${i.role} &mdash; ${i.company} <span class="exp-sub">(${i.duration})</span></div><p>${i.description}</p>`).join("")}` : ""}
</body>
</html>`;

  const w = window.open("", "_blank");
  if (!w) return;
  w.document.write(html);
  w.document.close();
  w.onload = () => { w.print(); };
}

// ── Helper ────────────────────────────────────────────────────────────────────

function triggerDownload(blob: Blob, filename: string, type: string): void {
  const url = URL.createObjectURL(new Blob([blob], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
