import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api.js";
import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { FilePlus, TrendingUp, Target, AlertCircle, Clock, ArrowRight, User, Link2, FileText } from "lucide-react";
import { motion } from "motion/react";
import { formatDistanceToNow } from "date-fns";

const fitColors: Record<string, string> = {
  "Strong fit": "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400",
  "Possible fit": "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400",
  "Reach": "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400",
  "Skip": "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400",
};

export default function Dashboard() {
  const packs = useQuery(api.packs.list, {});
  const profile = useQuery(api.profile.get, {});

  const isLoading = packs === undefined || profile === undefined;

  const stats = packs
    ? {
        total: packs.length,
        strongFit: packs.filter((p) => p.fitCategory === "Strong fit").length,
        possibleFit: packs.filter((p) => p.fitCategory === "Possible fit").length,
        needsReview: packs.filter((p) => p.trackerStatus === "needs review").length,
        applied: packs.filter((p) => p.trackerStatus === "applied").length,
        imported: packs.filter((p) => p.sourceType === "url").length,
        manual: packs.filter((p) => p.sourceType !== "url").length,
      }
    : null;

  const recent = packs?.slice(0, 5) ?? [];

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-8">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: "easeOut" }}
      >
        <h1 className="text-2xl font-bold text-foreground">
          {profile?.name ? `Welcome back, ${profile.name.split(" ")[0]}` : "Welcome to ApplyPilot"}
        </h1>
        <p className="text-muted-foreground mt-1">
          Your honest AI job application operator
        </p>
      </motion.div>

      {/* Profile nudge */}
      {!isLoading && !profile && (
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.1 }}
          className="rounded-xl border-2 border-dashed border-accent/50 bg-accent/5 p-6 flex flex-col sm:flex-row items-start sm:items-center gap-4"
        >
          <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center shrink-0">
            <User className="w-5 h-5 text-accent" />
          </div>
          <div className="flex-1">
            <p className="font-semibold">Set up your candidate profile first</p>
            <p className="text-sm text-muted-foreground">Your profile is the foundation of every application pack.</p>
          </div>
          <Button asChild size="sm">
            <Link to="/profile">Create Profile <ArrowRight className="w-3.5 h-3.5 ml-1" /></Link>
          </Button>
        </motion.div>
      )}

      {/* Stats */}
      {isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15, duration: 0.4 }}
          className="grid grid-cols-2 sm:grid-cols-4 gap-4"
        >
          {[
            { label: "Total Opportunities", value: stats!.total, icon: Target, color: "text-primary" },
            { label: "Strong / Possible", value: stats!.strongFit + stats!.possibleFit, icon: TrendingUp, color: "text-emerald-600 dark:text-emerald-400" },
            { label: "Needs Review", value: stats!.needsReview, icon: AlertCircle, color: "text-amber-600 dark:text-amber-400" },
            { label: "Applied", value: stats!.applied, icon: ArrowRight, color: "text-blue-600 dark:text-blue-400" },
          ].map(({ label, value, icon: Icon, color }) => (
            <Card key={label} className="relative overflow-hidden">
              <CardContent className="p-5">
                <Icon className={`w-5 h-5 mb-3 ${color}`} />
                <div className="text-3xl font-bold">{value}</div>
                <div className="text-sm text-muted-foreground mt-0.5">{label}</div>
              </CardContent>
            </Card>
          ))}
        </motion.div>
      )}

      {/* Quick action */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.25 }}
        className="space-y-3"
      >
        <p className="text-sm text-muted-foreground">
          Add a job to generate your next Opportunity Workspace.
        </p>
        <Button asChild size="lg" className="w-full sm:w-auto gap-2">
          <Link to="/new-pack">
            <FilePlus className="w-4 h-4" />
            Generate Opportunity Workspace
          </Link>
        </Button>
      </motion.div>

      <Card className="border-dashed">
        <CardContent className="p-4 flex items-start gap-3">
          <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4 text-muted-foreground" />
          </div>
          <div>
            <p className="text-sm font-semibold">Explore Jobs - Coming Soon</p>
            <p className="text-sm text-muted-foreground mt-0.5">
              Soon, ApplyPilot will help collect matching openings from selected sources and turn them into ranked opportunities.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Recent packs */}
      {recent.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
        >
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold">Recent Opportunities</h2>
            <Button variant="ghost" size="sm" asChild>
              <Link to="/tracker">View All <ArrowRight className="w-3.5 h-3.5 ml-1" /></Link>
            </Button>
          </div>
          <div className="space-y-3">
            {recent.map((pack) => (
              <Card key={pack._id} className="hover:shadow-md transition-shadow">
                <CardContent className="p-4 flex items-center gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium truncate">
                        {pack.companyName || pack.generatedCompany || "Unknown Company"}
                      </span>
                      <span className="text-muted-foreground text-sm">·</span>
                      <span className="text-sm text-muted-foreground truncate">
                        {pack.jobTitle || pack.generatedJobTitle || "Unknown Role"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${fitColors[pack.fitCategory]}`}>
                        {pack.fitCategory}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        Score: {pack.fitScore}/100
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatDistanceToNow(new Date(pack._creationTime), { addSuffix: true })}
                      </span>
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" asChild className="shrink-0">
                    <Link to={`/pack/${pack._id}`}>Workspace <ArrowRight className="w-3.5 h-3.5 ml-1" /></Link>
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </motion.div>
      )}

      {!isLoading && packs?.length === 0 && profile && (
        <div className="text-center py-16 text-muted-foreground">
          <Target className="w-12 h-12 mx-auto mb-4 opacity-30" />
          <p className="text-lg font-medium">No opportunities yet</p>
          <p className="text-sm mt-1">Paste a job description to generate your first Opportunity Workspace.</p>
        </div>
      )}
    </div>
  );
}
