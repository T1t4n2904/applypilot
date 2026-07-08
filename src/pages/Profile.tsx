import { useState, useEffect } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api.js";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Textarea } from "@/components/ui/textarea.tsx";
import { Label } from "@/components/ui/label.tsx";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import {
  Plus, X, Save, User, BookOpen, Code2, Briefcase,
  MapPin, Heart, AlertTriangle, ChevronDown, ChevronUp,
  Link as LinkIcon, Files,
} from "lucide-react";
import { motion } from "motion/react";
import { ResumeUploader, type ParsedResumeFields } from "@/components/resume-uploader.tsx";
import { ResumeLibrary, type ResumeProfileSnapshot } from "@/components/resume-library.tsx";

// ─── Schemas ──────────────────────────────────────────────────────────────────

const projectSchema = z.object({
  name: z.string().min(1, "Required"),
  description: z.string().min(1, "Required"),
  techStack: z.string().optional(),
  link: z.string().optional(),
});

const internshipSchema = z.object({
  company: z.string().min(1, "Required"),
  role: z.string().min(1, "Required"),
  duration: z.string().min(1, "Required"),
  description: z.string().min(1, "Required"),
});

const profileSchema = z.object({
  name: z.string().min(1, "Name is required"),
  email: z.string().email("Invalid email").optional().or(z.literal("")),
  phone: z.string().optional(),
  location: z.string().optional(),
  education: z.string().optional(),
  graduationYear: z.string().optional(),
  skills: z.string(),
  projects: z.array(projectSchema),
  internships: z.array(internshipSchema),
  preferredRoles: z.string(),
  preferredLocations: z.string(),
  rolesToAvoid: z.string(),
  skillsNotToFake: z.string(),
  salaryExpectation: z.string().optional(),
  noticePeriod: z.string().optional(),
  resumeText: z.string().optional(),
  latexSource: z.string().optional(),
  linkedin: z.string().optional(),
  github: z.string().optional(),
});

type ProfileFormData = z.infer<typeof profileSchema>;

function csvToArray(value?: string): string[] {
  return (value ?? "").split(",").map((item) => item.trim()).filter(Boolean);
}

function toResumeSnapshot(data: ProfileFormData): ResumeProfileSnapshot {
  return {
    name: data.name ?? "",
    email: data.email || undefined,
    phone: data.phone || undefined,
    location: data.location || undefined,
    linkedin: data.linkedin || undefined,
    github: data.github || undefined,
    education: data.education || undefined,
    graduationYear: data.graduationYear || undefined,
    skills: csvToArray(data.skills),
    projects: data.projects ?? [],
    internships: data.internships ?? [],
    preferredRoles: csvToArray(data.preferredRoles),
    preferredLocations: csvToArray(data.preferredLocations),
    rolesToAvoid: csvToArray(data.rolesToAvoid),
    skillsNotToFake: csvToArray(data.skillsNotToFake),
    salaryExpectation: data.salaryExpectation || undefined,
    noticePeriod: data.noticePeriod || undefined,
  };
}

// ─── TagInput ─────────────────────────────────────────────────────────────────

