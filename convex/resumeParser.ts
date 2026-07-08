"use node";

import { createHash } from "node:crypto";
import { v } from "convex/values";
import { action, type ActionCtx } from "./_generated/server";
import {
  AIGuardError,
  aiRequiresManualConfirmation,
  callAIJson,
  getAIMaxInputChars,
  getConfiguredAIProvider,
  type AIProviderName,
} from "./ai";

type ParsedProfile = {
  name: string;
  email: string;
  phone: string;
  location: string;
  education: string;
  graduationYear: string;
  skills: string[];
  projects: Array<{
    name: string;
    description: string;
    techStack: string;
    link: string;
  }>;
  internships: Array<{
    company: string;
    role: string;
    duration: string;
    description: string;
  }>;
  linkedin: string;
  github: string;
  portfolio: string;
  confidence: "high" | "medium" | "low";
  warnings: string[];
  parserMode: "ai" | "standard";
  provider: AIProviderName | "standard";
  model?: string;
  cacheHit?: boolean;
  aiStatus?: "standard_only" | "used" | "cached" | "unavailable" | "disabled" | "limit_reached" | "monthly_limit_reached" | "failed";
  message?: string;
};

type Project = ParsedProfile["projects"][number];
type Internship = ParsedProfile["internships"][number];

type SkillExtraction = {
  coreSkills: string[];
  detectedKeywords: string[];
  profileSkills: string[];
};

const ALL_SECTION_HEADINGS = [
  "summary",
  "profile",
  "objective",
  "education",
  "skills",
  "technical skills",
  "technologies",
  "projects",
  "project experience",
  "academic projects",
  "personal projects",
  "experience",
  "work experience",
  "professional experience",
  "internship",
  "internships",
  "certification",
  "certifications",
  "certificates",
  "achievements",
  "awards",
  "publications",
  "positions of responsibility",
  "leadership",
  "leadership & certification",
  "leadership & certifications",
  "leadership and certification",
  "leadership and certifications",
  "extracurricular",
  "extra curricular",
  "extra-curricular",
  "contact",
];

const SKILL_KEYWORDS = [
  "JavaScript",
  "TypeScript",
  "Python",
  "Java",
  "C",
  "C++",
  "C#",
  "React",
  "Next.js",
  "Node.js",
  "Express.js",
  "HTML",
  "CSS",
  "Tailwind CSS",
  "Bootstrap",
  "Redux",
  "Zustand",
  "Vite",
  "Git",
  "GitHub",
  "Prisma",
  "Convex",
  "Firebase",
  "Supabase",
  "MongoDB",
  "PostgreSQL",
  "MySQL",
  "SQLite",
  "SQL",
  "Redis",
  "REST API",
  "GraphQL",
  "Docker",
  "Kubernetes",
  "AWS",
  "Azure",
  "GCP",
  "Linux",
  "Bash",
  "PowerShell",
  "Vercel",
  "Netlify",
  "Figma",
  "UI/UX",
  "Responsive Design",
  "Data Structures",
  "Algorithms",
  "OOP",
  "Machine Learning",
  "Pandas",
  "NumPy",
  "TensorFlow",
  "PyTorch",
  "Scikit-learn",
  "Excel",
  "Power BI",
  "Tableau",
  "Agile",
  "Scrum",
  "Jira",
  "Postman",
  "Stripe",
  "Clerk",
  "Auth.js",
  "NextAuth",
  "tRPC",
  "WebSockets",
  "Socket.io",
  "Mongoose",
  "MERN",
  "REST",
];

const ENTRY_VERBS = [
  "used",
  "built",
  "created",
  "developed",
  "implemented",
  "managed",
  "worked",
  "led",
  "designed",
  "deployed",
  "integrated",
  "optimized",
  "configured",
  "analyzed",
  "collaborated",
  "responsible",
];

