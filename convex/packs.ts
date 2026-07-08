import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

const fitCategoryValidator = v.union(
  v.literal("Strong fit"),
  v.literal("Possible fit"),
  v.literal("Reach"),
  v.literal("Skip"),
);

const statusValidator = v.union(
  v.literal("saved"),
  v.literal("ready to apply"),
  v.literal("applied"),
  v.literal("needs review"),
  v.literal("skipped"),
  v.literal("rejected"),
  v.literal("interview"),
  v.literal("offer"),
);

export const list = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("applicationPacks").order("desc").collect();
  },
});

export const getById = query({
  args: { id: v.id("applicationPacks") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
  },
});

export const save = mutation({
  args: {
    jobDescription: v.string(),
    companyName: v.optional(v.string()),
    jobTitle: v.optional(v.string()),
    jobLink: v.optional(v.string()),
    resumeVersionId: v.optional(v.id("resumeVersions")),
    resumeVersionName: v.optional(v.string()),
    // Source tracking
    sourceType: v.optional(v.union(v.literal("manual"), v.literal("url"))),
    sourceUrl: v.optional(v.string()),
    extractionStatus: v.optional(v.union(
      v.literal("success"),
      v.literal("partial"),
      v.literal("failed"),
    )),
    extractionWarnings: v.optional(v.array(v.string())),
    // Generated output
    generatedJobTitle: v.optional(v.string()),
    generatedCompany: v.optional(v.string()),
    fitScore: v.number(),
    fitCategory: fitCategoryValidator,
    fitReason: v.string(),
    requiredSkills: v.array(v.string()),
    matchingSkills: v.array(v.string()),
    missingSkills: v.array(v.string()),
    riskWarnings: v.array(v.string()),
    strongSignals: v.optional(v.array(v.string())),
    niceToHaveGaps: v.optional(v.array(v.string())),
    transferableSkills: v.optional(v.array(v.string())),
    recommendation: v.optional(v.string()),
    skillsToEmphasize: v.optional(v.array(v.string())),
    skillsNotToClaim: v.optional(v.array(v.string())),
    resumeSummary: v.string(),
    projectBullets: v.array(v.string()),
    applicationAnswers: v.object({
      describeYourself: v.string(),
      whyThisRole: v.string(),
      whyThisCompany: v.string(),
      proudProject: v.string(),
      whyShouldWeHire: v.optional(v.string()),
      additionalInfo: v.optional(v.string()),
    }),
    coverNote: v.string(),
    checklist: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("applicationPacks", {
      ...args,
      trackerStatus: "saved",
    });
  },
});

export const updateStatus = mutation({
  args: {
    id: v.id("applicationPacks"),
    trackerStatus: statusValidator,
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.id, {
      trackerStatus: args.trackerStatus,
      ...(args.notes !== undefined ? { notes: args.notes } : {}),
    });
  },
});

export const remove = mutation({
  args: { id: v.id("applicationPacks") },
  handler: async (ctx, args) => {
    await ctx.db.delete(args.id);
  },
});

export const saveImprovements = mutation({
  args: {
    id: v.id("applicationPacks"),
    upgradeOptions: v.optional(v.array(v.object({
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
    }))),
    suggestedProjects: v.optional(v.array(v.object({
      title: v.string(),
      skills: v.array(v.string()),
      description: v.string(),
      whatToBuild: v.string(),
      whatToGitHub: v.string(),
      resumeBulletAfter: v.string(),
    }))),
  },
  handler: async (ctx, args) => {
    const { id, ...rest } = args;
    await ctx.db.patch(id, rest);
  },
});

export const applyUpgrades = mutation({
  args: {
    id: v.id("applicationPacks"),
    selectedUpgradeOptionIds: v.array(v.string()),
    improvedResumeSummary: v.string(),
    improvedProjectBullets: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const { id, ...rest } = args;
    await ctx.db.patch(id, rest);
  },
});

export const saveTailorDraft = mutation({
  args: {
    id: v.id("applicationPacks"),
    tailorDraft: v.string(),
    latexSuggestions: v.optional(v.array(v.object({
      section: v.string(),
      original: v.optional(v.string()),
      suggested: v.string(),
      reason: v.string(),
      confirmed: v.optional(v.boolean()),
    }))),
  },
  handler: async (ctx, args) => {
    const { id, ...rest } = args;
    await ctx.db.patch(id, rest);
  },
});