function TagInput({ value, onChange, placeholder }: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const [input, setInput] = useState("");
  const tags = value.split(",").map((t) => t.trim()).filter(Boolean);

  const addTag = () => {
    if (!input.trim()) return;
    onChange([...tags, input.trim()].join(", "));
    setInput("");
  };

  const removeTag = (i: number) => {
    onChange(tags.filter((_, idx) => idx !== i).join(", "));
  };

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTag(); } }}
          placeholder={placeholder}
          className="flex-1"
        />
        <Button type="button" variant="secondary" size="sm" onClick={addTag}>
          <Plus className="w-4 h-4" />
        </Button>
      </div>
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {tags.map((tag, i) => (
            <span key={i} className="flex items-center gap-1 text-xs bg-secondary text-secondary-foreground px-2.5 py-1 rounded-full">
              {tag}
              <button type="button" onClick={() => removeTag(i)} className="hover:text-destructive">
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Section wrapper ──────────────────────────────────────────────────────────

function Section({ icon: Icon, title, description, children }: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="pb-4">
        <CardTitle className="flex items-center gap-2 text-base">
          <Icon className="w-4 h-4 text-accent" />
          {title}
        </CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function Profile() {
  const profile = useQuery(api.profile.get, {});
  const upsert = useMutation(api.profile.upsert);
  const [saving, setSaving] = useState(false);
  const [showManualPaste, setShowManualPaste] = useState(false);

  const { register, control, handleSubmit, reset, watch, setValue, formState: { errors } } = useForm<ProfileFormData>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      name: "", skills: "", projects: [], internships: [],
      preferredRoles: "", preferredLocations: "", rolesToAvoid: "", skillsNotToFake: "",
    },
  });

  const { fields: projectFields, append: addProject, remove: removeProject, replace: replaceProjects } = useFieldArray({ control, name: "projects" });
  const { fields: internFields, append: addInternship, remove: removeInternship, replace: replaceInternships } = useFieldArray({ control, name: "internships" });

  const skills = watch("skills");
  const preferredRoles = watch("preferredRoles");
  const preferredLocations = watch("preferredLocations");
  const rolesToAvoid = watch("rolesToAvoid");
  const skillsNotToFake = watch("skillsNotToFake");
  const resumeText = watch("resumeText");
  const latexSource = watch("latexSource");
  const watchedProfile = watch();

  // Load saved profile into form
  useEffect(() => {
    if (profile) {
      reset({
        name: profile.name,
        email: profile.email ?? "",
        phone: profile.phone ?? "",
        location: profile.location ?? "",
        education: profile.education ?? "",
        graduationYear: profile.graduationYear ?? "",
        skills: profile.skills.join(", "),
        projects: profile.projects,
        internships: profile.internships,
        preferredRoles: profile.preferredRoles.join(", "),
        preferredLocations: profile.preferredLocations.join(", "),
        rolesToAvoid: profile.rolesToAvoid.join(", "),
        skillsNotToFake: profile.skillsNotToFake.join(", "),
        salaryExpectation: profile.salaryExpectation ?? "",
        noticePeriod: profile.noticePeriod ?? "",
        resumeText: profile.resumeText ?? "",
        latexSource: (profile as unknown as Record<string, string>)["latexSource"] ?? "",
        linkedin: (profile as unknown as Record<string, string>)["linkedin"] ?? "",
        github: (profile as unknown as Record<string, string>)["github"] ?? "",
      });
    }
  }, [profile, reset]);

  // Auto-fill form from parsed resume
  const handleParsed = (fields: ParsedResumeFields) => {
    if (fields.name) setValue("name", fields.name);
    if (fields.email) setValue("email", fields.email);
    if (fields.phone) setValue("phone", fields.phone);
    if (fields.location) setValue("location", fields.location);
    if (fields.education) setValue("education", fields.education);
    if (fields.graduationYear) setValue("graduationYear", fields.graduationYear);
    if (fields.skills.length > 0) setValue("skills", fields.skills.join(", "));
    if (fields.resumeText) setValue("resumeText", fields.resumeText);
    if (fields.linkedin) setValue("linkedin", fields.linkedin);
    if (fields.github || fields.portfolio) setValue("github", fields.github || fields.portfolio || "");

    if (fields.projects.length > 0) {
      replaceProjects(fields.projects);
    }
    if (fields.internships.length > 0) {
      replaceInternships(fields.internships);
    }

    toast.success("Profile fields filled from your resume. Review and save.");
  };

  const onSubmit = async (data: ProfileFormData) => {
    setSaving(true);
    try {
      await upsert({
        name: data.name,
        email: data.email || undefined,
        phone: data.phone || undefined,
        location: data.location || undefined,
        linkedin: data.linkedin || undefined,
        github: data.github || undefined,
        education: data.education || undefined,
        graduationYear: data.graduationYear || undefined,
        skills: data.skills.split(",").map((s) => s.trim()).filter(Boolean),
        projects: data.projects,
        internships: data.internships,
        preferredRoles: data.preferredRoles.split(",").map((s) => s.trim()).filter(Boolean),
        preferredLocations: data.preferredLocations.split(",").map((s) => s.trim()).filter(Boolean),
        rolesToAvoid: data.rolesToAvoid.split(",").map((s) => s.trim()).filter(Boolean),
        skillsNotToFake: data.skillsNotToFake.split(",").map((s) => s.trim()).filter(Boolean),
        salaryExpectation: data.salaryExpectation || undefined,
        noticePeriod: data.noticePeriod || undefined,
        resumeText: data.resumeText || undefined,
        latexSource: data.latexSource || undefined,
      });
      toast.success("Profile saved successfully!");
    } catch {
      toast.error("Failed to save profile. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  // ── Loading ──

  if (profile === undefined) {
    return (
      <div className="p-6 max-w-3xl mx-auto space-y-4">
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-32 rounded-xl" />)}
      </div>
    );
  }

  // ── Render ──

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="text-2xl font-bold">Candidate Profile</h1>
        <p className="text-muted-foreground mt-1">
          Your profile powers every application pack. Be honest — the AI tailors from real facts only.
        </p>
      </motion.div>

      {/* ── Resume upload (top, prominent) ── */}
      <Section icon={BookOpen} title="Upload Resume" description="Upload your resume to auto-fill the profile fields below. Supports PDF, DOCX, and TXT.">
        <ResumeUploader onParsed={handleParsed} />

        {/* Manual paste fallback */}
        <div className="pt-2">
          <button
            type="button"
            onClick={() => setShowManualPaste((v) => !v)}
            className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            {showManualPaste ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            Advanced: paste resume text manually
          </button>
          {showManualPaste && (
            <div className="mt-3 space-y-4">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Resume Text (plain)</Label>
                <Textarea
                  {...register("resumeText")}
                  placeholder="Paste your full resume text here..."
                  rows={8}
                  className="font-mono text-xs"
                />
                <p className="text-xs text-muted-foreground">Used by the AI when generating application packs.</p>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium flex items-center gap-1.5">
                  <span className="text-[10px] bg-primary/10 text-primary px-1.5 py-0.5 rounded font-mono">LaTeX</span>
                  Resume LaTeX Source (optional)
                </Label>
                <Textarea
                  {...register("latexSource")}
                  placeholder={`% Paste your LaTeX resume source here\n% Example:\n\\documentclass{article}\n\\begin{document}\n...\n\\end{document}`}
                  rows={10}
                  className="font-mono text-xs"
                />
                <p className="text-xs text-muted-foreground">
                  If provided, the Resume Tailor in each application pack will suggest surgical edits directly to your LaTeX source instead of generating from scratch.
                </p>
              </div>
            </div>
          )}
        </div>
      </Section>

      <Section icon={Files} title="Resume Library" description="Save and manage resume versions for different job targets.">
        <ResumeLibrary
          rawText={resumeText}
          latexSource={latexSource}
          snapshot={toResumeSnapshot(watchedProfile)}
        />
      </Section>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        {/* Personal */}
        <Section icon={User} title="Personal Information">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Full Name <span className="text-destructive">*</span></Label>
              <Input {...register("name")} placeholder="Riya Sharma" />
              {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label>Email</Label>
              <Input {...register("email")} placeholder="riya@example.com" type="email" />
            </div>
            <div className="space-y-1.5">
              <Label>Phone</Label>
              <Input {...register("phone")} placeholder="+91 98765 43210" />
            </div>
            <div className="space-y-1.5">
              <Label>Location</Label>
              <Input {...register("location")} placeholder="Bangalore, Karnataka" />
            </div>
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1.5">
                <LinkIcon className="w-3.5 h-3.5" /> LinkedIn
              </Label>
              <Input {...register("linkedin")} placeholder="https://linkedin.com/in/username" />
            </div>
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1.5">
                <LinkIcon className="w-3.5 h-3.5" /> GitHub / Portfolio
              </Label>
              <Input {...register("github")} placeholder="https://github.com/username" />
            </div>
          </div>
        </Section>

        {/* Education */}
        <Section icon={BookOpen} title="Education">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Degree / College</Label>
              <Input {...register("education")} placeholder="B.Tech Computer Science, VIT University" />
            </div>
            <div className="space-y-1.5">
              <Label>Graduation Year</Label>
              <Input {...register("graduationYear")} placeholder="2025" />
            </div>
            <div className="space-y-1.5">
              <Label>Notice Period</Label>
              <Input {...register("noticePeriod")} placeholder="Immediate / 30 days" />
            </div>
            <div className="space-y-1.5">
              <Label>Salary Expectation</Label>
              <Input {...register("salaryExpectation")} placeholder="4-6 LPA" />
            </div>
          </div>
        </Section>

        {/* Skills */}
        <Section icon={Code2} title="Skills" description="Add your real skills. Press Enter or click + to add.">
          <div className="space-y-1.5">
            <Label>Technical & Soft Skills</Label>
            <TagInput value={skills} onChange={(v) => setValue("skills", v)} placeholder="Python, React, SQL, Agile..." />
          </div>
          <div className="space-y-1.5">
            <Label className="flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
              Skills I will NOT fake
            </Label>
            <TagInput value={skillsNotToFake} onChange={(v) => setValue("skillsNotToFake", v)} placeholder="Kubernetes, Blockchain..." />
          </div>
        </Section>

        {/* Projects */}
        <Section icon={Code2} title="Projects" description="Add your real academic or personal projects.">
          {projectFields.map((field, i) => (
            <div key={field.id} className="border rounded-lg p-4 space-y-3 relative bg-muted/30">
              <Button type="button" variant="ghost" size="sm" className="absolute top-2 right-2 h-7 w-7 p-0" onClick={() => removeProject(i)}>
                <X className="w-4 h-4" />
              </Button>
              <div className="space-y-1.5">
                <Label>Project Name</Label>
                <Input {...register(`projects.${i}.name`)} placeholder="Smart Attendance System" />
              </div>
              <div className="space-y-1.5">
                <Label>Description</Label>
                <Textarea {...register(`projects.${i}.description`)} placeholder="Built a face-recognition attendance system using OpenCV..." rows={2} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Tech Stack</Label>
                  <Input {...register(`projects.${i}.techStack`)} placeholder="Python, OpenCV, Flask" />
                </div>
                <div className="space-y-1.5">
                  <Label>Link (optional)</Label>
                  <Input {...register(`projects.${i}.link`)} placeholder="https://github.com/..." />
                </div>
              </div>
            </div>
          ))}
          <Button type="button" variant="secondary" size="sm"
            onClick={() => addProject({ name: "", description: "", techStack: "", link: "" })}>
            <Plus className="w-4 h-4 mr-1" /> Add Project
          </Button>
        </Section>

        {/* Internships */}
        <Section icon={Briefcase} title="Internships / Experience">
          {internFields.map((field, i) => (
            <div key={field.id} className="border rounded-lg p-4 space-y-3 relative bg-muted/30">
              <Button type="button" variant="ghost" size="sm" className="absolute top-2 right-2 h-7 w-7 p-0" onClick={() => removeInternship(i)}>
                <X className="w-4 h-4" />
              </Button>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Company</Label>
                  <Input {...register(`internships.${i}.company`)} placeholder="Infosys" />
                </div>
                <div className="space-y-1.5">
                  <Label>Role</Label>
                  <Input {...register(`internships.${i}.role`)} placeholder="Software Intern" />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Duration</Label>
                <Input {...register(`internships.${i}.duration`)} placeholder="May 2024 – July 2024" />
              </div>
              <div className="space-y-1.5">
                <Label>What you did</Label>
                <Textarea {...register(`internships.${i}.description`)} placeholder="Developed REST APIs using Node.js..." rows={2} />
              </div>
            </div>
          ))}
          <Button type="button" variant="secondary" size="sm"
            onClick={() => addInternship({ company: "", role: "", duration: "", description: "" })}>
            <Plus className="w-4 h-4 mr-1" /> Add Internship
          </Button>
        </Section>

        {/* Preferences */}
        <Section icon={Heart} title="Job Preferences">
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Preferred Roles</Label>
              <TagInput value={preferredRoles} onChange={(v) => setValue("preferredRoles", v)} placeholder="Business Analyst, Product Analyst..." />
            </div>
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" /> Preferred Locations</Label>
              <TagInput value={preferredLocations} onChange={(v) => setValue("preferredLocations", v)} placeholder="Bangalore, Mumbai, Remote..." />
            </div>
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500" /> Roles to Avoid
              </Label>
              <TagInput value={rolesToAvoid} onChange={(v) => setValue("rolesToAvoid", v)} placeholder="Senior roles, Unpaid internships..." />
            </div>
          </div>
        </Section>

        <Button type="submit" disabled={saving} size="lg" className="w-full gap-2">
          <Save className="w-4 h-4" />
          {saving ? "Saving..." : "Save Profile"}
        </Button>
      </form>
    </div>
  );
}
