import { useEffect, useState } from "react";
import { useQuery, useMutation, useAction } from "convex/react";
import { api } from "@/convex/_generated/api.js";
import type { Doc } from "@/convex/_generated/dataModel.d.ts";
import { useNavigate, Link } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Textarea } from "@/components/ui/textarea.tsx";
import { Label } from "@/components/ui/label.tsx";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card.tsx";
import { Spinner } from "@/components/ui/spinner.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select.tsx";
import {
  AlertCircle, Sparkles, Link2, FileText,
  CheckCircle2, AlertTriangle, XCircle, ArrowRight,
  ArrowLeft, RotateCcw, Building2, MapPin, Clock, Briefcase,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { cn } from "@/lib/utils.ts";

// ─── Types ───────────────────────────────────────────────────────────────────

type Tab = "url" | "manual";
type Step = "input" | "review" | "generating";

type ExtractedJob = {
  jobTitle: string;
  companyName: string;
  location: string;
  experienceRequired: string;
  employmentType: string;
  jobDescription: string;
  requiredSkills: string[];
  applyUrl: string;
  status: "success" | "partial" | "failed";
  warnings: string[];
  platform: string;
};

type ReviewData = {
  jobTitle: string;
  companyName: string;
  location: string;
  experienceRequired: string;
  jobDescription: string;
  jobLink: string;
  sourceType: "manual" | "url";
  extractedJob?: ExtractedJob;
};

type ResumeVersionOption = Pick<Doc<"resumeVersions">, "_id" | "name" | "isDefault" | "sourceType">;

type ProfileForPack = {
  name: string;
  email?: string;
  location?: string;
  linkedin?: string;
  github?: string;
  education?: string;
  graduationYear?: string;
  skills: string[];
  projects: {
    name: string;
    description: string;
    techStack?: string;
    link?: string;
  }[];
  internships: {
    company: string;
    role: string;
    duration: string;
    description: string;
  }[];
  preferredRoles: string[];
  preferredLocations: string[];
  rolesToAvoid: string[];
  skillsNotToFake: string[];
  salaryExpectation?: string;
  noticePeriod?: string;
  resumeText?: string;
};

type ResumeSnapshot = Partial<Omit<ProfileForPack, "resumeText">>;

// ─── Helpers ─────────────────────────────────────────────────────────────────

const PLATFORM_LABELS: Record<string, string> = {
  lever: "Lever",
  greenhouse: "Greenhouse",
  wellfound: "Wellfound",
  yc: "YC Jobs",
  workday: "Workday",
  generic: "Company Website",
};

const SOURCE_LABELS: Record<string, string> = {
  uploaded: "Uploaded",
  pasted: "Pasted",
  latex: "LaTeX",
  markdown: "Markdown",
  imported: "Imported",
};

function chooseArray<T>(value: T[] | undefined, fallback: T[]): T[] {
  return value && value.length > 0 ? value : fallback;
}

function buildProfileForPack(
  profile: ProfileForPack,
  resumeVersion?: Doc<"resumeVersions">,
): ProfileForPack {
  const snapshot = resumeVersion?.parsedProfileSnapshot as ResumeSnapshot | undefined;

  return {
    name: snapshot?.name || profile.name,
    email: snapshot?.email || profile.email,
    location: snapshot?.location || profile.location,
    linkedin: snapshot?.linkedin || profile.linkedin,
    github: snapshot?.github || profile.github,
    education: snapshot?.education || profile.education,
    graduationYear: snapshot?.graduationYear || profile.graduationYear,
    skills: chooseArray(snapshot?.skills, profile.skills),
    projects: chooseArray(snapshot?.projects, profile.projects),
    internships: chooseArray(snapshot?.internships, profile.internships),
    preferredRoles: chooseArray(snapshot?.preferredRoles, profile.preferredRoles),
    preferredLocations: chooseArray(snapshot?.preferredLocations, profile.preferredLocations),
    rolesToAvoid: chooseArray(snapshot?.rolesToAvoid, profile.rolesToAvoid),
    skillsNotToFake: chooseArray(snapshot?.skillsNotToFake, profile.skillsNotToFake),
    salaryExpectation: snapshot?.salaryExpectation || profile.salaryExpectation,
    noticePeriod: snapshot?.noticePeriod || profile.noticePeriod,
    resumeText: resumeVersion?.rawText || resumeVersion?.markdownSource || profile.resumeText,
  };
}

function ExtractionStatusBadge({ status, platform }: { status: ExtractedJob["status"]; platform: string }) {
  const platformLabel = PLATFORM_LABELS[platform] ?? "Website";
  if (status === "success") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/20 px-2.5 py-1 rounded-full border border-emerald-200 dark:border-emerald-800">
        <CheckCircle2 className="w-3.5 h-3.5" /> Job details found · {platformLabel}
      </span>
    );
  }
  if (status === "partial") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 px-2.5 py-1 rounded-full border border-amber-200 dark:border-amber-800">
        <AlertTriangle className="w-3.5 h-3.5" /> Partial extraction · {platformLabel}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-900/20 px-2.5 py-1 rounded-full border border-red-200 dark:border-red-800">
      <XCircle className="w-3.5 h-3.5" /> Could not read page · {platformLabel}
    </span>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function UrlImportTab({
  onExtracted,
}: {
  onExtracted: (job: ExtractedJob) => void;
}) {
  const importJob = useAction(api.jobImport.importJobFromUrl);
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleImport = async () => {
    setError("");
    if (!url.trim()) { setError("Please paste a job URL."); return; }
    try { new URL(url); } catch { setError("Please enter a valid URL (starting with https://)."); return; }

    setLoading(true);
    try {
      const result = await importJob({ url: url.trim() });
      if (result.status === "failed") {
        setError(result.warnings[0] ?? "Could not extract job details from this page.");
        return;
      }
      onExtracted(result as ExtractedJob);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>Job URL</Label>
        <div className="flex gap-2">
          <Input
            value={url}
            onChange={(e) => { setUrl(e.target.value); setError(""); }}
            placeholder="https://jobs.lever.co/company/job-id"
            type="url"
            className="flex-1 font-mono text-sm"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void handleImport(); } }}
            disabled={loading}
          />
          <Button onClick={handleImport} disabled={loading || !url.trim()} className="gap-2 shrink-0">
            {loading ? <><Spinner /> Reading...</> : <><Link2 className="w-4 h-4" /> Import</>}
          </Button>
        </div>
        {error && (
          <div className="flex items-start gap-2 text-sm text-destructive bg-destructive/5 rounded-lg p-3 border border-destructive/20">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <p>{error}</p>
          </div>
        )}
      </div>

      <div className="rounded-lg border border-dashed border-border bg-muted/30 p-4 space-y-2">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Works best with</p>
        <div className="flex flex-wrap gap-2">
          {["Lever", "Greenhouse", "Wellfound", "YC Jobs", "Company career pages"].map((p) => (
            <span key={p} className="text-xs bg-background border rounded-full px-2.5 py-1">{p}</span>
          ))}
        </div>
        <p className="text-xs text-muted-foreground pt-1">
          LinkedIn, Naukri, and Indeed don't support automated extraction — use the Paste Description tab for those.
        </p>
      </div>
    </div>
  );
}

