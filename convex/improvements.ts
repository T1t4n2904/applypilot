"use node";

import { v } from "convex/values";
import { callAIJson } from "./ai";
import { action } from "./_generated/server";

type UpgradeOption = {
  id: string;
  type: "add_skill_if_true" | "rephrase_project" | "build_project" | "learning_note";
  skill: string;
  title: string;
  action: string;
  honestConstraint: string;
};

type SuggestedProject = {
  title: string;
  skills: string[];
  description: string;
  whatToBuild: string;
  whatToGitHub: string;
  resumeBulletAfter: string;
};

type ImprovementsResult = {
  upgradeOptions: UpgradeOption[];
  suggestedProjects: SuggestedProject[];
};

type ApplyResult = {
  improvedResumeSummary: string;
  improvedProjectBullets: string[];
};

export const generateImprovements = action({
  args: {
    missingSkills: v.array(v.string()),
    matchingSkills: v.array(v.string()),
    jobTitle: v.string(),
    companyName: v.string(),
    resumeSummary: v.string(),
    projectBullets: v.array(v.string()),
    candidateProjects: v.array(v.object({
      name: v.string(),
      description: v.string(),
      techStack: v.optional(v.string()),
    })),
    candidateSkills: v.array(v.string()),
  },
  handler: async (ctx, args): Promise<ImprovementsResult> => {
    // If no missing skills, return empty
    if (args.missingSkills.length === 0) {
      return { upgradeOptions: [], suggestedProjects: [] };
    }

    const systemPrompt = `You are ApplyPilot's honest resume improvement advisor.

You help freshers and 0-2 year candidates improve their job applications HONESTLY.

ABSOLUTE RULES — NEVER VIOLATE:
- NEVER suggest adding a skill unless the candidate may genuinely have used it or can verify they have.
- NEVER suggest inflating experience.
- NEVER invent projects, companies, or metrics.
- Every "add_skill_if_true" option MUST include a clear honest constraint warning the user to only add it if actually true.
- "build_project" suggestions are learning/future tasks — never present them as current experience.
- Suggested projects are things to BUILD IN THE FUTURE — they must be clearly labeled "Use resume bullet ONLY after completing this project."

For each missing skill, generate 1-2 honest upgrade options from these types:
- "add_skill_if_true": Add this skill to resume ONLY if the candidate has genuinely used it
- "rephrase_project": Reframe an existing project to better highlight this skill
- "build_project": Build a quick project to legitimately gain this skill  
- "learning_note": Learn this before claiming it

Return valid JSON:
{
  "upgradeOptions": [
    {
      "id": "unique-id-string",
      "type": "add_skill_if_true" | "rephrase_project" | "build_project" | "learning_note",
      "skill": "the missing skill",
      "title": "short action title (max 8 words)",
      "action": "specific actionable instruction (1-2 sentences)",
      "honestConstraint": "the honest warning or condition for this option (1 sentence)"
    }
  ],
  "suggestedProjects": [
    {
      "title": "project title",
      "skills": ["skill1", "skill2"],
      "description": "2-3 sentences describing the project",
      "whatToBuild": "specific thing to build (2-3 sentences)",
      "whatToGitHub": "exactly what files/README to push (1-2 sentences)",
      "resumeBulletAfter": "the resume bullet to add AFTER completing — prefix with [Add after completing]"
    }
  ]
}

Generate 2-4 suggested projects total, covering the most important missing skills.
Focus on projects a fresher can complete in 1-3 days.`;

    const userPrompt = `Missing skills for ${args.jobTitle} at ${args.companyName}:
${args.missingSkills.slice(0, 8).join(", ")}

Candidate's existing skills: ${args.candidateSkills.join(", ")}

Candidate's existing projects:
${args.candidateProjects.map((p) => `- ${p.name}: ${p.description}${p.techStack ? ` (${p.techStack})` : ""}`).join("\n") || "None"}

Generate honest upgrade options and suggested projects.`;

    try {
      const result = await callAIJson<ImprovementsResult>({
        ctx,
        systemPrompt,
        userPrompt,
        operation: "generate_improvements",
      });
      console.info("[improvements] AI provider used", {
        operation: "generate_improvements",
        provider: result.provider,
        model: result.model,
      });
      return result.data;
    } catch {
      // Fallback: generate basic rule-based options
      return generateFallbackImprovements(args.missingSkills, args.candidateProjects, args.candidateSkills);
    }
  },
});

