"use node";

import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action, type ActionCtx } from "./_generated/server";

export type AIProviderName = "gemini" | "openai" | "openrouter" | "mistral" | "hercules";

const DEFAULT_GEMINI_MODEL = "gemini-2.0-flash";

type AIProviderConfig = {
  provider: AIProviderName;
  envVar: string;
  apiKey: string;
  model: string;
};

type AIJsonOptions = {
  ctx?: ActionCtx;
  systemPrompt: string;
  userPrompt: string;
  operation?: string;
  temperature?: number;
  maxOutputTokens?: number;
  cacheKey?: string;
  cacheEnabled?: boolean;
};

type AIJsonResult<T> = {
  provider: AIProviderName;
  model: string;
  data: T;
  cacheHit: boolean;
};

export type AIGuardCode =
  | "no_provider"
  | "live_calls_disabled"
  | "daily_limit_reached"
  | "monthly_limit_reached";

export class AIGuardError extends Error {
  code: AIGuardCode;

  constructor(code: AIGuardCode, message: string) {
    super(message);
    this.name = "AIGuardError";
    this.code = code;
  }
}

class AIProviderError extends Error {
  statusCode?: number;

  constructor(message: string, statusCode?: number) {
    super(message);
    this.name = "AIProviderError";
    this.statusCode = statusCode;
  }
}

type ChatCompletionResponse = {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
};

type GeminiResponse = {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
};

type Project = {
  name: string;
  description: string;
  techStack?: string;
};

type Internship = {
  company: string;
  role: string;
  duration: string;
  description: string;
};

type CandidateProfile = {
  name: string;
  email?: string;
  location?: string;
  linkedin?: string;
  github?: string;
  education?: string;
  graduationYear?: string;
  skills: string[];
  projects: Project[];
  internships: Internship[];
  preferredRoles: string[];
  preferredLocations: string[];
  rolesToAvoid: string[];
  skillsNotToFake: string[];
  salaryExpectation?: string;
  noticePeriod?: string;
  resumeText?: string;
};

type ApplicationPackResult = {
  generatedJobTitle: string;
  generatedCompany: string;
  fitScore: number;
  fitCategory: "Strong fit" | "Possible fit" | "Reach" | "Skip";
  fitReason: string;
  requiredSkills: string[];
  matchingSkills: string[];
  missingSkills: string[];
  riskWarnings: string[];
  strongSignals?: string[];
  niceToHaveGaps?: string[];
  transferableSkills?: string[];
  recommendation?: string;
  skillsToEmphasize?: string[];
  skillsNotToClaim?: string[];
  resumeSummary: string;
  projectBullets: string[];
  applicationAnswers: {
    describeYourself: string;
    whyThisRole: string;
    whyThisCompany: string;
    proudProject: string;
    whyShouldWeHire?: string;
    additionalInfo?: string;
  };
  coverNote: string;
  checklist: string[];
};

export function getConfiguredAIProvider(): AIProviderConfig | null {
  return getConfiguredAIProviders()[0] ?? null;
}

export function getConfiguredAIProviders(): AIProviderConfig[] {
  const providers: Array<Omit<AIProviderConfig, "apiKey">> = [
    { provider: "gemini", envVar: "GEMINI_API_KEY", model: envString("GEMINI_MODEL") ?? DEFAULT_GEMINI_MODEL },
    { provider: "openai", envVar: "OPENAI_API_KEY", model: "gpt-4o-mini" },
    { provider: "openrouter", envVar: "OPENROUTER_API_KEY", model: "openai/gpt-4o-mini" },
    { provider: "mistral", envVar: "MISTRAL_API_KEY", model: envString("MISTRAL_MODEL") ?? "mistral-small-latest" },
    { provider: "hercules", envVar: "HERCULES_API_KEY", model: "openai/gpt-5-mini" },
  ];

  const configured = providers.flatMap((provider) => {
    const apiKey = envString(provider.envVar);
    return apiKey ? [{ ...provider, apiKey }] : [];
  });

  const preferredProvider = envString("AI_PROVIDER");
  if (preferredProvider) {
    const preferred = configured.find((provider) => provider.provider === preferredProvider);
    if (preferred) {
      return [preferred, ...configured.filter((provider) => provider.provider !== preferred.provider)];
    }
  }

  return configured;
}

