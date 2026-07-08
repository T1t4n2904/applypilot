"use node";

import { v } from "convex/values";
import { action } from "./_generated/server";

type ExtractionResult = {
  status: "success" | "partial" | "failed";
  warnings: string[];
  jobTitle: string;
  companyName: string;
  location: string;
  experienceRequired: string;
  employmentType: string;
  jobDescription: string;
  requiredSkills: string[];
  applyUrl: string;
  rawTextLength: number;
  platform: string;
};

// Detect which job platform the URL is from
function detectPlatform(url: string): string {
  const lower = url.toLowerCase();
  if (lower.includes("lever.co")) return "lever";
  if (lower.includes("greenhouse.io") || lower.includes("boards.greenhouse")) return "greenhouse";
  if (lower.includes("wellfound.com") || lower.includes("angel.co")) return "wellfound";
  if (lower.includes("workatastartup.com") || lower.includes("ycombinator.com/jobs")) return "yc";
  if (lower.includes("linkedin.com")) return "linkedin";
  if (lower.includes("naukri.com")) return "naukri";
  if (lower.includes("indeed.com")) return "indeed";
  if (lower.includes("workday.com")) return "workday";
  return "generic";
}

// Strip HTML tags and decode entities
function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
    .replace(/<header[\s\S]*?<\/header>/gi, " ")
    .replace(/<aside[\s\S]*?<\/aside>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

// Extract JSON-LD structured data (many job sites include this)
function extractJsonLd(html: string): Record<string, unknown> | null {
  const matches = html.match(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi);
  if (!matches) return null;

  for (const match of matches) {
    try {
      const jsonStr = match.replace(/<script[^>]*>/i, "").replace(/<\/script>/i, "").trim();
      const data = JSON.parse(jsonStr) as Record<string, unknown>;
      if (data["@type"] === "JobPosting" || (Array.isArray(data["@graph"]) && (data["@graph"] as Record<string, unknown>[]).some((g) => g["@type"] === "JobPosting"))) {
        if (Array.isArray(data["@graph"])) {
          const jobPosting = (data["@graph"] as Record<string, unknown>[]).find((g) => g["@type"] === "JobPosting");
          return jobPosting ?? null;
        }
        return data;
      }
    } catch {
      // ignore parse errors
    }
  }
  return null;
}

// Extract Open Graph / meta tags
function extractMeta(html: string): Record<string, string> {
  const meta: Record<string, string> = {};
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  if (titleMatch) meta["title"] = titleMatch[1].trim();

  const ogMatches = html.matchAll(/<meta[^>]*property="og:([^"]+)"[^>]*content="([^"]+)"/gi);
  for (const m of ogMatches) meta[`og:${m[1]}`] = m[2];

  const nameMatches = html.matchAll(/<meta[^>]*name="([^"]+)"[^>]*content="([^"]+)"/gi);
  for (const m of nameMatches) meta[m[1]] = m[2];
  return meta;
}

// Lever-specific extraction
function extractLever(html: string, text: string): Partial<ExtractionResult> {
  const titleMatch = html.match(/<h2[^>]*class="[^"]*posting-headline[^"]*"[^>]*>\s*<[^>]+>([^<]+)/i)
    ?? text.match(/^([^\n]{10,80})\n/);
  const companyMatch = html.match(/<div[^>]*class="[^"]*main-header-logo[^"]*"[^>]*>\s*(?:<[^>]+>)*([^<\n]{2,60})/i);
  const locationMatch = html.match(/class="[^"]*location[^"]*"[^>]*>([^<]+)/i)
    ?? text.match(/Location[:\s]+([^\n]+)/i);

  const descStart = text.indexOf("Job description");
  const descText = descStart > -1 ? text.slice(descStart, descStart + 4000) : text.slice(0, 4000);

  return {
    jobTitle: titleMatch?.[1]?.trim() ?? "",
    companyName: companyMatch?.[1]?.trim() ?? "",
    location: locationMatch?.[1]?.trim() ?? "",
    jobDescription: descText,
  };
}

// Greenhouse-specific extraction
function extractGreenhouse(html: string, text: string): Partial<ExtractionResult> {
  const titleMatch = html.match(/<h1[^>]*class="[^"]*app-title[^"]*"[^>]*>([^<]+)/i)
    ?? html.match(/<h1[^>]*>([^<]{5,80})<\/h1>/i);
  const companyMatch = html.match(/<span[^>]*class="[^"]*company-name[^"]*"[^>]*>([^<]+)/i)
    ?? html.match(/class="[^"]*company[^"]*"[^>]*>\s*([^<\n]{2,60})/i);

  const descDiv = html.match(/id="content"[^>]*>([\s\S]{100,6000})<\/div>/i);
  const descText = descDiv ? stripHtml(descDiv[1]) : text.slice(0, 5000);

  return {
    jobTitle: titleMatch?.[1]?.trim() ?? "",
    companyName: companyMatch?.[1]?.trim() ?? "",
    jobDescription: descText,
  };
}

// Generic heuristic extraction
function extractGeneric(html: string, text: string, meta: Record<string, string>): Partial<ExtractionResult> {
  // Title: prefer h1 > og:title > page title
  const h1Match = html.match(/<h1[^>]*>([^<]{5,120})<\/h1>/i);
  const titleRaw = h1Match?.[1]?.trim() ?? meta["og:title"] ?? meta["title"] ?? "";
  // Clean title from "Job at Company | Site" patterns
  const title = titleRaw.split("|")[0].split(" - ")[0].split(" at ")[0].trim();

  // Company from og:site_name or "at CompanyName" pattern in title or meta
  const companyFromTitle = titleRaw.match(/\bat\s+([A-Z][^|–\-\n]{2,50})/)?.[1]?.trim();
  const company = meta["og:site_name"]
    ?? meta["twitter:site"]
    ?? companyFromTitle
    ?? "";

  // Location
  const locationPatterns = [
    /(?:location|based in|office)[:\s]+([^\n|,<]{3,60})/i,
    /(?:remote|hybrid|onsite|in-office)[^\n,<]*/i,
    /(?:bangalore|mumbai|delhi|hyderabad|chennai|pune|gurgaon|noida|remote)/i,
  ];
  let location = "";
  for (const pat of locationPatterns) {
    const m = text.match(pat);
    if (m) { location = m[1]?.trim() ?? m[0]?.trim(); break; }
  }

  // Experience
  const expMatch = text.match(/(\d+[\s\-–]+\d*\s*(?:to\s*\d+\s*)?years?(?:\s*of\s*experience)?)/i)
    ?? text.match(/(fresher|entry.level|0.2 years?|0.1 years?)/i);
  const experienceRequired = expMatch?.[0]?.trim() ?? "";

  // Employment type
  const empMatch = text.match(/(full.?time|part.?time|contract|internship|freelance)/i);
  const employmentType = empMatch?.[0] ?? "";

  // Main content: try to find the JD block
  // Heuristic: look for sections with keywords like "responsibilities", "requirements", "qualifications"
  const jdKeywords = ["responsibilities", "requirements", "qualifications", "about the role", "what you", "job description", "about this role", "the role"];
  let jdStart = -1;
  for (const kw of jdKeywords) {
    const idx = text.toLowerCase().indexOf(kw);
    if (idx > -1 && (jdStart === -1 || idx < jdStart)) jdStart = idx;
  }
  const jdText = jdStart > -1
    ? text.slice(Math.max(0, jdStart - 200), jdStart + 5000)
    : text.slice(0, 5000);

  return {
    jobTitle: title,
    companyName: company,
    location,
    experienceRequired,
    employmentType,
    jobDescription: jdText,
  };
}

// Extract required skills from text
function extractSkills(text: string): string[] {
  const techSkills = [
    "python", "java", "javascript", "typescript", "react", "node.js", "nodejs", "sql",
    "mysql", "postgresql", "mongodb", "git", "html", "css", "c++", "c#", "golang", "go",
    "aws", "azure", "gcp", "docker", "kubernetes", "machine learning", "data analysis",
    "excel", "power bi", "tableau", "figma", "jira", "agile", "scrum", "rest api",
    "microservices", "linux", "r", "spark", "tensorflow", "pytorch", "flask", "django",
    "spring", "angular", "vue.js", "vuejs", "redux", "graphql", "firebase", "terraform",
    "jenkins", "ci/cd", "pandas", "numpy", "scikit-learn", "selenium", "postman",
    "communication", "problem solving", "analytical", "teamwork", "leadership",
  ];
  const textLower = text.toLowerCase();
  return techSkills.filter((skill) => textLower.includes(skill.toLowerCase()));
}

export const importJobFromUrl = action({
  args: { url: v.string() },
  handler: async (_ctx, { url }): Promise<ExtractionResult> => {
    const warnings: string[] = [];
    const platform = detectPlatform(url);

    // Block known login-required / TOS-sensitive platforms
    if (platform === "linkedin") {
      return {
        status: "failed",
        warnings: ["LinkedIn does not allow automated job extraction. Please copy the job description manually."],
        jobTitle: "", companyName: "", location: "", experienceRequired: "",
        employmentType: "", jobDescription: "", requiredSkills: [],
        applyUrl: url, rawTextLength: 0, platform,
      };
    }
    if (platform === "naukri") {
      return {
        status: "failed",
        warnings: ["Naukri does not support automated extraction. Please copy the job description manually."],
        jobTitle: "", companyName: "", location: "", experienceRequired: "",
        employmentType: "", jobDescription: "", requiredSkills: [],
        applyUrl: url, rawTextLength: 0, platform,
      };
    }
    if (platform === "indeed") {
      return {
        status: "failed",
        warnings: ["Indeed does not allow automated extraction. Please copy the job description manually."],
        jobTitle: "", companyName: "", location: "", experienceRequired: "",
        employmentType: "", jobDescription: "", requiredSkills: [],
        applyUrl: url, rawTextLength: 0, platform,
      };
    }

    let html = "";
    try {
      const response = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; ApplyPilot/1.0; job-details-reader)",
          "Accept": "text/html,application/xhtml+xml",
          "Accept-Language": "en-US,en;q=0.9",
        },
        signal: AbortSignal.timeout(12000),
      });

      if (!response.ok) {
        if (response.status === 403 || response.status === 401) {
          return {
            status: "failed",
            warnings: ["This page requires login or does not allow automated reading. Please copy the job description manually."],
            jobTitle: "", companyName: "", location: "", experienceRequired: "",
            employmentType: "", jobDescription: "", requiredSkills: [],
            applyUrl: url, rawTextLength: 0, platform,
          };
        }
        return {
          status: "failed",
          warnings: [`Could not load the page (HTTP ${response.status}). Please copy the job description manually.`],
          jobTitle: "", companyName: "", location: "", experienceRequired: "",
          employmentType: "", jobDescription: "", requiredSkills: [],
          applyUrl: url, rawTextLength: 0, platform,
        };
      }

      const contentType = response.headers.get("content-type") ?? "";
      if (!contentType.includes("text/html")) {
        return {
          status: "failed",
          warnings: ["This URL does not appear to be a webpage. Please copy the job description manually."],
          jobTitle: "", companyName: "", location: "", experienceRequired: "",
          employmentType: "", jobDescription: "", requiredSkills: [],
          applyUrl: url, rawTextLength: 0, platform,
        };
      }

      html = await response.text();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown error";
      const isTimeout = msg.toLowerCase().includes("timeout") || msg.toLowerCase().includes("abort");
      return {
        status: "failed",
        warnings: [
          isTimeout
            ? "The page took too long to respond. Please copy the job description manually."
            : "Could not read this page. It may be protected or require login. Please copy the job description manually.",
        ],
        jobTitle: "", companyName: "", location: "", experienceRequired: "",
        employmentType: "", jobDescription: "", requiredSkills: [],
        applyUrl: url, rawTextLength: 0, platform,
      };
    }

    // Try JSON-LD first (most reliable)
    const jsonLd = extractJsonLd(html);
    const meta = extractMeta(html);
    const plainText = stripHtml(html);

    let extracted: Partial<ExtractionResult> = {};

    if (jsonLd) {
      const ld = jsonLd as Record<string, unknown>;
      const hiringOrg = ld["hiringOrganization"] as Record<string, unknown> | undefined;
      const jobLocation = ld["jobLocation"] as Record<string, unknown> | undefined;
      const address = jobLocation?.["address"] as Record<string, unknown> | undefined;
      const descHtml = ld["description"] as string | undefined;

      extracted = {
        jobTitle: (ld["title"] as string | undefined)?.trim() ?? "",
        companyName: (hiringOrg?.["name"] as string | undefined)?.trim() ?? "",
        location: (address?.["addressLocality"] as string | undefined)
          ?? (address?.["addressRegion"] as string | undefined)
          ?? (jobLocation?.["name"] as string | undefined)
          ?? "",
        employmentType: (ld["employmentType"] as string | undefined) ?? "",
        jobDescription: descHtml ? stripHtml(descHtml).slice(0, 6000) : "",
        experienceRequired: (ld["experienceRequirements"] as string | undefined) ?? "",
      };
    }

    // Platform-specific extraction to fill gaps
    if (platform === "lever") {
      const leverData = extractLever(html, plainText);
      extracted = {
        jobTitle: extracted.jobTitle || leverData.jobTitle || "",
        companyName: extracted.companyName || leverData.companyName || "",
        location: extracted.location || leverData.location || "",
        jobDescription: extracted.jobDescription || leverData.jobDescription || "",
        employmentType: extracted.employmentType || "",
        experienceRequired: extracted.experienceRequired || "",
      };
    } else if (platform === "greenhouse") {
      const ghData = extractGreenhouse(html, plainText);
      extracted = {
        jobTitle: extracted.jobTitle || ghData.jobTitle || "",
        companyName: extracted.companyName || ghData.companyName || "",
        location: extracted.location || ghData.location || "",
        jobDescription: extracted.jobDescription || ghData.jobDescription || "",
        employmentType: extracted.employmentType || "",
        experienceRequired: extracted.experienceRequired || "",
      };
    } else {
      const genericData = extractGeneric(html, plainText, meta);
      extracted = {
        jobTitle: extracted.jobTitle || genericData.jobTitle || "",
        companyName: extracted.companyName || genericData.companyName || "",
        location: extracted.location || genericData.location || "",
        jobDescription: extracted.jobDescription || genericData.jobDescription || "",
        employmentType: extracted.employmentType || genericData.employmentType || "",
        experienceRequired: extracted.experienceRequired || genericData.experienceRequired || "",
      };
    }

    const requiredSkills = extractSkills(extracted.jobDescription ?? "");

    // Assess quality
    const jdLength = (extracted.jobDescription ?? "").length;
    const hasTitle = (extracted.jobTitle ?? "").length > 2;
    const hasJd = jdLength > 200;

    if (!hasTitle && !hasJd) {
      warnings.push("We could not reliably extract job details from this page. It may use JavaScript rendering or require login.");
    } else {
      if (!hasTitle) warnings.push("Job title could not be identified — please fill it in manually.");
      if (!(extracted.companyName ?? "")) warnings.push("Company name could not be identified — please fill it in manually.");
      if (jdLength < 300) warnings.push("Job description text is short. The page may not have loaded fully. Review before generating.");
    }

    const status: ExtractionResult["status"] =
      (!hasTitle && !hasJd) ? "failed" :
      (warnings.length > 0 || jdLength < 500) ? "partial" : "success";

    return {
      status,
      warnings,
      jobTitle: extracted.jobTitle ?? "",
      companyName: extracted.companyName ?? "",
      location: extracted.location ?? "",
      experienceRequired: extracted.experienceRequired ?? "",
      employmentType: extracted.employmentType ?? "",
      jobDescription: extracted.jobDescription ?? "",
      requiredSkills,
      applyUrl: url,
      rawTextLength: plainText.length,
      platform,
    };
  },
});