export const applySelectedUpgrades = action({
  args: {
    selectedOptions: v.array(v.object({
      id: v.string(),
      type: v.union(
        v.literal("add_skill_if_true"),
        v.literal("rephrase_project"),
        v.literal("build_project"),
        v.literal("learning_note"),
      ),
      skill: v.string(),
      title: v.string(),
      action: v.string(),
      honestConstraint: v.string(),
    })),
    currentResumeSummary: v.string(),
    currentProjectBullets: v.array(v.string()),
    jobTitle: v.string(),
    companyName: v.string(),
    candidateSkills: v.array(v.string()),
  },
  handler: async (ctx, args): Promise<ApplyResult> => {
    // Only apply add_skill_if_true and rephrase_project types to resume content
    // build_project and learning_note are future actions, not resume edits
    const applicableOptions = args.selectedOptions.filter(
      (o) => o.type === "add_skill_if_true" || o.type === "rephrase_project",
    );

    if (applicableOptions.length === 0) {
      return {
        improvedResumeSummary: args.currentResumeSummary,
        improvedProjectBullets: args.currentProjectBullets,
      };
    }

    const systemPrompt = `You are ApplyPilot's honest resume editor.

You are editing a resume summary and project bullets based on APPROVED upgrade options.

ABSOLUTE RULES:
- Only incorporate skills that the user has confirmed they actually have (add_skill_if_true options that were selected = user confirmed).
- Only rephrase existing content — do not add new projects, companies, or experiences.
- Do not inflate seniority or years of experience.
- Keep the tone honest, professional, and appropriate for a fresher/0-2yr candidate.
- Return only the edited text, no explanations.

Return JSON: { "resumeSummary": string, "projectBullets": string[] }`;

    const userPrompt = `Current resume summary:
${args.currentResumeSummary}

Current project bullets:
${args.currentProjectBullets.join("\n")}

Approved upgrade actions to apply:
${applicableOptions.map((o) => `- [${o.type}] ${o.action}`).join("\n")}

Apply these improvements. For rephrase_project, update the relevant bullet. For add_skill_if_true, weave the skill naturally into the summary where relevant.`;

    try {
      const response = await callAIJson<{ resumeSummary?: string; projectBullets?: string[] }>({
        ctx,
        systemPrompt,
        userPrompt,
        operation: "apply_selected_upgrades",
      });
      console.info("[improvements] AI provider used", {
        operation: "apply_selected_upgrades",
        provider: response.provider,
        model: response.model,
      });
      const result = response.data;
      return {
        improvedResumeSummary: result.resumeSummary ?? args.currentResumeSummary,
        improvedProjectBullets: result.projectBullets ?? args.currentProjectBullets,
      };
    } catch {
      return {
        improvedResumeSummary: args.currentResumeSummary,
        improvedProjectBullets: args.currentProjectBullets,
      };
    }
  },
});

