/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as ai from "../ai.js";
import type * as aiControls from "../aiControls.js";
import type * as improvements from "../improvements.js";
import type * as jobImport from "../jobImport.js";
import type * as packs from "../packs.js";
import type * as profile from "../profile.js";
import type * as resumeParser from "../resumeParser.js";
import type * as resumeVersions from "../resumeVersions.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  ai: typeof ai;
  aiControls: typeof aiControls;
  improvements: typeof improvements;
  jobImport: typeof jobImport;
  packs: typeof packs;
  profile: typeof profile;
  resumeParser: typeof resumeParser;
  resumeVersions: typeof resumeVersions;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