function ManualDescTab({
  onReady,
}: {
  onReady: (data: { jobTitle: string; companyName: string; jobDescription: string; jobLink: string }) => void;
}) {
  const [jobDescription, setJobDescription] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [jobLink, setJobLink] = useState("");
  const [error, setError] = useState("");

  const handleContinue = () => {
    if (jobDescription.trim().length < 50) {
      setError("Please paste a full job description (at least 50 characters).");
      return;
    }
    onReady({ jobTitle, companyName, jobDescription, jobLink });
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label>Job Description <span className="text-destructive">*</span></Label>
        <Textarea
          value={jobDescription}
          onChange={(e) => { setJobDescription(e.target.value); setError(""); }}
          placeholder={`Paste the full job posting here...\n\nExample:\nWe are looking for a Business Analyst to join our team...\nRequirements:\n- 0-2 years experience\n- Strong analytical skills\n- SQL and Excel proficiency`}
          rows={10}
          className="font-mono text-sm"
        />
        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label>Company Name</Label>
          <Input value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="Accenture, TCS, Flipkart..." />
        </div>
        <div className="space-y-1.5">
          <Label>Job Title</Label>
          <Input value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} placeholder="Business Analyst, Associate Engineer..." />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label>Job Link (optional)</Label>
        <Input value={jobLink} onChange={(e) => setJobLink(e.target.value)} placeholder="https://careers.company.com/..." type="url" />
      </div>

      <Button onClick={handleContinue} size="lg" className="w-full gap-2">
        Review & Generate <ArrowRight className="w-4 h-4" />
      </Button>
    </div>
  );
}