const AI_RESUME_SYSTEM_PROMPT = `You are a resume parser for ApplyPilot, a job application tool.

Extract structured information from the resume text provided. Return ONLY a valid JSON object.

Rules:
- NEVER invent or guess information that is not in the resume.
- If a field is not present or unclear, return an empty string or empty array.
- For skills: extract all mentioned technologies, tools, programming languages, frameworks, and soft skills.
- For projects: only extract clearly described projects (not job responsibilities).
- Do not treat leadership, certifications, achievements, awards, or positions of responsibility as projects.
- For internships/experience: extract all work experience, internships, part-time roles.
- Experience must only include actual internship, employment, freelance, or work experience entries.
- Skills must come from the resume text. Do not infer or add skills that are not present.
- For graduation year: extract the year (e.g. "2025"). If range given, use the later year.
- For location: extract city/state if clearly mentioned.
- Set confidence: "high" if most fields found, "medium" if some, "low" if very little extracted.
- Add warnings if important fields are missing or uncertain.
- Preserve real project names exactly as written when possible.
- Preserve real company and internship names exactly.
- Do not treat coursework as internship unless explicitly shown as internship or work experience.

Return this exact JSON schema:
{
  "name": string,
  "email": string,
  "phone": string,
  "location": string,
  "education": string (degree + college on one line, e.g. "B.Tech Computer Science, VIT University"),
  "graduationYear": string (4-digit year only),
  "skills": string[] (individual skill strings),
  "projects": [{
    "name": string,
    "tech": string[] (technologies shown for this project),
    "bullets": string[] (real resume bullets/details for this project),
    "description": string (1-2 sentences of what it does, using only resume facts),
    "techStack": string (comma-separated technologies, optional compatibility field),
    "link": string (GitHub/demo URL if present, else "")
  }],
  "internships": [{
    "company": string,
    "title": string,
    "role": string (same as title, optional compatibility field),
    "dates": string,
    "duration": string (same as dates, optional compatibility field),
    "description": string (1-2 sentences of what they did),
    "bullets": string[] (real resume bullets/details for this experience)
  }],
  "linkedin": string (full URL or empty),
  "github": string (full URL or username, or empty),
  "portfolio": string (portfolio URL if present, else empty),
  "confidence": "high" | "medium" | "low",
  "warnings": string[]
}`;

export const parseResumeText = action({
  args: { resumeText: v.string() },
  handler: async (ctx, { resumeText }): Promise<ParsedProfile> => {
    const standard = fallbackParse(resumeText, []);
    if (aiRequiresManualConfirmation()) return standard;
    return await parseResumeWithAI(ctx, resumeText, standard, "auto");
  },
});

export const improveResumeParseWithAI = action({
  args: { resumeText: v.string() },
  handler: async (ctx, { resumeText }): Promise<ParsedProfile> => {
    const standard = fallbackParse(resumeText, []);
    return await parseResumeWithAI(ctx, resumeText, standard, "manual");
  },
});

async function parseResumeWithAI(
  ctx: ActionCtx,
  resumeText: string,
  standard: ParsedProfile,
  trigger: "auto" | "manual",
): Promise<ParsedProfile> {
  const configuredProvider = getConfiguredAIProvider();
  if (!configuredProvider) {
    console.info("[resumeParser] No AI provider configured. Using standard parser.", {
      resumeLength: resumeText.length,
      trigger,
    });
    return withAIFallbackMessage(standard, "unavailable");
  }

  const prepared = prepareResumeForAI(resumeText);

  try {
    const response = await callAIJson<unknown>({
      ctx,
      systemPrompt: AI_RESUME_SYSTEM_PROMPT,
      userPrompt: `Parse this cleaned resume text. It may have been lightly normalized from PDF/DOCX extraction and safely truncated if too long.

Cleaned resume text:
${prepared.text}`,
      operation: "resume_parse",
      temperature: 0.1,
      maxOutputTokens: 3072,
      cacheKey: prepared.inputHash,
      cacheEnabled: true,
    });

    const result = normalizeParsedProfile(response.data);
    console.info("[resumeParser] AI parser used", {
      provider: response.provider,
      model: response.model,
      cacheHit: response.cacheHit,
      confidence: result.confidence,
      skills: result.skills.length,
      projects: result.projects.length,
      internships: result.internships.length,
      resumeLength: resumeText.length,
      aiInputLength: prepared.text.length,
      truncated: prepared.truncated,
      trigger,
    });
    return {
      ...result,
      parserMode: "ai",
      provider: response.provider,
      model: response.model,
      cacheHit: response.cacheHit,
      aiStatus: response.cacheHit ? "cached" : "used",
      message: response.cacheHit ? "Using cached AI parse result" : undefined,
    };
  } catch (error) {
    const status = aiFallbackStatus(error);
    console.info("[resumeParser] AI parser could not run. Using standard parser.", {
      provider: configuredProvider.provider,
      model: configuredProvider.model,
      status,
      reason: error instanceof Error ? error.name : "unknown_error",
      message: safeErrorMessage(error),
      resumeLength: resumeText.length,
      trigger,
    });
    return withAIFallbackMessage(standard, status);
  }
}

