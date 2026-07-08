import { useQuery, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api.js";
import { Link } from "react-router-dom";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button.tsx";
import { Card, CardContent } from "@/components/ui/card.tsx";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle, EmptyDescription, EmptyContent } from "@/components/ui/empty-state.tsx";
import { ClipboardList, ArrowRight, ExternalLink, Trash2, Link2, FileText } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { formatDistanceToNow } from "date-fns";
import type { Id } from "@/convex/_generated/dataModel.d.ts";

const fitColors: Record<string, string> = {
  "Strong fit": "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400",
  "Possible fit": "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400",
  "Reach": "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400",
  "Skip": "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400",
};

const statusColors: Record<string, string> = {
  "saved": "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300",
  "ready to apply": "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400",
  "applied": "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-400",
  "needs review": "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400",
  "skipped": "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-500",
  "rejected": "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400",
  "interview": "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400",
  "offer": "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400",
};

const TRACKER_STATUSES = [
  "saved", "ready to apply", "applied", "needs review",
  "skipped", "rejected", "interview", "offer",
] as const;

type StatusFilter = "all" | typeof TRACKER_STATUSES[number];

export default function Tracker() {
  const packs = useQuery(api.packs.list, {});
  const updateStatus = useMutation(api.packs.updateStatus);
  const removePack = useMutation(api.packs.remove);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [fitFilter, setFitFilter] = useState<string>("all");

  if (packs === undefined) {
    return (
      <div className="p-6 max-w-4xl mx-auto space-y-3">
        {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
      </div>
    );
  }

  const filtered = packs.filter((p) => {
    const statusOk = statusFilter === "all" || p.trackerStatus === statusFilter;
    const fitOk = fitFilter === "all" || p.fitCategory === fitFilter;
    return statusOk && fitOk;
  });

  const handleDelete = async (id: Id<"applicationPacks">) => {
    try {
      await removePack({ id });
      toast.success("Pack deleted");
    } catch {
      toast.error("Failed to delete");
    }
  };

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="text-2xl font-bold">Application Tracker</h1>
        <p className="text-muted-foreground mt-1">{packs.length} application pack{packs.length !== 1 ? "s" : ""} total</p>
      </motion.div>

      {/* Filters */}
      {packs.length > 0 && (
        <div className="flex gap-3 flex-wrap">
          <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as StatusFilter)}>
            <SelectTrigger className="w-44">
              <SelectValue placeholder="Filter by status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              {TRACKER_STATUSES.map((s) => (
                <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={fitFilter} onValueChange={setFitFilter}>
            <SelectTrigger className="w-44">
              <SelectValue placeholder="Filter by fit" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Categories</SelectItem>
              {["Strong fit", "Possible fit", "Reach", "Skip"].map((f) => (
                <SelectItem key={f} value={f}>{f}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* List */}
      {packs.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon"><ClipboardList /></EmptyMedia>
            <EmptyTitle>No applications tracked yet</EmptyTitle>
            <EmptyDescription>Generate your first application pack to start tracking</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild size="sm">
              <Link to="/new-pack">Generate First Pack</Link>
            </Button>
          </EmptyContent>
        </Empty>
      ) : filtered.length === 0 ? (
        <p className="text-center text-muted-foreground py-12">No packs match your filters</p>
      ) : (
        <AnimatePresence>
          <div className="space-y-3">
            {filtered.map((pack, i) => (
              <motion.div
                key={pack._id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ delay: i * 0.04 }}
              >
                <Card className="hover:shadow-md transition-shadow">
                  <CardContent className="p-4">
                    <div className="flex items-start gap-4">
                      {/* Score circle */}
                      <div className="w-12 h-12 rounded-full bg-muted flex flex-col items-center justify-center shrink-0">
                        <span className="text-lg font-bold leading-none">{pack.fitScore}</span>
                        <span className="text-[10px] text-muted-foreground">score</span>
                      </div>

                      {/* Info */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold truncate">
                            {pack.companyName || pack.generatedCompany}
                          </span>
                          {pack.jobLink && (
                            <a href={pack.jobLink} target="_blank" rel="noopener noreferrer">
                              <ExternalLink className="w-3.5 h-3.5 text-muted-foreground hover:text-accent" />
                            </a>
                          )}
                        </div>
                        <p className="text-sm text-muted-foreground truncate">
                          {pack.jobTitle || pack.generatedJobTitle}
                        </p>
                        <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${fitColors[pack.fitCategory]}`}>
                            {pack.fitCategory}
                          </span>
                          {pack.sourceType === "url" ? (
                            <span className="inline-flex items-center gap-1 text-xs text-accent">
                              <Link2 className="w-3 h-3" /> Imported
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                              <FileText className="w-3 h-3" /> Manual
                            </span>
                          )}
                          <span className="text-xs text-muted-foreground">
                            {formatDistanceToNow(new Date(pack._creationTime), { addSuffix: true })}
                          </span>
                          {pack.resumeVersionName && (
                            <span className="text-xs text-muted-foreground">
                              Resume: {pack.resumeVersionName}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Status + actions */}
                      <div className="flex flex-col items-end gap-2 shrink-0">
                        <Select
                          value={pack.trackerStatus}
                          onValueChange={async (v) => {
                            await updateStatus({ id: pack._id, trackerStatus: v as typeof TRACKER_STATUSES[number] });
                            toast.success("Status updated");
                          }}
                        >
                          <SelectTrigger className="w-36 h-7 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {TRACKER_STATUSES.map((s) => (
                              <SelectItem key={s} value={s} className="capitalize text-xs">{s}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <div className="flex gap-1">
                          <Button variant="ghost" size="sm" asChild className="h-7 px-2 text-xs gap-1">
                            <Link to={`/pack/${pack._id}`}>Workspace <ArrowRight className="w-3 h-3" /></Link>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                            onClick={() => handleDelete(pack._id)}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        </AnimatePresence>
      )}
    </div>
  );
}
