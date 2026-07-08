import { useRef, useState } from "react";
import { useAction } from "convex/react";
import { api } from "@/convex/_generated/api.js";
import { extractTextFromFile } from "@/lib/resume-extractor.ts";
import { Button } from "@/components/ui/button.tsx";
import { Spinner } from "@/components/ui/spinner.tsx";
import {
  Upload, CheckCircle2, AlertTriangle, FileText, RotateCcw, Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils.ts";

export type ParsedResumeFields = {
  name: string;
  email: string;
  phone: string;
  location: string;
  education: string;
  graduationYear: string;
  skills: string[];
  projects: Array<{ name: string; description: string; techStack: string; link: string }>;
  internships: Array<{ company: string; role: string; duration: string; description: string }>;
  linkedin: string;
  github: string;
  portfolio?: string;
  resumeText: string;
  confidence: "high" | "medium" | "low";
  warnings: string[];
  parserMode: "ai" | "standard";
  provider?: "gemini" | "openai" | "openrouter" | "mistral" | "hercules" | "standard";
  model?: string;
  cacheHit?: boolean;
  aiStatus?: "standard_only" | "used" | "cached" | "unavailable" | "disabled" | "limit_reached" | "monthly_limit_reached" | "failed";
  message?: string;
};

type ParseState =
  | { status: "idle" }
  | { status: "reading" }
  | { status: "parsing" }
  | { status: "done"; fields: ParsedResumeFields; fileName: string }
  | { status: "error"; message: string };

type Props = {
  onParsed: (fields: ParsedResumeFields) => void;
};

const ACCEPTED = ".pdf,.docx,.txt";
const MAX_SIZE_MB = 5;
const PARSE_SUCCESS_COPY = "Resume parsed successfully. Review the extracted details before saving.";
const PARSE_LOW_CONFIDENCE_COPY = "We extracted some details, but please review carefully.";
const STANDARD_PARSE_COPY = "Review extracted details before saving.";
const PROVIDER_LABELS: Record<NonNullable<ParsedResumeFields["provider"]>, string> = {
  gemini: "Gemini",
  openai: "OpenAI",
  openrouter: "OpenRouter",
  mistral: "Mistral",
  hercules: "Hercules",
  standard: "Standard",
};
const TECHNICAL_WARNING_PATTERNS = [
  /HERCULES_API_KEY/i,
  /Convex environment/i,
  /AI parsing unavailable/i,
  /API key missing/i,
  /AI parser failed/i,
];

export function ResumeUploader({ onParsed }: Props) {
  const parseResume = useAction(api.resumeParser.parseResumeText);
  const improveResumeParse = useAction(api.resumeParser.improveResumeParseWithAI);
  const [state, setState] = useState<ParseState>({ status: "idle" });
  const [dragging, setDragging] = useState(false);
  const [aiParsing, setAiParsing] = useState(false);
  const [aiNotice, setAiNotice] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    if (file.size > MAX_SIZE_MB * 1024 * 1024) {
      setState({ status: "error", message: `File is too large. Maximum size is ${MAX_SIZE_MB} MB.` });
      return;
    }

    setState({ status: "reading" });
    setAiNotice("");

    const extracted = await extractTextFromFile(file);
    if (!extracted.ok) {
      setState({ status: "error", message: extracted.error });
      return;
    }

    setState({ status: "parsing" });

    try {
      const parsed = await parseResume({ resumeText: extracted.text });
      const fields = toParsedResumeFields(parsed, extracted.text);
      setState({ status: "done", fields, fileName: file.name });
      onParsed(fields);
    } catch (err) {
      setState({
        status: "error",
        message: err instanceof Error ? err.message : "Parsing failed. Please paste your resume manually.",
      });
    }
  };

  const handleImproveWithAI = async () => {
    if (state.status !== "done" || aiParsing) return;

    setAiParsing(true);
    setAiNotice("");
    try {
      const parsed = await improveResumeParse({ resumeText: state.fields.resumeText });
      const fields = toParsedResumeFields(parsed, state.fields.resumeText);
      setState({ status: "done", fields, fileName: state.fileName });
      setAiNotice(fields.message ?? "");
      onParsed(fields);
    } catch {
      setAiNotice("AI parser could not run. Standard parser was used.");
    } finally {
      setAiParsing(false);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handleFile(file);
    // Reset input so same file can be re-uploaded
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) void handleFile(file);
  };

  const reset = () => {
    setState({ status: "idle" });
    setAiNotice("");
    setAiParsing(false);
    if (inputRef.current) inputRef.current.value = "";
  };

  // ── Render states ──

  if (state.status === "reading" || state.status === "parsing") {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-dashed border-border bg-muted/30 p-5">
        <Spinner />
        <div>
          <p className="text-sm font-medium">
            {state.status === "reading" ? "Reading resume..." : "Extracting your details..."}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {state.status === "reading" ? "Opening your file" : "Using the standard parser first"}
          </p>
        </div>
      </div>
    );
  }

  if (state.status === "done") {
    const { fields, fileName } = state;
    const confidenceColor =
      fields.confidence === "high" ? "text-emerald-600 dark:text-emerald-400" :
      fields.confidence === "medium" ? "text-amber-600 dark:text-amber-400" :
      "text-red-600 dark:text-red-400";
    const isAIParser = fields.parserMode === "ai";
    const providerLabel = fields.provider ? PROVIDER_LABELS[fields.provider] : undefined;
    const modelLabel = fields.model ? ` · ${fields.model}` : "";
    const cachedLabel = fields.cacheHit ? " · cached" : "";
    const parserLabel = isAIParser && providerLabel
      ? `AI parser · ${providerLabel}${modelLabel}${cachedLabel}`
      : isAIParser
        ? `AI parser${modelLabel}${cachedLabel}`
        : "Standard parser";
    const parserMessage =
      fields.message ??
      (!isAIParser
        ? (fields.confidence === "low" ? PARSE_LOW_CONFIDENCE_COPY : STANDARD_PARSE_COPY)
        : fields.cacheHit
          ? "Using cached AI parse result"
          : PARSE_SUCCESS_COPY);
    const visibleWarnings = fields.warnings.filter((warning) =>
      !TECHNICAL_WARNING_PATTERNS.some((pattern) => pattern.test(warning)),
    );

    return (
      <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/10 p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                Details found · {fileName}
              </p>
              <p className={`text-xs mt-0.5 ${confidenceColor}`}>
                {parserLabel} · Confidence: {fields.confidence} ·{" "}
                {fields.skills.length} skills, {fields.projects.length} projects, {fields.internships.length} experiences found
              </p>
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={reset} className="shrink-0 gap-1 h-7 text-xs">
            <RotateCcw className="w-3 h-3" /> Replace
          </Button>
        </div>

        {visibleWarnings.length > 0 && (
          <div className="space-y-1 pt-1 border-t border-emerald-200 dark:border-emerald-800">
            {visibleWarnings.map((w, i) => (
              <p key={i} className="text-xs text-amber-700 dark:text-amber-400 flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />{w}
              </p>
            ))}
          </div>
        )}

        <p className="text-xs text-muted-foreground pt-0.5">
          {parserMessage}
        </p>

        {!isAIParser && (
          <div className="pt-2 border-t border-emerald-200 dark:border-emerald-800 flex flex-col sm:flex-row sm:items-center gap-2 sm:justify-between">
            <div>
              <p className="text-xs font-medium text-foreground">Want a cleaner parse?</p>
              <p className="text-xs text-muted-foreground">Uses one AI parse.</p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void handleImproveWithAI()}
              disabled={aiParsing}
              className="gap-1.5 shrink-0"
            >
              {aiParsing ? <><Spinner /> Improving...</> : <><Sparkles className="w-3.5 h-3.5" /> Improve with AI parser</>}
            </Button>
          </div>
        )}

        {aiNotice && aiNotice !== parserMessage && (
          <p className="text-xs text-muted-foreground pt-0.5">{aiNotice}</p>
        )}
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 space-y-3">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-destructive">Could not parse resume</p>
            <p className="text-xs text-muted-foreground mt-0.5">{state.message}</p>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={reset} className="gap-1.5">
          <RotateCcw className="w-3.5 h-3.5" /> Try a different file
        </Button>
      </div>
    );
  }

  // idle — drop zone
  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED}
        className="hidden"
        onChange={handleInputChange}
      />
      <div
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={cn(
          "flex flex-col items-center gap-3 rounded-xl border-2 border-dashed p-8 cursor-pointer transition-colors",
          dragging
            ? "border-accent bg-accent/5"
            : "border-border hover:border-accent/60 hover:bg-muted/40",
        )}
      >
        <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
          <FileText className="w-5 h-5 text-muted-foreground" />
        </div>
        <div className="text-center">
          <p className="text-sm font-medium">
            {dragging ? "Drop your resume here" : "Upload your resume"}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            PDF, DOCX, or TXT · up to {MAX_SIZE_MB} MB
          </p>
        </div>
        <Button type="button" variant="secondary" size="sm" className="gap-1.5 pointer-events-none">
          <Upload className="w-3.5 h-3.5" /> Choose file
        </Button>
      </div>
    </div>
  );
}

function toParsedResumeFields(
  parsed: Omit<ParsedResumeFields, "resumeText"> & { parserSource?: "ai" | "fallback" },
  resumeText: string,
): ParsedResumeFields {
  return {
    ...parsed,
    parserMode: parsed.parserMode ?? (parsed.parserSource === "ai" ? "ai" : "standard"),
    provider: parsed.provider ?? (parsed.parserSource === "ai" ? undefined : "standard"),
    resumeText,
  };
}
