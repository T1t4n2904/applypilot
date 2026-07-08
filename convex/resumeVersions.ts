import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

const sourceTypeValidator = v.union(
  v.literal("uploaded"),
  v.literal("pasted"),
  v.literal("latex"),
  v.literal("markdown"),
  v.literal("imported"),
);

const versionPatchValidator = {
  name: v.optional(v.string()),
  tags: v.optional(v.array(v.string())),
  sourceType: v.optional(sourceTypeValidator),
  rawText: v.optional(v.string()),
  latexSource: v.optional(v.string()),
  markdownSource: v.optional(v.string()),
  parsedProfileSnapshot: v.optional(v.any()),
};

export const list = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("resumeVersions").order("desc").collect();
  },
});

export const getDefault = query({
  args: {},
  handler: async (ctx) => {
    const defaultVersion = await ctx.db
      .query("resumeVersions")
      .withIndex("by_default", (q) => q.eq("isDefault", true))
      .first();
    if (defaultVersion) return defaultVersion;
    return await ctx.db.query("resumeVersions").order("desc").first();
  },
});

export const getById = query({
  args: { id: v.id("resumeVersions") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    tags: v.optional(v.array(v.string())),
    sourceType: sourceTypeValidator,
    rawText: v.optional(v.string()),
    latexSource: v.optional(v.string()),
    markdownSource: v.optional(v.string()),
    parsedProfileSnapshot: v.optional(v.any()),
    isDefault: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.query("resumeVersions").collect();
    const shouldDefault = args.isDefault === true || existing.length === 0;
    if (shouldDefault) {
      for (const version of existing) {
        await ctx.db.patch(version._id, { isDefault: false });
      }
    }

    const now = Date.now();
    return await ctx.db.insert("resumeVersions", {
      name: args.name,
      tags: args.tags ?? [],
      sourceType: args.sourceType,
      rawText: args.rawText,
      latexSource: args.latexSource,
      markdownSource: args.markdownSource,
      parsedProfileSnapshot: args.parsedProfileSnapshot,
      isDefault: shouldDefault,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: {
    id: v.id("resumeVersions"),
    ...versionPatchValidator,
  },
  handler: async (ctx, args) => {
    const { id, ...patch } = args;
    await ctx.db.patch(id, {
      ...patch,
      updatedAt: Date.now(),
    });
  },
});

export const setDefault = mutation({
  args: { id: v.id("resumeVersions") },
  handler: async (ctx, args) => {
    const versions = await ctx.db.query("resumeVersions").collect();
    for (const version of versions) {
      await ctx.db.patch(version._id, {
        isDefault: version._id === args.id,
        updatedAt: Date.now(),
      });
    }
  },
});

export const remove = mutation({
  args: { id: v.id("resumeVersions") },
  handler: async (ctx, args) => {
    const version = await ctx.db.get(args.id);
    if (!version) return;
    await ctx.db.delete(args.id);

    if (version.isDefault) {
      const next = await ctx.db.query("resumeVersions").order("desc").first();
      if (next) {
        await ctx.db.patch(next._id, { isDefault: true, updatedAt: Date.now() });
      }
    }
  },
});
