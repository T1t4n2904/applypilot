import { useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api.js";
import type { Id } from "@/convex/_generated/dataModel.d.ts";
import { toast } from "sonner";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Label } from "@/components/ui/label.tsx";
import { Textarea } from "@/components/ui/textarea.tsx";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import { Spinner } from "@/components/ui/spinner.tsx";
import { CheckCircle2, FileText, Pencil, Plus, Save, Star, Trash2, X } from "lucide-react";

type SourceType = "uploaded" | "pasted" | "latex" | "markdown" | "imported";

type SnapshotProject = {
  name: string;
  description: string;
  techStack?: string;
  link?: string;
};

type SnapshotInternship = {
  company: string;
  role: string;
  duration: string;
  description: string;
};

export type ResumeProfileSnapshot = {
  name: string;
  email?: string;
  phone?: string;
  location?: string;
  linkedin?: string;
  github?: string;
  education?: string;
  graduationYear?: string;
  skills: string[];
  projects: SnapshotProject[];
  internships: SnapshotInternship[];
  preferredRoles: string[];
  preferredLocations: string[];
  rolesToAvoid: string[];
  skillsNotToFake: string[];
  salaryExpectation?: string;
  noticePeriod?: string;
};

type Props = {
  snapshot: ResumeProfileSnapshot;
  rawText?: string;
  latexSource?: string;
};

const SOURCE_LABELS: Record<SourceType, string> = {
  uploaded: "Uploaded",
  pasted: "Pasted",
  latex: "LaTeX",
  markdown: "Markdown",
  imported: "Imported",
};