function fallbackParse(text: string, initialWarnings: string[]): ParsedProfile {
  const prepared = prepareText(text);
  const lines = getLines(prepared);
  const warnings = [...initialWarnings];

  const email = extractEmail(text);
  const phone = extractPhone(text);
  const linkedin = extractUrl(text, /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[\w-]+/i);
  const github = extractUrl(text, /(?:https?:\/\/)?(?:www\.)?github\.com\/[\w-]+/i);
  const portfolio = extractPortfolioUrl(text, github, linkedin);
  const educationLines = extractSection(lines, ["education"]);
  const education = extractEducation(lines, educationLines);
  const graduationYear = extractGraduationYear(educationLines.length ? educationLines.join("\n") : text);
  const projects = extractProjects(lines);
  const internships = extractInternships(lines);
  const skillExtraction = extractSkills(lines, text);

  const parsed: ParsedProfile = {
    name: extractName(lines),
    email,
    phone,
    location: extractLocation(lines),
    education,
    graduationYear,
    skills: skillExtraction.profileSkills,
    projects,
    internships,
    linkedin,
    github,
    portfolio,
    confidence: "low",
    warnings,
    parserMode: "standard",
    provider: "standard",
    aiStatus: "standard_only",
  };

  parsed.confidence = fallbackConfidence(parsed, skillExtraction);
  addMissingWarnings(parsed);
  console.info("[resumeParser] fallback parser completed", {
    confidence: parsed.confidence,
    skills: parsed.skills.length,
    coreSkills: skillExtraction.coreSkills.length,
    detectedKeywords: skillExtraction.detectedKeywords.length,
    projects: parsed.projects.length,
    internships: parsed.internships.length,
    resumeLength: text.length,
  });

  return parsed;
}

function prepareResumeForAI(text: string): { text: string; inputHash: string; truncated: boolean } {
  const maxChars = getAIMaxInputChars();
  const cleaned = normalizeResumeTextForAI(text);
  const lines = getLines(prepareText(cleaned));
  const structured = structureResumeTextForAI(lines, cleaned);
  const inputHash = createHash("sha256").update(structured, "utf8").digest("hex");
  const truncated = structured.length > maxChars;
  return {
    text: truncated ? structured.slice(0, maxChars) : structured,
    inputHash,
    truncated,
  };
}

function normalizeResumeTextForAI(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/\r/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[•◦▪●]/g, "\n- ")
    .replace(/([A-Za-z])-\n([a-z])/g, "$1$2")
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function structureResumeTextForAI(lines: string[], cleaned: string): string {
  const sections: Array<[string, string[]]> = [
    ["Contact", lines.slice(0, 12)],
    ["Education", extractSection(lines, ["education"])],
    ["Technical Skills", extractSection(lines, ["skills", "technical skills", "technologies"])],
    ["Experience", extractSection(lines, ["experience", "work experience", "professional experience", "internship", "internships"])],
    ["Projects", extractSection(lines, ["projects", "project experience", "academic projects", "personal projects"])],
    ["Leadership/Certifications", extractSection(lines, [
      "leadership",
      "leadership & certification",
      "leadership & certifications",
      "leadership and certification",
      "leadership and certifications",
      "certification",
      "certifications",
      "achievements",
      "awards",
      "positions of responsibility",
    ])],
  ];

  const rendered = sections
    .map(([title, sectionLines]) => {
      const body = sectionLines.map(cleanLine).filter(Boolean).join("\n");
      return body ? `## ${title}\n${body}` : "";
    })
    .filter(Boolean)
    .join("\n\n");

  return rendered || cleaned;
}