function ReviewScreen({
  data,
  onEdit,
  onGenerate,
  generating,
  resumeVersions,
  selectedResumeVersionId,
  onResumeVersionChange,
}: {
  data: ReviewData;
  onEdit: (updated: ReviewData) => void;
  onGenerate: () => void;
  generating: boolean;
  resumeVersions: ResumeVersionOption[];
  selectedResumeVersionId: string;
  onResumeVersionChange: (id: string) => void;
}) {
  const extracted = data.extractedJob;
  const isPartial = extracted?.status === "partial";

  return (
    <div className="space-y-5">
      {/* Status banner */}
      {extracted && (
        <div className="flex items-center gap-3 flex-wrap">
          <ExtractionStatusBadge status={extracted.status} platform={extracted.platform} />
          {isPartial && (
            <p className="text-xs text-muted-foreground">Review and edit the extracted details before generating.</p>
          )}
        </div>
      )}

      {/* Warnings */}
      {extracted?.warnings && extracted.warnings.length > 0 && (
        <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/10 p-4 space-y-1">
          {extracted.warnings.map((w, i) => (
            <p key={i} className="text-sm text-amber-700 dark:text-amber-400 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />{w}
            </p>
          ))}
        </div>
      )}

      {/* Editable fields */}
      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base flex items-center gap-2">
            <Building2 className="w-4 h-4 text-accent" /> Job Details
          </CardTitle>
          <CardDescription>Review and edit before generating your application pack.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Job Title</Label>
              <Input
                value={data.jobTitle}
                onChange={(e) => onEdit({ ...data, jobTitle: e.target.value })}
                placeholder="Business Analyst, Software Engineer..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>Company Name</Label>
              <Input
                value={data.companyName}
                onChange={(e) => onEdit({ ...data, companyName: e.target.value })}
                placeholder="Company name"
              />
            </div>
          </div>

          {(data.location || extracted) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" /> Location</Label>
                <Input
                  value={data.location}
                  onChange={(e) => onEdit({ ...data, location: e.target.value })}
                  placeholder="Bangalore, Remote, Hybrid..."
                />
              </div>
              <div className="space-y-1.5">
                <Label className="flex items-center gap-1.5"><Clock className="w-3.5 h-3.5" /> Experience Required</Label>
                <Input
                  value={data.experienceRequired}
                  onChange={(e) => onEdit({ ...data, experienceRequired: e.target.value })}
                  placeholder="0-2 years, Fresher..."
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <Label className="flex items-center gap-1.5"><Link2 className="w-3.5 h-3.5" /> Job Link</Label>
            <Input
              value={data.jobLink}
              onChange={(e) => onEdit({ ...data, jobLink: e.target.value })}
              placeholder="https://..."
              type="url"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base flex items-center gap-2">
            <FileText className="w-4 h-4 text-accent" /> Resume Version
          </CardTitle>
          <CardDescription>
            Choose which saved resume version should be used for this opportunity.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {resumeVersions.length > 0 ? (
            <Select value={selectedResumeVersionId} onValueChange={onResumeVersionChange}>
              <SelectTrigger>
                <SelectValue placeholder="Select resume version" />
              </SelectTrigger>
              <SelectContent>
                {resumeVersions.map((version) => (
                  <SelectItem key={version._id} value={version._id}>
                    {version.name}{version.isDefault ? " (Default)" : ""} - {SOURCE_LABELS[version.sourceType]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <p className="text-sm text-muted-foreground">
              Using the current candidate profile and resume text. Save versions from Profile to switch between resumes.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Skills found */}
      {extracted?.requiredSkills && extracted.requiredSkills.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2 text-muted-foreground font-semibold uppercase tracking-wide">
              <Briefcase className="w-3.5 h-3.5" /> Skills found in JD
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-1.5">
              {extracted.requiredSkills.map((s) => (
                <Badge key={s} variant="secondary" className="text-xs">{s}</Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* JD preview */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <FileText className="w-4 h-4 text-accent" /> Job Description
          </CardTitle>
          <CardDescription>
            {data.jobDescription.length} characters extracted.
            {data.jobDescription.length < 300 && (
              <span className="text-amber-600 dark:text-amber-400"> Consider adding more detail for better results.</span>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Textarea
            value={data.jobDescription}
            onChange={(e) => onEdit({ ...data, jobDescription: e.target.value })}
            rows={10}
            className="font-mono text-sm"
            placeholder="Job description text..."
          />
        </CardContent>
      </Card>

      <Button
        onClick={onGenerate}
        disabled={generating || data.jobDescription.trim().length < 50}
        size="lg"
        className="w-full gap-2"
      >
        {generating ? (
          <><Spinner /> Analyzing and generating pack...</>
        ) : (
          <><Sparkles className="w-4 h-4" /> Generate Application Pack</>
        )}
      </Button>
      {generating && (
        <p className="text-center text-sm text-muted-foreground animate-pulse">
          Scoring fit, matching skills, writing tailored content — this takes ~10 seconds
        </p>
      )}
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function NewPack() {
  const profile = useQuery(api.profile.get, {});
  const resumeVersions = useQuery(api.resumeVersions.list, {});
  const generatePack = useAction(api.ai.generateApplicationPack);
  const savePack = useMutation(api.packs.save);
  const navigate = useNavigate();

  const [tab, setTab] = useState<Tab>("url");
  const [step, setStep] = useState<Step>("input");
  const [reviewData, setReviewData] = useState<ReviewData | null>(null);
  const [generating, setGenerating] = useState(false);
  const [selectedResumeVersionId, setSelectedResumeVersionId] = useState<string>("current");

  useEffect(() => {
    if (!resumeVersions) return;
    if (resumeVersions.length === 0) {
      setSelectedResumeVersionId("current");
      return;
    }

    const selectedExists = resumeVersions.some((version) => version._id === selectedResumeVersionId);
    if (selectedResumeVersionId === "current" || !selectedExists) {
      const defaultVersion = resumeVersions.find((version) => version.isDefault) ?? resumeVersions[0];
      setSelectedResumeVersionId(defaultVersion._id);
    }
  }, [resumeVersions, selectedResumeVersionId]);

  const handleExtracted = (job: ExtractedJob) => {
    setReviewData({
      jobTitle: job.jobTitle,
      companyName: job.companyName,
      location: job.location,
      experienceRequired: job.experienceRequired,
      jobDescription: job.jobDescription,
      jobLink: job.applyUrl,
      sourceType: "url",
      extractedJob: job,
    });
    setStep("review");
  };

  const handleManualReady = (data: { jobTitle: string; companyName: string; jobDescription: string; jobLink: string }) => {
    setReviewData({
      jobTitle: data.jobTitle,
      companyName: data.companyName,
      location: "",
      experienceRequired: "",
      jobDescription: data.jobDescription,
      jobLink: data.jobLink,
      sourceType: "manual",
    });
    setStep("review");
  };

  const handleGenerate = async () => {
    if (!reviewData || !profile) return;

    const selectedResumeVersion = resumeVersions?.find((version) => version._id === selectedResumeVersionId);
    const profileForGeneration = buildProfileForPack(profile, selectedResumeVersion);

    setGenerating(true);
    try {
      const result = await generatePack({
        jobDescription: reviewData.jobDescription,
        companyName: reviewData.companyName || undefined,
        jobTitle: reviewData.jobTitle || undefined,
        profile: profileForGeneration,
      });

      const id = await savePack({
        jobDescription: reviewData.jobDescription,
        companyName: reviewData.companyName || undefined,
        jobTitle: reviewData.jobTitle || undefined,
        jobLink: reviewData.jobLink || undefined,
        resumeVersionId: selectedResumeVersion?._id,
        resumeVersionName: selectedResumeVersion?.name,
        sourceType: reviewData.sourceType,
        sourceUrl: reviewData.sourceType === "url" ? reviewData.jobLink || undefined : undefined,
        extractionStatus: reviewData.extractedJob?.status,
        extractionWarnings: reviewData.extractedJob?.warnings,
        generatedJobTitle: result.generatedJobTitle,
        generatedCompany: result.generatedCompany,
        fitScore: result.fitScore,
        fitCategory: result.fitCategory,
        fitReason: result.fitReason,
        requiredSkills: result.requiredSkills,
        matchingSkills: result.matchingSkills,
        missingSkills: result.missingSkills,
        riskWarnings: result.riskWarnings,
        strongSignals: result.strongSignals,
        niceToHaveGaps: result.niceToHaveGaps,
        transferableSkills: result.transferableSkills,
        recommendation: result.recommendation,
        skillsToEmphasize: result.skillsToEmphasize,
        skillsNotToClaim: result.skillsNotToClaim,
        resumeSummary: result.resumeSummary,
        projectBullets: result.projectBullets,
        applicationAnswers: result.applicationAnswers,
        coverNote: result.coverNote,
        checklist: result.checklist,
      });

      toast.success("Application pack generated!");
      navigate(`/pack/${id}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Generation failed. Please try again.";
      toast.error(message);
      setGenerating(false);
    }
  };

  // ── Loading / guard states ──

  if (profile === undefined) {
    return <div className="flex items-center justify-center h-full"><Spinner /></div>;
  }

  if (profile === null) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <Card className="border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/20">
          <CardContent className="p-6 flex gap-4">
            <AlertCircle className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-amber-800 dark:text-amber-300">Profile required first</p>
              <p className="text-sm text-amber-700 dark:text-amber-400 mt-1">
                You need a candidate profile before generating application packs.
              </p>
              <Button asChild size="sm" className="mt-3">
                <Link to="/profile">Set up my profile</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ── Main render ──

  return (
    <div className="p-6 max-w-2xl mx-auto space-y-6">
      {/* Header */}
      <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}>
        {step === "review" ? (
          <div className="flex items-start gap-3">
            <Button
              variant="ghost"
              size="sm"
              className="shrink-0 mt-0.5"
              onClick={() => { setStep("input"); setGenerating(false); }}
            >
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold">Review Job Details</h1>
              <p className="text-muted-foreground mt-1">
                Confirm the extracted details are correct before generating your pack.
              </p>
            </div>
          </div>
        ) : (
          <>
            <h1 className="text-2xl font-bold">Apply to a Job</h1>
            <p className="text-muted-foreground mt-1">
              Paste a job link or description. ApplyPilot will prepare a tailored, honest application pack.
            </p>
          </>
        )}
      </motion.div>

      <AnimatePresence mode="wait">
        {step === "input" && (
          <motion.div
            key="input"
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 12 }}
            transition={{ duration: 0.2 }}
          >
            {/* Tab switcher */}
            <div className="flex gap-1 p-1 bg-muted rounded-lg mb-5 w-fit">
              {(["url", "manual"] as Tab[]).map((t) => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={cn(
                    "flex items-center gap-1.5 px-4 py-2 rounded-md text-sm font-medium transition-all",
                    tab === t
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t === "url" ? <Link2 className="w-3.5 h-3.5" /> : <FileText className="w-3.5 h-3.5" />}
                  {t === "url" ? "Job Link" : "Paste Description"}
                </button>
              ))}
            </div>

            <Card>
              <CardContent className="p-5">
                {tab === "url" ? (
                  <UrlImportTab onExtracted={handleExtracted} />
                ) : (
                  <ManualDescTab onReady={handleManualReady} />
                )}
              </CardContent>
            </Card>
          </motion.div>
        )}

        {step === "review" && reviewData && (
          <motion.div
            key="review"
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }}
            transition={{ duration: 0.2 }}
          >
            <ReviewScreen
              data={reviewData}
              onEdit={setReviewData}
              onGenerate={handleGenerate}
              generating={generating}
              resumeVersions={resumeVersions ?? []}
              selectedResumeVersionId={selectedResumeVersionId}
              onResumeVersionChange={setSelectedResumeVersionId}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
