import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

const projectValidator = v.object({
  name: v.string(),
  description: v.string(),
  techStack: v.optional(v.string()),
  link: v.optional(v.string()),
});

const internshipValidator = v.object({
  company: v.string(),
  role: v.string(),
  duration: v.string(),
  description: v.string(),
});

export const get = query({
  args: {},
  handler: async (ctx) => {
    const profiles = await ctx.db.query("candidateProfile").collect();
    return profiles[0] ?? null;
  },
});

export const upsert = mutation({
  args: {
    name: v.string(),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    location: v.optional(v.string()),
    linkedin: v.optional(v.string()),
    github: v.optional(v.string()),
    education: v.optional(v.string()),
    graduationYear: v.optional(v.string()),
    skills: v.array(v.string()),
    projects: v.array(projectValidator),
    internships: v.array(internshipValidator),
    preferredRoles: v.array(v.string()),
    preferredLocations: v.array(v.string()),
    rolesToAvoid: v.array(v.string()),
    skillsNotToFake: v.array(v.string()),
    salaryExpectation: v.optional(v.string()),
    noticePeriod: v.optional(v.string()),
    resumeText: v.optional(v.string()),
    latexSource: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.query("candidateProfile").collect();
    if (existing.length > 0) {
      await ctx.db.replace(existing[0]._id, args);
      return existing[0]._id;
    }
    return await ctx.db.insert("candidateProfile", args);
  },
});