function withAIFallbackMessage(parsed: ParsedProfile, status: NonNullable<ParsedProfile["aiStatus"]>): ParsedProfile {
  const message =
    status === "limit_reached"
      ? "Daily AI limit reached. Standard parser used."
      : status === "monthly_limit_reached"
        ? "Monthly AI limit reached. Standard parser used."
      : "AI parser could not run. Standard parser was used.";

  return {
    ...parsed,
    parserMode: "standard",
    provider: "standard",
    aiStatus: status,
    message,
  };
}

function aiFallbackStatus(error: unknown): NonNullable<ParsedProfile["aiStatus"]> {
  if (error instanceof AIGuardError) {
    if (error.code === "daily_limit_reached") return "limit_reached";
    if (error.code === "monthly_limit_reached") return "monthly_limit_reached";
    if (error.code === "live_calls_disabled") return "disabled";
    return "unavailable";
  }
  return "failed";
}

function normalizeParsedProfile(value: unknown): Omit<ParsedProfile, "parserMode" | "provider"> {
  const record = isRecord(value) ? value : {};
  return {
    name: stringValue(record.name),
    email: stringValue(record.email),
    phone: stringValue(record.phone),
    location: stringValue(record.location),
    education: stringValue(record.education),
    graduationYear: stringValue(record.graduationYear),
    skills: stringArray(record.skills),
    projects: arrayValue(record.projects).map(normalizeProject).filter((p) => p.name || p.description),
    internships: arrayValue(record.internships).map(normalizeInternship).filter((i) => i.company || i.role || i.description),
    linkedin: stringValue(record.linkedin),
    github: stringValue(record.github),
    portfolio: stringValue(record.portfolio),
    confidence:
      record.confidence === "high" || record.confidence === "medium" || record.confidence === "low"
        ? record.confidence
        : "medium",
    warnings: stringArray(record.warnings),
  };
}

function normalizeProject(value: unknown): Project {
  const record = isRecord(value) ? value : {};
  const tech = stringArray(record.tech);
  const bullets = stringArray(record.bullets);
  const description = stringValue(record.description) || bullets.join(" ");
  return {
    name: stringValue(record.name),
    description,
    techStack: stringValue(record.techStack) || tech.join(", "),
    link: stringValue(record.link),
  };
}

function normalizeInternship(value: unknown): Internship {
  const record = isRecord(value) ? value : {};
  const bullets = stringArray(record.bullets);
  const description = stringValue(record.description) || bullets.join(" ");
  return {
    company: stringValue(record.company),
    role: stringValue(record.role) || stringValue(record.title),
    duration: stringValue(record.duration) || stringValue(record.dates),
    description,
  };
}

function prepareText(text: string): string {
  let prepared = text
    .replace(/\r/g, "\n")
    .replace(/[•◦▪●]/g, "\n- ")
    .replace(/\t/g, " ");

  const headings = [...ALL_SECTION_HEADINGS].sort((a, b) => b.length - a.length);
  for (const heading of headings) {
    const escaped = escapeRegExp(heading).replace(/\\ /g, "\\s+");
    prepared = prepared.replace(new RegExp(`(^|\\n|\\s{2,})(${escaped})(?=\\s{2,}|\\n|$)`, "gi"), (_match, prefix: string, value: string) => {
      const before = prefix === "" || prefix.includes("\n") ? prefix : "\n";
      return `${before}${value}\n`;
    });
  }

  return prepared.replace(/\n{3,}/g, "\n\n");
}

function getLines(text: string): string[] {
  return text
    .split(/\n+/)
    .map(cleanLinePreservingListMarker)
    .filter(Boolean);
}