export function ResumeLibrary({ snapshot, rawText, latexSource }: Props) {
  const versions = useQuery(api.resumeVersions.list, {});
  const createVersion = useMutation(api.resumeVersions.create);
  const updateVersion = useMutation(api.resumeVersions.update);
  const setDefault = useMutation(api.resumeVersions.setDefault);
  const removeVersion = useMutation(api.resumeVersions.remove);

  const [savingCurrent, setSavingCurrent] = useState(false);
  const [currentName, setCurrentName] = useState("General Resume");
  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<Id<"resumeVersions"> | null>(null);
  const [draft, setDraft] = useState({
    name: "",
    tags: "",
    sourceType: "pasted" as SourceType,
    rawText: "",
    latexSource: "",
    markdownSource: "",
  });

  const saveCurrentProfile = async () => {
    if (!currentName.trim()) {
      toast.error("Name this resume version first.");
      return;
    }
    setSavingCurrent(true);
    try {
      await createVersion({
        name: currentName.trim(),
        tags: [],
        sourceType: latexSource ? "latex" : "uploaded",
        rawText: rawText || undefined,
        latexSource: latexSource || undefined,
        parsedProfileSnapshot: snapshot,
        isDefault: versions?.length === 0,
      });
      toast.success("Resume version saved.");
    } catch {
      toast.error("Failed to save resume version.");
    } finally {
      setSavingCurrent(false);
    }
  };

  const createManualVersion = async () => {
    if (!draft.name.trim()) {
      toast.error("Name this resume version first.");
      return;
    }
    try {
      await createVersion({
        name: draft.name.trim(),
        tags: parseTags(draft.tags),
        sourceType: draft.sourceType,
        rawText: draft.rawText.trim() || undefined,
        latexSource: draft.latexSource.trim() || undefined,
        markdownSource: draft.markdownSource.trim() || undefined,
        isDefault: versions?.length === 0,
      });
      setDraft({ name: "", tags: "", sourceType: "pasted", rawText: "", latexSource: "", markdownSource: "" });
      setShowCreate(false);
      toast.success("Resume version added.");
    } catch {
      toast.error("Failed to add resume version.");
    }
  };

  const startEdit = (version: NonNullable<typeof versions>[number]) => {
    setEditingId(version._id);
    setDraft({
      name: version.name,
      tags: (version.tags ?? []).join(", "),
      sourceType: version.sourceType,
      rawText: version.rawText ?? "",
      latexSource: version.latexSource ?? "",
      markdownSource: version.markdownSource ?? "",
    });
  };

  const saveEdit = async (id: Id<"resumeVersions">) => {
    if (!draft.name.trim()) {
      toast.error("Name cannot be empty.");
      return;
    }
    try {
      await updateVersion({
        id,
        name: draft.name.trim(),
        tags: parseTags(draft.tags),
        sourceType: draft.sourceType,
        rawText: draft.rawText.trim() || undefined,
        latexSource: draft.latexSource.trim() || undefined,
        markdownSource: draft.markdownSource.trim() || undefined,
      });
      setEditingId(null);
      toast.success("Resume version updated.");
    } catch {
      toast.error("Failed to update resume version.");
    }
  };

  const handleDelete = async (id: Id<"resumeVersions">) => {
    if (!window.confirm("Delete this resume version? This will not delete your candidate profile.")) return;
    try {
      await removeVersion({ id });
      toast.success("Resume version deleted.");
    } catch {
      toast.error("Failed to delete resume version.");
    }
  };

  if (versions === undefined) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Spinner /> Loading resume versions...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border bg-muted/20 p-3 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
          <Input
            value={currentName}
            onChange={(e) => setCurrentName(e.target.value)}
            placeholder="General Resume"
          />
          <Button type="button" size="sm" onClick={saveCurrentProfile} disabled={savingCurrent} className="gap-1.5">
            {savingCurrent ? <Spinner /> : <Save className="w-3.5 h-3.5" />}
            Save Current Profile
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Saves the reviewed profile fields and resume source as a reusable version.
        </p>
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium">{versions.length} resume version{versions.length === 1 ? "" : "s"}</p>
        <Button type="button" variant="secondary" size="sm" onClick={() => setShowCreate((value) => !value)} className="gap-1.5">
          {showCreate ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          {showCreate ? "Cancel" : "Add Version"}
        </Button>
      </div>

      {showCreate && (
        <VersionEditor
          draft={draft}
          setDraft={setDraft}
          actionLabel="Add Resume Version"
          onSave={createManualVersion}
        />
      )}

      {versions.length === 0 ? (
        <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          No resume versions yet. Save your current profile or add a pasted/LaTeX/Markdown version.
        </div>
      ) : (
        <div className="space-y-2">
          {versions.map((version) => (
            <div key={version._id} className="rounded-lg border p-3 bg-background">
              {editingId === version._id ? (
                <VersionEditor
                  draft={draft}
                  setDraft={setDraft}
                  actionLabel="Save Changes"
                  onSave={() => void saveEdit(version._id)}
                  onCancel={() => setEditingId(null)}
                />
              ) : (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-medium truncate">{version.name}</p>
                      {version.isDefault && (
                        <Badge variant="secondary" className="gap-1">
                          <Star className="w-3 h-3" /> Default
                        </Badge>
                      )}
                      <Badge variant="outline">{SOURCE_LABELS[version.sourceType]}</Badge>
                    </div>
                    {(version.tags ?? []).length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {(version.tags ?? []).map((tag) => (
                          <span key={tag} className="text-[11px] bg-secondary text-secondary-foreground px-1.5 py-0.5 rounded">
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground">
                      Updated {new Date(version.updatedAt).toLocaleDateString()}
                      {version.rawText ? ` · ${version.rawText.length} text chars` : ""}
                      {version.latexSource ? " · LaTeX source" : ""}
                      {version.markdownSource ? " · Markdown source" : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5 shrink-0">
                    {!version.isDefault && (
                      <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={() => void setDefault({ id: version._id })}>
                        <CheckCircle2 className="w-3.5 h-3.5" /> Default
                      </Button>
                    )}
                    <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={() => startEdit(version)}>
                      <Pencil className="w-3.5 h-3.5" /> Edit
                    </Button>
                    <Button type="button" variant="ghost" size="sm" className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive" onClick={() => void handleDelete(version._id)}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function VersionEditor({
  draft,
  setDraft,
  actionLabel,
  onSave,
  onCancel,
}: {
  draft: {
    name: string;
    tags: string;
    sourceType: SourceType;
    rawText: string;
    latexSource: string;
    markdownSource: string;
  };
  setDraft: Dispatch<SetStateAction<{
    name: string;
    tags: string;
    sourceType: SourceType;
    rawText: string;
    latexSource: string;
    markdownSource: string;
  }>>;
  actionLabel: string;
  onSave: () => void;
  onCancel?: () => void;
}) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Name</Label>
          <Input value={draft.name} onChange={(e) => setDraft((value) => ({ ...value, name: e.target.value }))} placeholder="Full Stack Resume" />
        </div>
        <div className="space-y-1.5">
          <Label>Tags</Label>
          <Input value={draft.tags} onChange={(e) => setDraft((value) => ({ ...value, tags: e.target.value }))} placeholder="frontend, react, analyst" />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label>Source Type</Label>
        <Select value={draft.sourceType} onValueChange={(value) => setDraft((current) => ({ ...current, sourceType: value as SourceType }))}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(SOURCE_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label className="flex items-center gap-1.5"><FileText className="w-3.5 h-3.5" /> Raw Text</Label>
        <Textarea value={draft.rawText} onChange={(e) => setDraft((value) => ({ ...value, rawText: e.target.value }))} rows={5} className="font-mono text-xs" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>LaTeX Source</Label>
          <Textarea value={draft.latexSource} onChange={(e) => setDraft((value) => ({ ...value, latexSource: e.target.value }))} rows={5} className="font-mono text-xs" />
        </div>
        <div className="space-y-1.5">
          <Label>Markdown Source</Label>
          <Textarea value={draft.markdownSource} onChange={(e) => setDraft((value) => ({ ...value, markdownSource: e.target.value }))} rows={5} className="font-mono text-xs" />
        </div>
      </div>

      <div className="flex gap-2">
        <Button type="button" size="sm" onClick={onSave} className="gap-1.5">
          <Save className="w-3.5 h-3.5" /> {actionLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
        )}
      </div>
    </div>
  );
}

function parseTags(value: string): string[] {
  return value.split(",").map((tag) => tag.trim()).filter(Boolean);
}