export function aiRequiresManualConfirmation(): boolean {
  return envBoolean("AI_REQUIRE_MANUAL_CONFIRMATION", true);
}

export function getAIMaxInputChars(): number {
  return envInteger("AI_MAX_INPUT_CHARS", 12000);
}

export function getAICacheEnabled(): boolean {
  return envBoolean("AI_CACHE_ENABLED", true);
}

export async function callAIJson<T>(options: AIJsonOptions): Promise<AIJsonResult<T>> {
  const providers = getConfiguredAIProviders();
  const operation = options.operation ?? "unknown";
  if (providers.length === 0) throw new AIGuardError("no_provider", "No AI provider configured");

  let lastError: unknown;
  for (const provider of providers) {
    const cacheEnabled = Boolean(options.ctx && options.cacheKey && (options.cacheEnabled ?? getAICacheEnabled()));
    if (cacheEnabled && options.ctx && options.cacheKey) {
      const cached = await options.ctx.runQuery(internal.aiControls.getCachedAIResult, {
        inputHash: options.cacheKey,
        operation,
        provider: provider.provider,
        model: provider.model,
      });
      if (cached) {
        console.info("[ai] cache hit", {
          operation,
          provider: provider.provider,
          model: provider.model,
          success: true,
        });
        return {
          provider: provider.provider,
          model: provider.model,
          data: cached.result as T,
          cacheHit: true,
        };
      }
    }

    if (aiLiveCallsDisabled()) {
      lastError = new AIGuardError("live_calls_disabled", "AI live calls are disabled");
      console.info("[ai] live call skipped", {
        operation,
        provider: provider.provider,
        model: provider.model,
        success: false,
        reason: "live_calls_disabled",
      });
      continue;
    }

    try {
      if (options.ctx) {
        await guardAndCountLiveCall(options.ctx, operation, provider);
      }

      const text =
        provider.provider === "gemini"
          ? await callGeminiJson(provider, options)
          : await callOpenAICompatibleJson(provider, options);

      const data = parseJsonObject(text) as T;
      if (cacheEnabled && options.ctx && options.cacheKey) {
        await options.ctx.runMutation(internal.aiControls.saveAIResult, {
          inputHash: options.cacheKey,
          operation,
          provider: provider.provider,
          model: provider.model,
          result: data,
        });
      }

      console.info("[ai] provider success", {
        operation,
        provider: provider.provider,
        model: provider.model,
        success: true,
        cacheHit: false,
      });
      return {
        provider: provider.provider,
        model: provider.model,
        data,
        cacheHit: false,
      };
    } catch (error) {
      lastError = error;
      console.info("[ai] provider failed", {
        operation,
        provider: provider.provider,
        model: provider.model,
        success: false,
        statusCode: error instanceof AIProviderError ? error.statusCode : undefined,
        reason: error instanceof Error ? error.name : "unknown_error",
        message: error instanceof Error ? sanitizeProviderError(error.message) : "unknown_error",
      });
    }
  }

  throw lastError instanceof Error ? lastError : new Error("All configured AI providers failed");
}

function sanitizeProviderError(message: string): string {
  let sanitized = message;
  for (const provider of getConfiguredAIProviders()) {
    sanitized = sanitized.replaceAll(provider.apiKey, "[redacted]");
  }
  return sanitized.slice(0, 320);
}