function cleanLinePreservingListMarker(line: string): string {
  const cleaned = line
    .replace(/^[\s|]+/, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.replace(/^[•◦▪●]\s*/, "- ");
}

function cleanLine(line: string): string {
  return line
    .replace(/^[\s\-–—*|]+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function hasListMarker(line: string): boolean {
  return /^[\s\-–—*]+/.test(line) || /^[•◦▪●]\s*/.test(line.trim());
}

function extractEmail(text: string): string {
  return text.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/i)?.[0] ?? "";
}

function extractPhone(text: string): string {
  const matches = text.match(/(?:\+?\d[\d\s().-]{7,}\d)/g) ?? [];
  for (const match of matches) {
    const digits = match.replace(/\D/g, "");
    const normalized = digits.startsWith("91") && digits.length === 12 ? digits.slice(2) : digits;
    if (normalized.length === 10 && /^[6-9]/.test(normalized)) {
      return match.replace(/\s+/g, " ").trim();
    }
    if (digits.length >= 10 && digits.length <= 13 && !/^20\d{2}/.test(digits)) {
      return match.replace(/\s+/g, " ").trim();
    }
  }
  return "";
}

function extractName(lines: string[]): string {
  const topLines = lines
    .slice(0, 10)
    .filter((line) => !/@|linkedin|github|http|www\.|\d{4,}/i.test(line))
    .filter((line) => !isSectionHeading(line))
    .filter((line) => !startsWithEntryVerb(line))
    .filter((line) => line.length >= 3 && line.length <= 60);

  for (const line of topLines) {
    const candidate = line.replace(/[|,].*$/, "").trim();
    const words = candidate.split(/\s+/);
    if (words.length >= 2 && words.length <= 4 && words.every((w) => /^[A-Za-z][A-Za-z'.-]*$/.test(w))) {
      return candidate === candidate.toUpperCase() ? toTitleCase(candidate) : candidate;
    }
  }
  return "";
}

function extractUrl(text: string, pattern: RegExp): string {
  const match = text.match(pattern)?.[0] ?? "";
  if (!match) return "";
  return match.startsWith("http") ? match : `https://${match.replace(/^www\./, "")}`;
}

function extractPortfolioUrl(text: string, github: string, linkedin: string): string {
  const urls = text.match(/https?:\/\/[^\s)]+|www\.[^\s)]+/gi) ?? [];
  const found = urls.find((url) => {
    const lower = url.toLowerCase();
    return !lower.includes("linkedin.com") && !lower.includes("github.com");
  });
  if (!found || found === github || found === linkedin) return "";
  return found.startsWith("http") ? found : `https://${found.replace(/^www\./, "")}`;
}

function extractLocation(lines: string[]): string {
  const cities = [
    "Bangalore",
    "Bengaluru",
    "Mumbai",
    "Delhi",
    "New Delhi",
    "Pune",
    "Hyderabad",
    "Chennai",
    "Kolkata",
    "Ahmedabad",
    "Noida",
    "Gurgaon",
    "Gurugram",
    "Indore",
    "Jaipur",
    "Remote",
  ];
  const contactLines = lines.slice(0, 16);
  const labelled = contactLines.find((line) => /^(location|address)\s*:/i.test(line));
  if (labelled) return labelled.replace(/^(location|address)\s*:/i, "").trim();

  for (const line of contactLines) {
    if (/@|linkedin|github|http|\d{6,}/i.test(line)) continue;
    const city = cities.find((c) => new RegExp(`\\b${escapeRegExp(c)}\\b`, "i").test(line));
    if (city) return line.length <= 80 ? line : city;
  }
  return "";
}

function extractEducation(lines: string[], educationLines: string[]): string {
  const source = educationLines.length ? educationLines : lines;
  const degreeLine = source.find((line) =>
    /\b(b\.?tech|bachelor|master|m\.?tech|b\.?e\.?|m\.?s\.?|b\.?sc|computer science|engineering|university|college|institute)\b/i.test(line),
  );
  if (!degreeLine) return "";

  const index = source.indexOf(degreeLine);
  const next = source[index + 1] ?? "";
  if (next && /university|college|institute|school/i.test(next) && !isSectionHeading(next)) {
    return `${degreeLine}, ${next}`.slice(0, 180);
  }
  return degreeLine.slice(0, 180);
}

function extractGraduationYear(text: string): string {
  const years = Array.from(text.matchAll(/\b(20(?:1[5-9]|2[0-9]|30))\b/g))
    .map((m) => m[1])
    .filter((year) => Number(year) >= 2015 && Number(year) <= 2030);
  return years.at(-1) ?? "";
}

function extractSkills(lines: string[], fullText: string): SkillExtraction {
  const core = new Map<string, string>();
  const detected = new Map<string, string>();
  const skillSection = extractSection(lines, ["skills", "technical skills", "technologies"]);
  const skillText = skillSection.join("\n");

  for (const token of skillText.split(/[,;|·\n]/)) {
    const cleaned = cleanSkill(token);
    if (cleaned) core.set(cleaned.toLowerCase(), cleaned);
  }

  const textLower = fullText.toLowerCase();
  for (const skill of SKILL_KEYWORDS) {
    const pattern = new RegExp(`(^|[^a-z0-9+#.])${escapeRegExp(skill.toLowerCase())}([^a-z0-9+#.]|$)`, "i");
    if (pattern.test(textLower)) detected.set(skill.toLowerCase(), skill);
  }

  const coreSkills = Array.from(core.values()).slice(0, 80);
  const detectedKeywords = Array.from(detected.values())
    .filter((skill) => !core.has(skill.toLowerCase()))
    .slice(0, 80);

  return {
    coreSkills,
    detectedKeywords,
    profileSkills: coreSkills.length > 0 ? coreSkills : detectedKeywords.slice(0, 30),
  };
}

function extractProjects(lines: string[]): Project[] {
  const section = extractSection(lines, ["projects", "project experience", "academic projects", "personal projects"]);
  return groupProjectEntries(section)
    .map((group) => toProject(group))
    .filter((project): project is Project => Boolean(project))
    .slice(0, 10);
}

function extractInternships(lines: string[]): Internship[] {
  const section = extractSection(lines, ["experience", "work experience", "professional experience", "internship", "internships"]);
  return groupEntries(section)
    .map((group) => toInternship(group))
    .filter((internship): internship is Internship => Boolean(internship))
    .slice(0, 8);
}

function extractSection(lines: string[], starts: string[]): string[] {
  const result: string[] = [];
  let inSection = false;

  for (const line of lines) {
    const heading = normalizeHeading(line);
    if (starts.includes(heading)) {
      inSection = true;
      continue;
    }
    if (inSection && isSectionHeading(line)) break;
    if (inSection) result.push(line);
  }

  return result.filter((line) => !isSectionHeading(line));
}

function groupProjectEntries(lines: string[]): string[][] {
  const groups: string[][] = [];
  let current: string[] = [];

  for (const rawLine of lines) {
    const line = cleanLine(rawLine);
    if (!line) continue;

    if (!hasListMarker(rawLine) && looksLikeProjectTitleLine(line)) {
      if (current.length > 0) groups.push(current);
      current = [line];
      continue;
    }

    if (current.length > 0) {
      current.push(line);
    }
  }

  if (current.length > 0) groups.push(current);
  return groups;
}

function groupEntries(lines: string[]): string[][] {
  const groups: string[][] = [];
  let current: string[] = [];

  for (const line of lines.map(cleanLine).filter(Boolean)) {
    if (looksLikeEntryTitle(line) && current.length > 0) {
      groups.push(current);
      current = [line];
    } else {
      current.push(line);
    }
  }
  if (current.length > 0) groups.push(current);

  const colonEntries = lines
    .map(cleanLine)
    .filter((line) => /^[A-Z][^:]{2,120}:\s+.{12,}/.test(line))
    .map((line) => [line]);
  if (colonEntries.length > groups.length) return colonEntries;

  return groups;
}

function toProject(group: string[]): Project | null {
  const text = group.join(" ");
  const title = group[0] ?? "";
  const link = text.match(/https?:\/\/\S+|github\.com\/\S+/i)?.[0] ?? "";
  const titleParts = splitProjectTitle(title);
  const name = titleParts.name || titleParts.remainder || title;
  const body = [titleParts.remainder, ...group.slice(1)]
    .filter(Boolean)
    .join(" ")
    .replace(link, "")
    .trim();
  const description = body || text.replace(link, "").trim();
  const techStack = skillsInText(text).join(", ");

  if (!name || isSectionHeading(name) || isProjectDetailLine(name) || description.length < 12) return null;
  return {
    name: name.slice(0, 100),
    description: description.slice(0, 500),
    techStack,
    link: link ? normalizeLink(link) : "",
  };
}

function looksLikeProjectTitleLine(line: string): boolean {
  if (isSectionHeading(line) || isProjectDetailLine(line) || line.length < 6 || line.length > 180) return false;
  if (/[.!?]$/.test(line) && line.length > 90) return false;

  const titleParts = splitProjectTitle(line);
  const title = titleParts.name;
  const words = title.split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 12) return false;

  const hasExplicitSeparator = titleParts.remainder.length > 0;
  const titleCaseWords = words.filter(isTitleWord).length;
  const mostlyTitleCase = titleCaseWords >= Math.max(2, Math.ceil(words.length * 0.55));
  const startsWithActionVerb = startsWithEntryVerb(title);

  if (startsWithActionVerb && !hasExplicitSeparator && words.length < 4) return false;
  return mostlyTitleCase || hasExplicitSeparator;
}

function isProjectDetailLine(line: string): boolean {
  const label = line.split(":")[0]?.trim().toLowerCase() ?? "";
  return [
    "tech",
    "tech stack",
    "technologies",
    "tools",
    "github",
    "demo",
    "link",
    "links",
    "role",
    "responsibilities",
    "features",
    "impact",
    "outcome",
    "frontend",
    "backend",
    "database",
    "deployment",
    "leadership",
    "certification",
    "certifications",
    "achievements",
  ].includes(label);
}

function isTitleWord(word: string): boolean {
  return /^[A-Z0-9][A-Za-z0-9.+#/-]*$/.test(word) || /^(and|or|for|with|of|the|to|in|on)$/i.test(word);
}

function toInternship(group: string[]): Internship | null {
  const text = group.join(" ");
  const title = group[0] ?? "";
  const duration = text.match(/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}\s*(?:-|to|–|—)\s*(?:Present|Current|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|\d{4})|\b20\d{2}\s*(?:-|to|–|—)\s*(?:Present|Current|20\d{2})/i)?.[0] ?? "";
  const withoutDuration = title.replace(duration, "").trim();
  const parts = withoutDuration.split(/\s+(?:at|@)\s+|[|–—-]/i).map((p) => p.trim()).filter(Boolean);
  let role = "";
  let company = "";

  if (parts.length >= 2) {
    const firstLooksRole = /\b(intern|developer|engineer|analyst|trainee|assistant|designer|consultant)\b/i.test(parts[0]);
    role = firstLooksRole ? parts[0] : parts[1];
    company = firstLooksRole ? parts[1] : parts[0];
  } else if (/\b(intern|developer|engineer|analyst|trainee)\b/i.test(withoutDuration)) {
    role = withoutDuration;
  }

  const description = group.slice(1).join(" ").replace(duration, "").trim();
  if (!role && !company) return null;

  return {
    company: company || role,
    role: role || company,
    duration,
    description: description || text.replace(duration, "").trim(),
  };
}

function looksLikeEntryTitle(line: string): boolean {
  if (isSectionHeading(line) || startsWithEntryVerb(line) || line.length > 240) return false;
  if (/^[*-]/.test(line) && !/^[*-]\s*[^:]{3,80}:/.test(line)) return false;
  if (/[|:–—]/.test(line) && line.split(/[|:–—]/)[0].trim().length <= 80) return true;
  const words = line.split(/\s+/);
  return words.length <= 8 && words.some((w) => /^[A-Z][A-Za-z0-9.+#-]*$/.test(w));
}

function splitProjectTitle(line: string): { name: string; remainder: string } {
  const clean = cleanLine(line);
  const colonOrPipe = clean.match(/^(.{3,120}?)(?:\s+\|\s+|:\s+)(.+)$/);
  if (colonOrPipe) return { name: cleanLine(colonOrPipe[1]), remainder: cleanLine(colonOrPipe[2]) };

  const spacedDash = clean.match(/^(.{3,120}?)\s+[–—-]\s+(.+)$/);
  if (spacedDash) return { name: cleanLine(spacedDash[1]), remainder: cleanLine(spacedDash[2]) };

  const parenthesized = clean.match(/^(.{3,120}?)\s+\(([^)]{2,160})\)$/);
  if (parenthesized) return { name: cleanLine(parenthesized[1]), remainder: cleanLine(parenthesized[2]) };

  return { name: clean, remainder: "" };
}

function splitTitle(line: string): { name: string; remainder: string } {
  const clean = cleanLine(line);
  const match = clean.match(/^([^:|–—-]{3,100})[:|–—-]\s*(.+)$/);
  if (!match) return { name: clean, remainder: "" };
  return { name: cleanLine(match[1]), remainder: cleanLine(match[2]) };
}

function skillsInText(text: string): string[] {
  const lower = text.toLowerCase();
  return SKILL_KEYWORDS.filter((skill) =>
    new RegExp(`(^|[^a-z0-9+#.])${escapeRegExp(skill.toLowerCase())}([^a-z0-9+#.]|$)`, "i").test(lower),
  );
}

function cleanSkill(value: string): string {
  const cleaned = value
    .replace(/^[\s\-*•]+/, "")
    .replace(/^(programming languages|languages|frameworks|libraries|frameworks & libraries|tools|tools & platforms|databases|cloud|skills|technical skills|core skills|security tools|machine learning)\s*:/i, "")
    .replace(/[()[\]]/g, "")
    .trim();
  if (!cleaned || cleaned.length < 2 || cleaned.length > 40) return "";
  if (isSectionHeading(cleaned) || /^(and|or|with|using|tools|languages)$/i.test(cleaned)) return "";
  return cleaned;
}

function fallbackConfidence(parsed: ParsedProfile, skillExtraction: SkillExtraction): "high" | "medium" | "low" {
  const hasBasics = Boolean(parsed.name && parsed.email && parsed.phone);
  const hasSkills = skillExtraction.coreSkills.length >= 5 || parsed.skills.length >= 5;
  const hasProjects = parsed.projects.length > 0;
  const hasExperience = parsed.internships.length > 0;
  const hasSuspiciousProjects = parsed.projects.some((project) => isSuspiciousProjectName(project.name));
  const hasWeirdName = startsWithEntryVerb(parsed.name) || parsed.name.split(/\s+/).length > 5;

  if (!hasBasics || !hasSkills || (!hasProjects && !hasExperience) || hasWeirdName) {
    return "low";
  }

  if (
    skillExtraction.coreSkills.length >= 5 &&
    parsed.projects.length >= 3 &&
    hasExperience &&
    !hasSuspiciousProjects
  ) {
    return "high";
  }

  return "medium";
}

function isSuspiciousProjectName(name: string): boolean {
  const heading = normalizeHeading(name);
  return (
    isSectionHeading(name) ||
    /^(leadership|certification|certifications|achievement|achievements|award|awards|position|positions)/i.test(heading) ||
    name.length > 120 ||
    /[.!?]$/.test(name)
  );
}

function addMissingWarnings(parsed: ParsedProfile) {
  if (!parsed.name) parsed.warnings.push("Could not confidently identify the candidate name.");
  if (parsed.projects.length === 0) parsed.warnings.push("No projects were confidently extracted.");
  if (parsed.internships.length === 0) parsed.warnings.push("No internships or work experience were confidently extracted.");
}

function safeErrorMessage(error: unknown): string {
  if (!(error instanceof Error)) return "unknown_error";
  let message = error.message;
  for (const key of ["GEMINI_API_KEY", "OPENAI_API_KEY", "OPENROUTER_API_KEY", "HERCULES_API_KEY"]) {
    const value = process.env[key];
    if (value) message = message.replaceAll(value, "[redacted]");
  }
  return message.slice(0, 320);
}

function isSectionHeading(line: string): boolean {
  return ALL_SECTION_HEADINGS.includes(normalizeHeading(line));
}

function normalizeHeading(line: string): string {
  return line
    .toLowerCase()
    .replace(/[^a-z&/ ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function startsWithEntryVerb(value: string): boolean {
  const first = value.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  return ENTRY_VERBS.includes(first);
}

function toTitleCase(value: string): string {
  return value
    .toLowerCase()
    .replace(/\b[a-z]/g, (char) => char.toUpperCase());
}

function normalizeLink(value: string): string {
  return value.startsWith("http") ? value : `https://${value}`;
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function arrayValue(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