function generateFallbackImprovements(
  missingSkills: string[],
  projects: Array<{ name: string; description: string; techStack?: string }>,
  candidateSkills: string[],
): ImprovementsResult {
  const upgradeOptions: UpgradeOption[] = missingSkills.slice(0, 6).flatMap((skill, i) => {
    const opts: UpgradeOption[] = [];

    opts.push({
      id: `opt-${i}-add`,
      type: "add_skill_if_true",
      skill,
      title: `Add ${skill} to Skills (if used)`,
      action: `Add "${skill}" to your Skills section on your resume.`,
      honestConstraint: `Only add this if you have genuinely used ${skill} in a project or coursework. Do not add if you have only read about it.`,
    });

    const relevantProject = projects.find((p) =>
      p.techStack?.toLowerCase().includes(skill.toLowerCase()) ||
      p.description.toLowerCase().includes(skill.toLowerCase()),
    );
    if (relevantProject) {
      opts.push({
        id: `opt-${i}-rephrase`,
        type: "rephrase_project",
        skill,
        title: `Highlight ${skill} in ${relevantProject.name}`,
        action: `Update your "${relevantProject.name}" project bullet to explicitly mention ${skill}.`,
        honestConstraint: `Only do this if ${skill} was genuinely used in this project.`,
      });
    } else {
      opts.push({
        id: `opt-${i}-build`,
        type: "build_project",
        skill,
        title: `Build a ${skill} project`,
        action: `Build a small project using ${skill} and add it to your GitHub.`,
        honestConstraint: `Do not add this to your resume until you have completed the project.`,
      });
    }

    return opts;
  });

  const suggestedProjects: SuggestedProject[] = missingSkills.slice(0, 3).map((skill) => ({
    title: `${skill} Starter Project`,
    skills: [skill, ...candidateSkills.slice(0, 2)],
    description: `A beginner-friendly project to learn and demonstrate ${skill}. Use a public dataset or simple problem. Complete it in 1-2 days.`,
    whatToBuild: `Build a working script or small app that demonstrates ${skill} in a practical context. Aim for 50-200 lines of clean code.`,
    whatToGitHub: `Push all code, a clear README with what you built and how to run it, and any output screenshots.`,
    resumeBulletAfter: `[Add after completing] Built a ${skill} project demonstrating [specific outcome] — code available on GitHub.`,
  }));

  return { upgradeOptions, suggestedProjects };
}

type LatexSuggestion = {
  section: string;
  original?: string;
  suggested: string;
  reason: string;
  confirmed?: boolean;
};

export const generateLatexSuggestions = action({
  args: {
    latexSource: v.string(),
    tailoredSummary: v.string(),
    tailoredBullets: v.array(v.string()),
    matchingSkills: v.array(v.string()),
    missingSkills: v.array(v.string()),
    jobTitle: v.string(),
  },
  handler: async (ctx, args): Promise<{ suggestions: LatexSuggestion[]; previewDraft: string }> => {
    const systemPrompt = `You are ApplyPilot's LaTeX resume editor. You produce targeted, surgical edits to a LaTeX resume — never rewriting the whole document.

RULES:
- Only suggest changes that are honest and based on the candidate's actual content.
- Never add skills, companies, certifications, or metrics that aren't in the original.
- Prefer replacing specific LaTeX sections (summary, a \\\\item bullet, skill list) rather than full rewrites.
- Each suggestion must be short and targeted.
- "suggested" must be valid LaTeX that can be dropped in as a replacement.
- Return at most 6 suggestions total.

Return JSON: {
  "suggestions": [
    {
      "section": "section name (e.g. Summary, Skills, Project Bullet)",
      "original": "the exact LaTeX text being replaced (or omit if adding)",
      "suggested": "the replacement LaTeX text",
      "reason": "one sentence explaining why this improves fit"
    }
  ],
  "previewDraft": "the full modified LaTeX source with all suggestions applied"
}`;

    const userPrompt = `LaTeX resume source:
${args.latexSource.slice(0, 8000)}

Tailored summary for this role:
${args.tailoredSummary}

Tailored project bullets:
${args.tailoredBullets.join("\n")}

Matching skills: ${args.matchingSkills.join(", ")}
Missing skills (do NOT add these): ${args.missingSkills.join(", ")}
Target role: ${args.jobTitle}

Generate surgical LaTeX suggestions to improve fit for this role.`;

    try {
      const response = await callAIJson<{ suggestions?: LatexSuggestion[]; previewDraft?: string }>({
        ctx,
        systemPrompt,
        userPrompt,
        operation: "latex_suggestions",
      });
      console.info("[improvements] AI provider used", {
        operation: "latex_suggestions",
        provider: response.provider,
        model: response.model,
      });
      const result = response.data;
      return {
        suggestions: result.suggestions ?? [],
        previewDraft: result.previewDraft ?? args.latexSource,
      };
    } catch {
      // Fallback: return the source unchanged with a basic summary swap suggestion
      return {
        suggestions: [{
          section: "Summary",
          original: undefined,
          suggested: args.tailoredSummary,
          reason: "Replace your summary with this tailored version for this role.",
        }],
        previewDraft: args.latexSource,
      };
    }
  },
});