function envString(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

function envBoolean(name: string, fallback: boolean): boolean {
  const raw = envString(name)?.toLowerCase();
  if (!raw) return fallback;
  if (["1", "true", "yes", "on"].includes(raw)) return true;
  if (["0", "false", "no", "off"].includes(raw)) return false;
  return fallback;
}

function envInteger(name: string, fallback: number): number {
  const raw = envString(name);
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function aiLiveCallsDisabled(): boolean {
  const hasProvider = getConfiguredAIProviders().length > 0;
  return envBoolean("AI_DISABLE_LIVE_CALLS", !hasProvider);
}

function getAIDailyCallLimit(): number {
  return envInteger("AI_DAILY_CALL_LIMIT", 10);
}

function getAIMonthlyCallLimit(): number | null {
  const raw = envString("AI_MONTHLY_CALL_LIMIT");
  if (!raw) return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

async function guardAndCountLiveCall(
  ctx: ActionCtx,
  operation: string,
  provider: AIProviderConfig,
): Promise<void> {
  const now = new Date();
  const dayKey = now.toISOString().slice(0, 10);
  const monthKey = dayKey.slice(0, 7);
  const dailyLimit = getAIDailyCallLimit();
  const monthlyLimit = getAIMonthlyCallLimit();

  const dailyCount = await ctx.runQuery(internal.aiControls.getUsageTotal, {
    period: "day",
    periodKey: dayKey,
  });
  if (dailyCount >= dailyLimit) {
    throw new AIGuardError("daily_limit_reached", "Daily AI limit reached");
  }

  if (monthlyLimit !== null) {
    const monthlyCount = await ctx.runQuery(internal.aiControls.getUsageTotal, {
      period: "month",
      periodKey: monthKey,
    });
    if (monthlyCount >= monthlyLimit) {
      throw new AIGuardError("monthly_limit_reached", "Monthly AI limit reached");
    }
  }

  await ctx.runMutation(internal.aiControls.incrementUsage, {
    period: "day",
    periodKey: dayKey,
    operation,
    provider: provider.provider,
    model: provider.model,
  });

  if (monthlyLimit !== null) {
    await ctx.runMutation(internal.aiControls.incrementUsage, {
      period: "month",
      periodKey: monthKey,
      operation,
      provider: provider.provider,
      model: provider.model,
    });
  }
}

async function callGeminiJson(provider: AIProviderConfig, options: AIJsonOptions): Promise<string> {
  const systemPrompt = withJsonOnlyInstruction(options.systemPrompt);
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${provider.model}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": provider.apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: options.userPrompt }],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: options.temperature ?? 0.2,
          maxOutputTokens: options.maxOutputTokens ?? 2048,
        },
      }),
    },
  );

  if (!response.ok) {
    const body = await response.text();
    throw new AIProviderError(`Gemini request failed (${response.status}): ${body.slice(0, 240)}`, response.status);
  }

  const json = (await response.json()) as GeminiResponse;
  const content = json.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim() ?? "";
  if (!content) throw new Error("Gemini returned an empty response");
  return content;
}

