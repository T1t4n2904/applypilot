import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";

const usagePeriodValidator = v.union(v.literal("day"), v.literal("month"));

export const getCachedAIResult = internalQuery({
  args: {
    inputHash: v.string(),
    operation: v.string(),
    provider: v.string(),
    model: v.string(),
  },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("aiParseCache")
      .withIndex("by_lookup", (q) =>
        q
          .eq("inputHash", args.inputHash)
          .eq("operation", args.operation)
          .eq("provider", args.provider)
          .eq("model", args.model),
      )
      .unique();
  },
});

export const saveAIResult = internalMutation({
  args: {
    inputHash: v.string(),
    operation: v.string(),
    provider: v.string(),
    model: v.string(),
    result: v.any(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("aiParseCache")
      .withIndex("by_lookup", (q) =>
        q
          .eq("inputHash", args.inputHash)
          .eq("operation", args.operation)
          .eq("provider", args.provider)
          .eq("model", args.model),
      )
      .unique();

    const doc = {
      ...args,
      createdAt: Date.now(),
    };

    if (existing) {
      await ctx.db.replace(existing._id, doc);
      return existing._id;
    }
    return await ctx.db.insert("aiParseCache", doc);
  },
});

export const getUsageTotal = internalQuery({
  args: {
    period: usagePeriodValidator,
    periodKey: v.string(),
  },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("aiUsage")
      .withIndex("by_period", (q) => q.eq("period", args.period).eq("periodKey", args.periodKey))
      .collect();
    return rows.reduce((total, row) => total + row.count, 0);
  },
});

export const incrementUsage = internalMutation({
  args: {
    period: usagePeriodValidator,
    periodKey: v.string(),
    operation: v.string(),
    provider: v.string(),
    model: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("aiUsage")
      .withIndex("by_lookup", (q) =>
        q
          .eq("period", args.period)
          .eq("periodKey", args.periodKey)
          .eq("operation", args.operation)
          .eq("provider", args.provider)
          .eq("model", args.model),
      )
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        count: existing.count + 1,
        updatedAt: Date.now(),
      });
      return existing._id;
    }

    return await ctx.db.insert("aiUsage", {
      ...args,
      count: 1,
      updatedAt: Date.now(),
    });
  },
});
