import { useQuery, useMutation, useAction } from "convex/react";
import { api } from "@/convex/_generated/api.js";
import { useParams, Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { Spinner } from "@/components/ui/spinner.tsx";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select.tsx";
import { Textarea } from "@/components/ui/textarea.tsx";
import {
  ArrowLeft, Copy, Download, CheckCircle2, XCircle, AlertTriangle,
  ExternalLink, Sparkles, Hammer, BookOpen, Wand2, Info,
  ChevronDown, ChevronUp, FileCode,
} from "lucide-react";
import { motion } from "motion/react";
import type { Id, Doc } from "@/convex/_generated/dataModel.d.ts";
import { formatDistanceToNow } from "date-fns";
import { useQuery as useProfileQuery } from "convex/react";
import { cn } from "@/lib/utils.ts";

// ─── Types ────────────────────────────────────────────────────────────────────

type Pack = Doc<"applicationPacks">;

type UpgradeOption = NonNullable<Pack["upgradeOptions"]>[number];
type SuggestedProject = NonNullable<Pack["suggestedProjects"]>[number];

const TRACKER_STATUSES = [
  "saved", "ready to apply", "applied", "needs review",
  "skipped", "rejected", "interview", "offer",
] as const;

const fitColors: Record<string, string> = {
  "Strong fit": "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400 dark:border-emerald-800",
  "Possible fit": "bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800",
  "Reach": "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-400 dark:border-amber-800",
  "Skip": "bg-red-100 text-red-800 border-red-200 dark:bg-red-900/30 dark:text-red-400 dark:border-red-800",
};

const upgradeTypeIcon: Record<UpgradeOption["type"], React.ComponentType<{ className?: string }>> = {
  add_skill_if_true: CheckCircle2,
  rephrase_project: Wand2,
  build_project: Hammer,
  learning_note: BookOpen,
};

const upgradeTypeLabel: Record<UpgradeOption["type"], string> = {
  add_skill_if_true: "Add to resume if true",
  rephrase_project: "Rephrase project",
  build_project: "Build project",
  learning_note: "Learn first",
};

const upgradeTypeColor: Record<UpgradeOption["type"], string> = {
  add_skill_if_true: "text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800",
  rephrase_project: "text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800",
  build_project: "text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-900/20 border-purple-200 dark:border-purple-800",
  learning_note: "text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800",
};

// ─── Small helpers ────────────────────────────────────────────────────────────

function CopyButton({ text, label }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button variant="ghost" size="sm" className="gap-1.5 text-xs"
      onClick={() => {
        navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
        toast.success(label ? `${label} copied!` : "Copied!");
      }}>
      {copied ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}

function Section({ title, children, copyText }: { title: string; children: React.ReactNode; copyText?: string }) {
  return (
    <Card>
      <CardHeader className="pb-3 flex-row items-center justify-between">
        <CardTitle className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">{title}</CardTitle>
        {copyText && <CopyButton text={copyText} label={title} />}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function toMarkdownList(items: string[]): string {
  return items.length > 0 ? items.map((item) => `- ${item}`).join("\n") : "- None identified";
}

function decisionAction(category: Pack["fitCategory"]): string {
  if (category === "Skip") return "Skip";
  if (category === "Reach") return "Review carefully";
  return "Apply";
}

function fallbackRecommendation(pack: Pack): string {
  const role = pack.jobTitle ?? pack.generatedJobTitle ?? "this role";
  if (pack.fitCategory === "Skip") {
    return "Recommendation: Skip or review carefully before applying. The role has material gaps or seniority concerns.";
  }
  if (pack.fitCategory === "Reach") {
    return `Recommendation: Review carefully before applying to ${role}; emphasize real matching evidence and do not overclaim missing skills.`;
  }
  const skills = pack.matchingSkills.slice(0, 3).join(", ");
  return `Recommendation: Apply, emphasizing ${skills || "your strongest real projects"} and keeping gaps clear.`;
}

function strongSignalFallback(pack: Pack): string[] {
  return [
    pack.matchingSkills.length > 0 ? `Matches ${pack.matchingSkills.slice(0, 3).join(", ")} from the job description.` : "",
    pack.projectBullets.length > 0 ? "Has project evidence that can be tailored for this opportunity." : "",
    pack.fitScore >= 60 ? `Fit score is ${pack.fitScore}/100, which is worth a focused application.` : "",
  ].filter(Boolean);
}

function buildResumeTailorDraft(pack: Pack, baseSource: string): string {
  const summary = pack.improvedResumeSummary ?? pack.resumeSummary;
  const bullets = pack.improvedProjectBullets ?? pack.projectBullets;
  const emphasize = pack.skillsToEmphasize ?? pack.matchingSkills;
  const avoid = pack.skillsNotToClaim ?? pack.missingSkills;

  return [
    baseSource ? `# Source Resume Notes\n\n${baseSource.trim()}` : "",
    `# Tailored Resume Notes\n\n## Summary Suggestion\n${summary}`,
    `## Project Bullet Suggestions\n${toMarkdownList(bullets)}`,
    `## Skills to Emphasize\n${toMarkdownList(emphasize)}`,
    `## Skills and Gaps Not to Claim\n${toMarkdownList(avoid)}`,
  ].filter(Boolean).join("\n\n");
}

// ─── Improve Fit section ──────────────────────────────────────────────────────

function ImproveFitSection({ pack }: { pack: Pack }) {
  const profile = useProfileQuery(api.profile.get, {});
  const generateImprovements = useAction(api.improvements.generateImprovements);
  const applySelectedUpgrades = useAction(api.improvements.applySelectedUpgrades);
  const saveImprovements = useMutation(api.packs.saveImprovements);
  const applyUpgrades = useMutation(api.packs.applyUpgrades);

  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(
    new Set(pack.selectedUpgradeOptionIds ?? []),
  );

  const options = pack.upgradeOptions ?? [];
  const suggestedProjects = pack.suggestedProjects ?? [];
  const hasGenerated = options.length > 0 || suggestedProjects.length > 0;

  const handleGenerate = async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const result = await generateImprovements({
        missingSkills: pack.missingSkills,
        matchingSkills: pack.matchingSkills,
        jobTitle: pack.jobTitle ?? pack.generatedJobTitle ?? "this role",
        companyName: pack.companyName ?? pack.generatedCompany ?? "the company",
        resumeSummary: pack.resumeSummary,
        projectBullets: pack.projectBullets,
        candidateProjects: profile.projects.map((p) => ({
          name: p.name,
          description: p.description,
          techStack: p.techStack,
        })),
        candidateSkills: profile.skills,
      });
      await saveImprovements({
        id: pack._id,
        upgradeOptions: result.upgradeOptions,
        suggestedProjects: result.suggestedProjects,
      });
      toast.success("Improvement options generated!");
    } catch {
      toast.error("Failed to generate improvements. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const toggleOption = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const handleApply = async () => {
    if (selected.size === 0) { toast.error("Select at least one option to apply."); return; }
    const selectedOptions = options.filter((o) => selected.has(o.id));
    setApplying(true);
    try {
      const result = await applySelectedUpgrades({
        selectedOptions,
        currentResumeSummary: pack.improvedResumeSummary ?? pack.resumeSummary,
        currentProjectBullets: pack.improvedProjectBullets ?? pack.projectBullets,
        jobTitle: pack.jobTitle ?? pack.generatedJobTitle ?? "this role",
        companyName: pack.companyName ?? pack.generatedCompany ?? "the company",
        candidateSkills: profile?.skills ?? [],
      });
      await applyUpgrades({
        id: pack._id,
        selectedUpgradeOptionIds: Array.from(selected),
        improvedResumeSummary: result.improvedResumeSummary,
        improvedProjectBullets: result.improvedProjectBullets,
      });
      toast.success("Resume summary and project bullets updated!");
    } catch {
      toast.error("Failed to apply improvements.");
    } finally {
      setApplying(false);
    }
  };

  if (pack.missingSkills.length === 0) return null;

  return (
    <div className="space-y-4">
      <Card className="border-primary/20">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-accent" />
              Improve Fit
            </CardTitle>
            {!hasGenerated && (
              <Button size="sm" onClick={handleGenerate} disabled={loading || !profile} className="gap-1.5">
                {loading ? <><Spinner /> Generating...</> : <><Sparkles className="w-3.5 h-3.5" /> Generate Options</>}
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Honest, actionable ways to strengthen your application for this role.
            {!hasGenerated && " Click Generate to see options based on missing skills."}
          </p>
        </CardHeader>

        {hasGenerated && options.length > 0 && (
          <CardContent className="space-y-3">
            {/* Honest disclaimer */}
            <div className="flex items-start gap-2 text-xs text-muted-foreground bg-muted/40 rounded-lg p-3">
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <p>Select only options that are honestly true or that you plan to complete. Selecting "add_skill_if_true" confirms you actually have that skill.</p>
            </div>

            {options.map((opt) => {
              const Icon = upgradeTypeIcon[opt.type];
              const isSelected = selected.has(opt.id);
              return (
                <div
                  key={opt.id}
                  onClick={() => toggleOption(opt.id)}
                  className={cn(
                    "flex gap-3 rounded-lg border p-3.5 cursor-pointer transition-all",
                    isSelected
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-primary/40 hover:bg-muted/30",
                  )}
                >
                  {/* Checkbox */}
                  <div className={cn(
                    "w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 mt-0.5 transition-colors",
                    isSelected ? "bg-primary border-primary" : "border-muted-foreground",
                  )}>
                    {isSelected && <CheckCircle2 className="w-3 h-3 text-primary-foreground" />}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className={cn(
                        "inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full border",
                        upgradeTypeColor[opt.type],
                      )}>
                        <Icon className="w-3 h-3" />
                        {upgradeTypeLabel[opt.type]}
                      </span>
                      <Badge variant="outline" className="text-[11px] px-1.5 py-0">{opt.skill}</Badge>
                    </div>
                    <p className="text-sm font-medium">{opt.title}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{opt.action}</p>
                    <p className="text-xs text-amber-600 dark:text-amber-400 flex items-start gap-1 mt-1.5">
                      <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                      {opt.honestConstraint}
                    </p>
                  </div>
                </div>
              );
            })}

            <div className="flex items-center gap-3 pt-1">
              <Button
                onClick={handleApply}
                disabled={applying || selected.size === 0}
                size="sm"
                className="gap-1.5"
              >
                {applying ? <><Spinner /> Applying...</> : <><Wand2 className="w-3.5 h-3.5" /> Apply Selected Improvements</>}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleGenerate}
                disabled={loading}
                className="text-xs gap-1.5"
              >
                <Sparkles className="w-3 h-3" /> Regenerate
              </Button>
              {selected.size > 0 && (
                <span className="text-xs text-muted-foreground">{selected.size} selected</span>
              )}
            </div>

            {pack.improvedResumeSummary && (
              <div className="mt-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/10 p-3">
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 mb-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Improvements applied — see updated summary and bullets below
                </p>
              </div>
            )}
          </CardContent>
        )}
      </Card>

      {/* Suggested Projects */}
      {suggestedProjects.length > 0 && (
        <SuggestedProjectsSection projects={suggestedProjects} />
      )}
    </div>
  );
}

// ─── Suggested Projects section ───────────────────────────────────────────────

function SuggestedProjectsSection({ projects }: { projects: SuggestedProject[] }) {
  const [expanded, setExpanded] = useState<number | null>(null);

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Hammer className="w-4 h-4 text-accent" />
          Suggested Projects to Build
        </CardTitle>
        <p className="text-xs text-muted-foreground mt-1">
          Build these to legitimately add missing skills. Resume bullets are only for use <strong>after</strong> completing the project.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {projects.map((proj, i) => (
          <div key={i} className="border rounded-lg overflow-hidden">
            <button
              className="w-full flex items-center justify-between p-3.5 text-left hover:bg-muted/30 transition-colors"
              onClick={() => setExpanded(expanded === i ? null : i)}
            >
              <div>
                <p className="text-sm font-semibold">{proj.title}</p>
                <div className="flex flex-wrap gap-1 mt-1">
                  {proj.skills.map((s) => (
                    <span key={s} className="text-[11px] bg-secondary text-secondary-foreground px-1.5 py-0.5 rounded">{s}</span>
                  ))}
                </div>
              </div>
              {expanded === i
                ? <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" />
                : <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />}
            </button>

            {expanded === i && (
              <div className="border-t bg-muted/20 p-4 space-y-3">
                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Description</p>
                  <p className="text-sm">{proj.description}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">What to Build</p>
                  <p className="text-sm">{proj.whatToBuild}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">What to Push to GitHub</p>
                  <p className="text-sm">{proj.whatToGitHub}</p>
                </div>
                <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/10 p-3">
                  <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 mb-1 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" /> Resume bullet — add ONLY after completing
                  </p>
                  <p className="text-sm text-amber-800 dark:text-amber-300 font-mono">{proj.resumeBulletAfter}</p>
                  <CopyButton text={proj.resumeBulletAfter} label="Resume bullet" />
                </div>
              </div>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

// ─── Resume Export section ────────────────────────────────────────────────────

function ResumeTailorSection({ pack }: { pack: Pack }) {
  const profile = useProfileQuery(api.profile.get, {});
  const resumeVersion = useProfileQuery(
    api.resumeVersions.getById,
    pack.resumeVersionId ? { id: pack.resumeVersionId } : "skip",
  );
  const [exporting, setExporting] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const latexSource = resumeVersion?.latexSource ?? profile?.latexSource ?? "";
  const baseTextSource = resumeVersion?.markdownSource ?? resumeVersion?.rawText ?? profile?.resumeText ?? "";
  const isLatex = Boolean(latexSource);
  const draftBase = pack.tailorDraft ?? (isLatex ? latexSource : buildResumeTailorDraft(pack, baseTextSource));
  const suggestions = pack.latexSuggestions ?? [];
  const displaySuggestions = suggestions.length > 0
    ? suggestions
    : [
        {
          section: "Tailored summary suggestion",
          suggested: pack.improvedResumeSummary ?? pack.resumeSummary,
          reason: "Use this if it accurately reflects your real experience.",
        },
        {
          section: "Project bullet suggestions",
          suggested: (pack.improvedProjectBullets ?? pack.projectBullets).join("\n"),
          reason: "Use or adapt only the bullets that match completed work.",
        },
        {
          section: "Skills to emphasize",
          suggested: (pack.skillsToEmphasize ?? pack.matchingSkills).join(", "),
          reason: "These are already present in your profile or selected resume version.",
        },
        {
          section: "Skills and gaps not to claim",
          suggested: (pack.skillsNotToClaim ?? pack.missingSkills).join(", "),
          reason: "Do not add these as completed skills unless they are actually true.",
        },
      ].filter((item) => item.suggested.trim().length > 0);

  useEffect(() => {
    setDraft(draftBase);
  }, [draftBase]);

  if (!profile) return null;
  if (pack.resumeVersionId && resumeVersion === undefined) return null;

  const slug = (pack.companyName ?? pack.generatedCompany ?? "company")
    .toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");

  const handleExport = () => {
    const mode = isLatex ? "latex" : "markdown";
    setExporting(mode);
    try {
      const blob = new Blob([draft || draftBase], { type: isLatex ? "text/plain" : "text/markdown" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${slug}-resume-tailor.${isLatex ? "tex" : "md"}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(`Export failed: ${err instanceof Error ? err.message : "Unknown error"}`);
    } finally {
      setExporting(null);
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <FileCode className="w-4 h-4 text-accent" />
          Resume Tailor
        </CardTitle>
        <p className="text-xs text-muted-foreground mt-1">
          Suggestions and an editable draft for this application. Keep only changes that are true.
        </p>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap gap-2">
          <CopyButton text={draft || draftBase} label={isLatex ? "LaTeX draft" : "Resume draft"} />
          <Button
            variant="secondary"
            size="sm"
            className="gap-1.5"
            disabled={Boolean(exporting)}
            onClick={handleExport}
          >
            {exporting ? <Spinner /> : <FileCode className="w-3.5 h-3.5" />}
            {isLatex ? "Download .tex" : "Export Markdown"}
          </Button>
        </div>
        {displaySuggestions.length > 0 && (
          <div className="mt-4 space-y-2">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Suggested Changes</p>
            {displaySuggestions.map((suggestion, i) => (
              <div key={`${suggestion.section}-${i}`} className="rounded-lg border bg-muted/20 p-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-medium">{suggestion.section}</p>
                  <CopyButton text={suggestion.suggested} label="Suggested change" />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{suggestion.reason}</p>
                <pre className="mt-2 whitespace-pre-wrap rounded-md bg-background p-2 text-xs">{suggestion.suggested}</pre>
              </div>
            ))}
          </div>
        )}

        <div className="mt-4 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Resume Draft</p>
            <CopyButton text={draft || draftBase} label="Resume draft" />
          </div>
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={12}
            className="font-mono text-xs"
          />
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Main PackView ────────────────────────────────────────────────────────────

export default function PackView() {
  const { id } = useParams<{ id: string }>();
  const pack = useQuery(api.packs.getById, { id: id as Id<"applicationPacks"> });
  const updateStatus = useMutation(api.packs.updateStatus);
  const [notes, setNotes] = useState("");
  const [savingStatus, setSavingStatus] = useState(false);

  if (pack === undefined) {
    return (
      <div className="p-6 max-w-3xl mx-auto space-y-4">
        {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-32 rounded-xl" />)}
      </div>
    );
  }

  if (!pack) {
    return (
      <div className="p-6 text-center">
        <p className="text-muted-foreground">Pack not found.</p>
        <Button asChild variant="ghost" className="mt-4">
          <Link to="/tracker"><ArrowLeft className="w-4 h-4 mr-1" /> Back to Tracker</Link>
        </Button>
      </div>
    );
  }

  const handleStatusChange = async (status: typeof TRACKER_STATUSES[number]) => {
    setSavingStatus(true);
    try {
      await updateStatus({ id: pack._id, trackerStatus: status, notes: notes || pack.notes });
      toast.success("Status updated");
    } catch { toast.error("Failed to update status"); }
    finally { setSavingStatus(false); }
  };

  const generateMarkdown = () => {
    const summary = pack.improvedResumeSummary ?? pack.resumeSummary;
    const bullets = pack.improvedProjectBullets ?? pack.projectBullets;
    const answerSections = [
      ["Describe Yourself", pack.applicationAnswers.describeYourself],
      ["Why This Role?", pack.applicationAnswers.whyThisRole],
      ["Why This Company?", pack.applicationAnswers.whyThisCompany],
      ["Project You're Proud Of", pack.applicationAnswers.proudProject],
      ["Why Should We Hire You?", pack.applicationAnswers.whyShouldWeHire],
      ["Anything Else?", pack.applicationAnswers.additionalInfo],
    ].filter(([, value]) => Boolean(value));
    const suggestedProjects = pack.suggestedProjects ?? [];

    return `# Opportunity Workspace: ${pack.companyName || pack.generatedCompany} - ${pack.jobTitle || pack.generatedJobTitle}

Generated: ${new Date(pack._creationTime).toLocaleDateString()}
${pack.resumeVersionName ? `Generated using: ${pack.resumeVersionName}\n` : ""}

## Job Overview
- **Company:** ${pack.companyName || pack.generatedCompany || "Unknown"}
- **Role:** ${pack.jobTitle || pack.generatedJobTitle || "Unknown"}
- **Source:** ${pack.sourceType ?? "manual"}${pack.jobLink ? ` (${pack.jobLink})` : ""}

## Opportunity Decision
- **Action:** ${decisionAction(pack.fitCategory)}
- **Recommendation:** ${recommendation}

## Fit Analysis
- **Score:** ${pack.fitScore}/100
- **Category:** ${pack.fitCategory}
- **Reason:** ${pack.fitReason}

## Strong Signals
${toMarkdownList(strongSignals)}

## Skills Match
- **Matched Skills:** ${pack.matchingSkills.join(", ") || "None identified"}
- **Missing Required Skills:** ${pack.missingSkills.join(", ") || "None"}
- **Nice-to-Have Gaps:** ${niceToHaveGaps.join(", ") || "None identified"}
- **Transferable Skills:** ${transferableSkills.join(", ") || "None identified"}
- **Skills to Emphasize:** ${skillsToEmphasize.join(", ") || "None identified"}
- **Skills Not to Claim:** ${skillsNotToClaim.join(", ") || "None"}

${pack.riskWarnings.length > 0 ? `## Risk Warnings\n${pack.riskWarnings.map((warning) => `- ${warning}`).join("\n")}\n` : ""}

## Resume Tailor

### Summary Suggestion${pack.improvedResumeSummary ? " (Improved)" : ""}
${summary}

### Project Bullet Suggestions${pack.improvedProjectBullets ? " (Improved)" : ""}
${toMarkdownList(bullets)}

## Application Answers

${answerSections.map(([label, value]) => `### ${label}\n${value}`).join("\n\n")}

## Cover Note
${pack.coverNote}

${suggestedProjects.length > 0 ? `## Suggested Projects to Build\n${suggestedProjects.map((project) => [
  `### ${project.title}`,
  `- **Skills covered:** ${project.skills.join(", ")}`,
  `- **What to build:** ${project.whatToBuild}`,
  `- **GitHub deliverable:** ${project.whatToGitHub}`,
  `- **Resume bullet after completion only:** ${project.resumeBulletAfter}`,
].join("\n")).join("\n\n")}\n` : ""}

## Application Checklist
${pack.checklist.map((item) => `- [ ] ${item}`).join("\n")}
`;
  };

  const downloadMarkdown = () => {
    const blob = new Blob([generateMarkdown()], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `apply-pilot-${(pack.companyName || pack.generatedCompany || "pack").toLowerCase().replace(/\s+/g, "-")}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const scoreColor =
    pack.fitScore >= 80 ? "text-emerald-600 dark:text-emerald-400" :
    pack.fitScore >= 60 ? "text-blue-600 dark:text-blue-400" :
    pack.fitScore >= 40 ? "text-amber-600 dark:text-amber-400" :
    "text-red-600 dark:text-red-400";

  const displaySummary = pack.improvedResumeSummary ?? pack.resumeSummary;
  const displayBullets = pack.improvedProjectBullets ?? pack.projectBullets;
  const recommendation = pack.recommendation ?? fallbackRecommendation(pack);
  const strongSignals = pack.strongSignals && pack.strongSignals.length > 0
    ? pack.strongSignals
    : strongSignalFallback(pack);
  const niceToHaveGaps = pack.niceToHaveGaps ?? [];
  const transferableSkills = pack.transferableSkills ?? [];
  const skillsToEmphasize = pack.skillsToEmphasize ?? pack.matchingSkills;
  const skillsNotToClaim = pack.skillsNotToClaim ?? pack.missingSkills;

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-5">
      {/* Header */}
      <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="flex items-start gap-4">
        <Button variant="ghost" size="sm" asChild className="shrink-0">
          <Link to="/tracker"><ArrowLeft className="w-4 h-4" /></Link>
        </Button>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Opportunity Workspace</p>
          <h1 className="text-xl font-bold truncate">{pack.companyName || pack.generatedCompany}</h1>
          <p className="text-muted-foreground text-sm">
            {pack.jobTitle || pack.generatedJobTitle} · {formatDistanceToNow(new Date(pack._creationTime), { addSuffix: true })}
          </p>
          {pack.resumeVersionName && (
            <p className="text-xs text-muted-foreground mt-0.5">Generated using: {pack.resumeVersionName}</p>
          )}
          {pack.jobLink && (
            <a href={pack.jobLink} target="_blank" rel="noopener noreferrer" className="text-xs text-accent hover:underline flex items-center gap-1 mt-0.5">
              <ExternalLink className="w-3 h-3" /> View job posting
            </a>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <CopyButton text={generateMarkdown()} label="Markdown" />
          <Button variant="secondary" size="sm" onClick={downloadMarkdown} className="gap-1.5">
            <Download className="w-3.5 h-3.5" /> Export MD
          </Button>
        </div>
      </motion.div>

      {/* Fit Score */}
      <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.05 }}>
        <Card className={`border-2 ${fitColors[pack.fitCategory]}`}>
          <CardContent className="p-5">
            <div className="flex items-center gap-5">
              <div className="text-center">
                <div className={`text-5xl font-black ${scoreColor}`}>{pack.fitScore}</div>
                <div className="text-xs text-muted-foreground mt-0.5">out of 100</div>
              </div>
              <div className="flex-1">
                <span className={`text-lg font-bold ${scoreColor}`}>{pack.fitCategory}</span>
                <p className="text-sm text-muted-foreground mt-1">{pack.fitReason}</p>
                <p className="text-sm font-medium mt-2">{recommendation}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      <Section title="Opportunity Decision">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-lg border bg-muted/20 p-3">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Action</p>
            <p className="mt-1 text-sm font-semibold">{decisionAction(pack.fitCategory)}</p>
          </div>
          <div className="rounded-lg border bg-muted/20 p-3">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Category</p>
            <p className="mt-1 text-sm font-semibold">{pack.fitCategory}</p>
          </div>
          <div className="rounded-lg border bg-muted/20 p-3">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Score</p>
            <p className="mt-1 text-sm font-semibold">{pack.fitScore}/100</p>
          </div>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">{recommendation}</p>
      </Section>

      {strongSignals.length > 0 && (
        <Section title="Strong Signals">
          <ul className="space-y-2">
            {strongSignals.slice(0, 3).map((signal, i) => (
              <li key={i} className="flex items-start gap-2 text-sm">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                {signal}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {/* Status */}
      <Card>
        <CardContent className="p-4 flex items-center gap-3 flex-wrap">
          <span className="text-sm font-medium">Application Status:</span>
          <Select value={pack.trackerStatus} onValueChange={handleStatusChange} disabled={savingStatus}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              {TRACKER_STATUSES.map((s) => (
                <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {/* Skills */}
      <Section title="Skills Analysis">
        <div className="space-y-3">
          <div>
            <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400 mb-1.5 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> Matched Skills ({pack.matchingSkills.length})
            </p>
            {pack.matchingSkills.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {pack.matchingSkills.map((s) => (
                  <Badge key={s} className="bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400 border-0 text-xs">{s}</Badge>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">None identified.</p>
            )}
          </div>
          <div>
            <p className="text-xs font-medium text-red-600 dark:text-red-400 mb-1.5 flex items-center gap-1">
              <XCircle className="w-3.5 h-3.5" /> Missing Required Skills ({pack.missingSkills.length})
            </p>
            {pack.missingSkills.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {pack.missingSkills.map((s) => (
                  <Badge key={s} className="bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400 border-0 text-xs">{s}</Badge>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">None identified.</p>
            )}
          </div>
          <div>
            <p className="text-xs font-medium text-amber-600 dark:text-amber-400 mb-1.5 flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" /> Nice-to-Have Gaps ({niceToHaveGaps.length})
            </p>
            {niceToHaveGaps.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {niceToHaveGaps.map((s) => (
                  <Badge key={s} className="bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400 border-0 text-xs">{s}</Badge>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">None identified.</p>
            )}
          </div>
          <div>
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400 mb-1.5 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> Transferable Skills ({transferableSkills.length})
            </p>
            {transferableSkills.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {transferableSkills.map((s) => (
                  <Badge key={s} className="bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400 border-0 text-xs">{s}</Badge>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">None identified.</p>
            )}
          </div>
        </div>
      </Section>

      {/* Risk warnings */}
      {pack.riskWarnings.length > 0 && (
        <Card className="border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/10">
          <CardContent className="p-4">
            <p className="text-sm font-medium text-amber-700 dark:text-amber-400 flex items-center gap-1.5 mb-2">
              <AlertTriangle className="w-4 h-4" /> Risk Warnings
            </p>
            <ul className="space-y-1">
              {pack.riskWarnings.map((w, i) => (
                <li key={i} className="text-sm text-amber-700 dark:text-amber-400">{w}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {/* ── Improve Fit ── */}
      <ImproveFitSection pack={pack} />

      {/* Resume summary */}
      <Section title={pack.improvedResumeSummary ? "Resume Summary (Improved)" : "Tailored Resume Summary"} copyText={displaySummary}>
        <p className="text-sm leading-relaxed">{displaySummary}</p>
      </Section>

      {/* Project bullets */}
      <Section title={pack.improvedProjectBullets ? "Project Bullets (Improved)" : "Tailored Project Bullets"} copyText={displayBullets.join("\n")}>
        <ul className="space-y-2">
          {displayBullets.map((bullet, i) => (
            <li key={i} className="text-sm leading-relaxed">{bullet}</li>
          ))}
        </ul>
      </Section>

      {/* Application answers */}
      <Card>
        <CardHeader className="pb-3 flex-row items-center justify-between">
          <CardTitle className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Common Application Answers</CardTitle>
          <CopyButton
            text={Object.entries(pack.applicationAnswers)
              .filter(([, v]) => Boolean(v))
              .map(([k, v]) => `${k.replace(/([A-Z])/g, " $1").trim()}:\n${v}`)
              .join("\n\n")}
            label="All Answers"
          />
        </CardHeader>
        <CardContent className="space-y-4">
          {[
            { label: "Tell me about yourself", text: pack.applicationAnswers.describeYourself },
            { label: "Why this role?", text: pack.applicationAnswers.whyThisRole },
            { label: "Why this company?", text: pack.applicationAnswers.whyThisCompany },
            { label: "A project you're proud of", text: pack.applicationAnswers.proudProject },
            { label: "Why should we hire you?", text: pack.applicationAnswers.whyShouldWeHire },
            { label: "Anything else you'd like to mention?", text: pack.applicationAnswers.additionalInfo },
          ].filter((item) => Boolean(item.text)).map(({ label, text }) => (
            <div key={label} className="space-y-1">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-muted-foreground">{label}</p>
                <CopyButton text={text ?? ""} label={label} />
              </div>
              <p className="text-sm bg-muted/40 rounded-lg p-3 leading-relaxed">
                {text}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Cover note */}
      <Section title="Cover Note" copyText={pack.coverNote}>
        <p className="text-sm leading-relaxed whitespace-pre-wrap">{pack.coverNote}</p>
      </Section>

      {/* Checklist */}
      <Section title="Application Checklist">
        <ul className="space-y-2">
          {pack.checklist.map((item, i) => (
            <li key={i} className="flex items-start gap-2 text-sm">
              <span className="w-4 h-4 rounded border border-border flex items-center justify-center shrink-0 mt-0.5" />
              {item}
            </li>
          ))}
        </ul>
      </Section>

      {/* ── Resume Export ── */}
      <ResumeTailorSection pack={pack} />

      {/* Notes */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Your Notes</CardTitle>
        </CardHeader>
        <CardContent>
          <Textarea
            defaultValue={pack.notes ?? ""}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Add notes about this application..."
            rows={3}
          />
          <Button
            size="sm" variant="secondary" className="mt-2"
            onClick={async () => {
              await updateStatus({ id: pack._id, trackerStatus: pack.trackerStatus, notes });
              toast.success("Notes saved");
            }}
          >
            Save Notes
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