async function callOpenAICompatibleJson(provider: AIProviderConfig, options: AIJsonOptions): Promise<string> {
  const baseUrl =
    provider.provider === "openai"
      ? "https://api.openai.com/v1"
      : provider.provider === "openrouter"
        ? "https://openrouter.ai/api/v1"
        : provider.provider === "mistral"
          ? "https://api.mistral.ai/v1"
          : "https://ai-gateway.hercules.app/v1";

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${provider.apiKey}`,
  };
  if (provider.provider === "openrouter") {
    headers["X-Title"] = "ApplyPilot";
  }

  const body: Record<string, unknown> = {
    model: provider.model,
    messages: [
      { role: "system", content: withJsonOnlyInstruction(options.systemPrompt) },
      { role: "user", content: options.userPrompt },
    ],
    response_format: { type: "json_object" },
    temperature: options.temperature ?? 0.2,
    max_tokens: options.maxOutputTokens ?? 2048,
  };

  if (provider.provider === "hercules") {
    body.reasoning_effort = "minimal";
  }

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const responseBody = await response.text();
    throw new AIProviderError(`${provider.provider} request failed (${response.status}): ${responseBody.slice(0, 240)}`, response.status);
  }

  const json = (await response.json()) as ChatCompletionResponse;
  const content = json.choices?.[0]?.message?.content?.trim() ?? "";
  if (!content) throw new Error(`${provider.provider} returned an empty response`);
  return content;
}

function withJsonOnlyInstruction(systemPrompt: string): string {
  return `${systemPrompt.trim()}\n\nReturn only valid JSON. Do not wrap the response in markdown.`;
}

function parseJsonObject(text: string): unknown {
  const trimmed = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error("AI response was not valid JSON");
  }
}

export const generateApplicationPack = action({
  args: {
    jobDescription: v.string(),
    companyName: v.optional(v.string()),
    jobTitle: v.optional(v.string()),
    profile: v.object({
      name: v.string(),
      email: v.optional(v.string()),
      location: v.optional(v.string()),
      linkedin: v.optional(v.string()),
      github: v.optional(v.string()),
      education: v.optional(v.string()),
      graduationYear: v.optional(v.string()),
      skills: v.array(v.string()),
      projects: v.array(v.object({
        name: v.string(),
        description: v.string(),
        techStack: v.optional(v.string()),
        link: v.optional(v.string()),
      })),
      internships: v.array(v.object({
        company: v.string(),
        role: v.string(),
        duration: v.string(),
        description: v.string(),
      })),
      preferredRoles: v.array(v.string()),
      preferredLocations: v.array(v.string()),
      rolesToAvoid: v.array(v.string()),
      skillsNotToFake: v.array(v.string()),
      salaryExpectation: v.optional(v.string()),
      noticePeriod: v.optional(v.string()),
      resumeText: v.optional(v.string()),
    }),
  },
  handler: async (ctx, args): Promise<ApplicationPackResult> => {
    const { jobDescription, companyName, jobTitle, profile } = args;

    const systemPrompt = `You are ApplyPilot, an honest AI job application assistant for freshers and 0-2 year candidates.

CORE RULES - NEVER VIOLATE:
- NEVER invent companies, internships, certifications, metrics, or skills the candidate does not have
- NEVER claim experience the candidate does not have
- You MAY rephrase real facts, reorder skills, emphasize relevant projects
- If a job is a poor fit, warn clearly

You must respond with a valid JSON object matching this exact schema:
{
  "generatedJobTitle": string,
  "generatedCompany": string,
  "fitScore": number (0-100),
  "fitCategory": "Strong fit" | "Possible fit" | "Reach" | "Skip",
  "fitReason": string (2-3 sentences explaining the score),
  "requiredSkills": string[] (skills extracted from JD),
  "matchingSkills": string[] (candidate skills that match JD requirements),
  "missingSkills": string[] (required skills candidate lacks),
  "riskWarnings": string[] (warnings like experience mismatch, skill gaps, etc.),
  "strongSignals": string[] (top 3 concrete reasons this candidate is a fit),
  "niceToHaveGaps": string[] (nice-to-have gaps, not mandatory gaps),
  "transferableSkills": string[] (candidate skills that transfer to the role but are not exact matches),
  "recommendation": string (one concise apply/review/skip recommendation, honest and specific),
  "skillsToEmphasize": string[] (real candidate skills to emphasize),
  "skillsNotToClaim": string[] (missing/gap skills the candidate should not claim),
  "resumeSummary": string (3-4 sentence tailored summary using only real candidate facts),
  "projectBullets": string[] (3-5 tailored bullet points highlighting relevant projects),
  "applicationAnswers": {
    "describeYourself": string (2-3 sentences, honest, tailored),
    "whyThisRole": string (2-3 sentences, specific to JD),
    "whyThisCompany": string (2-3 sentences, if company unknown say generic but honest),
    "proudProject": string (2-3 sentences about real project from profile),
    "whyShouldWeHire": string (concise answer based only on real profile facts),
    "additionalInfo": string (short optional answer; if nothing useful, say the candidate is happy to share more details)
  },
  "coverNote": string (short 3-paragraph cover note, honest, tailored),
  "checklist": string[] (5-8 action items before applying)
}

FIT SCORING GUIDE:
- Role match (25 pts): Does the role title/type match candidate's preferred roles?
- Experience match (25 pts): Is this fresher-friendly? No 3+ years required?
- Skill match (25 pts): % of required skills matched
- Location/preference match (10 pts): Location compatibility
- Fresher friendliness (10 pts): Does JD welcome freshers/trainees?
- Risk penalty (up to -20 pts): Missing critical skills, overqualified role, red flags

CATEGORY THRESHOLDS:
- 80-100: Strong fit
- 60-79: Possible fit
- 40-59: Reach
- below 40: Skip

HARD SKIP triggers (set score < 40):
- 3+ years experience required
- Senior/Lead/Manager in title
- Unpaid internship
- Mandatory skills completely absent from profile
- Heavy DevOps/infrastructure role when candidate has no such experience`;

    const profileSummary = `
CANDIDATE PROFILE:
Name: ${profile.name}
Location: ${profile.location || "Not specified"}
LinkedIn: ${profile.linkedin || "Not specified"}
GitHub / Portfolio: ${profile.github || "Not specified"}
Education: ${profile.education || "Not specified"} (Graduating: ${profile.graduationYear || "Not specified"})
Skills: ${profile.skills.join(", ")}
Projects: ${profile.projects.map((p) => `${p.name}: ${p.description} (${p.techStack || ""})`).join(" | ")}
Internships: ${profile.internships.length > 0 ? profile.internships.map((i) => `${i.role} at ${i.company} (${i.duration}): ${i.description}`).join(" | ") : "None"}
Preferred Roles: ${profile.preferredRoles.join(", ") || "Not specified"}
Preferred Locations: ${profile.preferredLocations.join(", ") || "Not specified"}
Roles to Avoid: ${profile.rolesToAvoid.join(", ") || "None"}
Skills NOT to fake: ${profile.skillsNotToFake.join(", ") || "None"}
Notice Period: ${profile.noticePeriod || "Not specified"}
${profile.resumeText ? `\nRESUME TEXT:\n${profile.resumeText}` : ""}`;

    const userPrompt = `Analyze this job and generate an application pack.

${profileSummary}

JOB DETAILS:
Company: ${companyName || "Unknown"}
Job Title: ${jobTitle || "Unknown"}
Job Description:
${jobDescription}

Generate the complete application pack JSON now.`;

    try {
      const result = await callAIJson<ApplicationPackResult>({
        ctx,
        systemPrompt,
        userPrompt,
        operation: "application_pack",
      });
      console.info("[ai] AI provider used", {
        operation: "application_pack",
        provider: result.provider,
        model: result.model,
      });
      return result.data;
    } catch (error) {
      // Fallback to rule-based generation
      console.info("[ai] AI application pack unavailable. Using rule-based pack.", {
        reason: error instanceof Error ? error.name : "unknown_error",
      });
      return generateRuleBasedPack(profile, jobDescription, companyName, jobTitle);
    }
  },
});

function generateRuleBasedPack(
  profile: CandidateProfile,
  jobDescription: string,
  companyName?: string,
  jobTitle?: string,
): ApplicationPackResult {
  const jdLower = jobDescription.toLowerCase();

  // Extract required skills from JD
  const commonTechSkills = [
    "python", "java", "javascript", "typescript", "react", "node.js", "sql",
    "mysql", "postgresql", "mongodb", "git", "html", "css", "c++", "c#",
    "aws", "azure", "docker", "kubernetes", "machine learning", "data analysis",
    "excel", "power bi", "tableau", "figma", "jira", "agile", "scrum",
    "rest api", "microservices", "linux", "r", "matlab", "spark", "hadoop",
    "tensorflow", "pytorch", "flask", "django", "spring", "angular", "vue",
    "redux", "graphql", "firebase", "gcp", "terraform", "jenkins", "ci/cd",
  ];

  const requiredSkills = commonTechSkills.filter((skill) =>
    jdLower.includes(skill.toLowerCase()),
  );

  const profileSkillsLower = profile.skills.map((s) => s.toLowerCase());
  const matchingSkills = requiredSkills.filter((skill) =>
    profileSkillsLower.some(
      (ps) => ps.includes(skill.toLowerCase()) || skill.toLowerCase().includes(ps),
    ),
  );
  const missingSkills = requiredSkills.filter((s) => !matchingSkills.includes(s));

  // Detect risk factors
  const riskWarnings: string[] = [];
  const seniorKeywords = ["senior", "lead", "manager", "director", "principal", "staff", "head of"];
  const hasSeniorTitle = seniorKeywords.some((kw) => jdLower.includes(kw));
  if (hasSeniorTitle) riskWarnings.push("Role appears to be senior-level — may not be fresher-friendly");

  const hasYearsRequired = /(\d+)\+?\s*years?\s*(of\s*)?(experience|exp)/i.test(jobDescription);
  if (hasYearsRequired) {
    const match = jobDescription.match(/(\d+)\+?\s*years?\s*(of\s*)?(experience|exp)/i);
    const years = match ? parseInt(match[1]) : 0;
    if (years >= 3) riskWarnings.push(`Requires ${years}+ years of experience — likely not fresher-friendly`);
  }

  const isUnpaid = jdLower.includes("unpaid") || jdLower.includes("stipend: 0");
  if (isUnpaid) riskWarnings.push("This may be an unpaid position — verify before applying");

  // Score calculation
  let score = 0;

  // Role match (25 pts)
  const preferredRolesLower = profile.preferredRoles.map((r) => r.toLowerCase());
  const jobTitleLower = (jobTitle || jobDescription.split("\n")[0] || "").toLowerCase();
  const roleMatch = preferredRolesLower.some(
    (pr) => jobTitleLower.includes(pr) || pr.split(" ").some((w) => jobTitleLower.includes(w)),
  );
  score += roleMatch ? 25 : 10;

  // Experience match (25 pts)
  const fresherKeywords = ["fresher", "trainee", "entry level", "entry-level", "0-1", "0-2", "graduate", "intern", "associate"];
  const isFresherFriendly = fresherKeywords.some((kw) => jdLower.includes(kw));
  const has3PlusYears = hasYearsRequired && (() => {
    const match = jobDescription.match(/(\d+)\+?\s*years?\s*(of\s*)?(experience|exp)/i);
    return match ? parseInt(match[1]) >= 3 : false;
  })();
  score += has3PlusYears ? 5 : isFresherFriendly ? 25 : 15;

  // Skill match (25 pts)
  const skillMatchRatio = requiredSkills.length > 0 ? matchingSkills.length / requiredSkills.length : 0.5;
  score += Math.round(skillMatchRatio * 25);

  // Location match (10 pts)
  const prefLocLower = profile.preferredLocations.map((l) => l.toLowerCase());
  const locationMatch = prefLocLower.length === 0 || prefLocLower.some((loc) => jdLower.includes(loc));
  score += locationMatch ? 10 : 5;

  // Fresher friendliness (10 pts)
  score += isFresherFriendly ? 10 : hasSeniorTitle ? 0 : 5;

  // Risk penalties
  if (hasSeniorTitle) score -= 15;
  if (has3PlusYears) score -= 15;
  if (isUnpaid) score -= 10;

  score = Math.max(0, Math.min(100, score));

  const fitCategory: ApplicationPackResult["fitCategory"] =
    score >= 80 ? "Strong fit" :
    score >= 60 ? "Possible fit" :
    score >= 40 ? "Reach" : "Skip";

  const company = companyName || "the company";
  const role = jobTitle || "this role";
  const topProject = profile.projects[0];
  const topInternship = profile.internships[0];
  const strongSignals = [
    matchingSkills.length > 0 ? `Matches ${matchingSkills.slice(0, 3).join(", ")} from the job description.` : "",
    topProject ? `Has a relevant project to discuss: ${topProject.name}.` : "",
    topInternship ? `Has professional exposure from ${topInternship.role} at ${topInternship.company}.` : "",
  ].filter(Boolean);
  const recommendation =
    fitCategory === "Skip"
      ? "Recommendation: Skip or review very carefully before applying. The role has material gaps or seniority concerns."
      : fitCategory === "Reach"
        ? "Recommendation: Apply only if the role is fresher-friendly, and be direct about the missing skills."
        : `Recommendation: Apply, emphasizing ${matchingSkills.slice(0, 3).join(", ") || "your strongest real projects"} without claiming missing skills.`;

  return {
    generatedJobTitle: jobTitle || (jdLower.includes("analyst") ? "Business Analyst" : jdLower.includes("engineer") ? "Software Engineer" : "Technology Associate"),
    generatedCompany: companyName || "Company",
    fitScore: score,
    fitCategory,
    fitReason: `Based on your profile, you match ${matchingSkills.length} of ${requiredSkills.length} required skills (${Math.round(skillMatchRatio * 100)}% skill match). ${isFresherFriendly ? "This role appears fresher-friendly." : has3PlusYears ? "This role requires significant experience." : "Experience requirements are moderate."} ${riskWarnings.length > 0 ? "There are some concerns to review." : "No major red flags detected."}`,
    requiredSkills,
    matchingSkills,
    missingSkills,
    riskWarnings,
    strongSignals,
    niceToHaveGaps: missingSkills.slice(3),
    transferableSkills: profile.skills.filter((skill) => !matchingSkills.includes(skill)).slice(0, 5),
    recommendation,
    skillsToEmphasize: matchingSkills.slice(0, 6),
    skillsNotToClaim: missingSkills,
    resumeSummary: `${profile.name} is a ${profile.education || "Computer Science"} graduate (${profile.graduationYear || "2024"}) with hands-on experience in ${profile.skills.slice(0, 4).join(", ")}. ${topProject ? `Notable project: ${topProject.name} — ${topProject.description}` : ""} ${topInternship ? `Gained professional exposure through ${topInternship.role} at ${topInternship.company}.` : ""} Seeking ${profile.preferredRoles.slice(0, 2).join(" or ") || role} opportunities where I can apply technical skills and grow.`,
    projectBullets: profile.projects.slice(0, 4).map(
      (p) => `• ${p.name}: ${p.description}${p.techStack ? ` — Built using ${p.techStack}` : ""}`,
    ),
    applicationAnswers: {
      describeYourself: `I am ${profile.name}, a ${profile.education || "engineering"} graduate with strong skills in ${profile.skills.slice(0, 3).join(", ")}. I enjoy solving real-world problems through technology and have built ${profile.projects.length} hands-on projects. I am eager to contribute to ${company} and grow as a professional.`,
      whyThisRole: `This ${role} position aligns well with my technical background and career goals. The focus on ${matchingSkills.slice(0, 3).join(", ") || "technology and analysis"} matches my skillset directly. I am excited to apply my knowledge in a structured professional environment.`,
      whyThisCompany: `${company} has a strong reputation in the industry and this role offers a clear path for a fresher like me to grow. I am particularly attracted to working in a professional environment with real-world impact. I believe my skills and enthusiasm make me a good fit for your team.`,
      proudProject: topProject
        ? `I am most proud of ${topProject.name}, where ${topProject.description}. ${topProject.techStack ? `I built it using ${topProject.techStack}, which gave me practical experience with real tech stacks.` : ""} This project taught me to think through problems end-to-end.`
        : `I am proud of my academic projects where I applied ${profile.skills.slice(0, 2).join(" and ")} to solve real problems. Each project helped me improve my analytical and technical skills significantly.`,
      whyShouldWeHire: `You should consider me because I bring real hands-on work in ${matchingSkills.slice(0, 3).join(", ") || profile.skills.slice(0, 3).join(", ")} and I am careful about learning quickly without overstating my experience.`,
      additionalInfo: "I would be happy to share project links, explain my implementation choices, or complete a short assignment if helpful.",
    },
    coverNote: `Dear Hiring Team at ${company},\n\nI am writing to express my interest in the ${role} position. As a recent graduate in ${profile.education || "Computer Science"} with skills in ${profile.skills.slice(0, 4).join(", ")}, I believe I can contribute meaningfully to your team from day one.\n\n${topProject ? `During my academic journey, I built ${topProject.name} — ${topProject.description}. ${topProject.techStack ? `I used ${topProject.techStack} to deliver this project.` : ""}` : `I have worked on multiple academic projects that demonstrate my ability to apply technical concepts to real-world problems.`} ${topInternship ? `I also completed an internship as ${topInternship.role} at ${topInternship.company}, where I gained hands-on professional experience.` : ""}\n\nI am eager to bring my energy, skills, and commitment to ${company}. I look forward to the opportunity to discuss how I can contribute to your team.\n\nThank you for your consideration.\n\nBest regards,\n${profile.name}`,
    checklist: [
      `Verify job link is still active`,
      `Tailor your resume headline to match "${role}"`,
      `Review missing skills: ${missingSkills.slice(0, 3).join(", ") || "none identified"}`,
      `Research ${company} before the interview`,
      `Prepare 2-3 questions to ask the interviewer`,
      profile.github ? `Include your GitHub/portfolio link: ${profile.github}` : `Add a relevant project link if available`,
      profile.linkedin ? `Check that your LinkedIn link is current: ${profile.linkedin}` : `Add a LinkedIn link if you have one`,
      `Save the job posting as PDF for reference`,
      `Apply before the deadline`,
    ],
  };
}
