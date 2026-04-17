'use client';

/**
 * Instructor Studio — `/instructor/studio`
 *
 * Multi-step course builder for instructors (Req 2.1, 2.5, 2.6, 2.7, 6.5):
 *   Step 1 — Course metadata (title, description, category, difficulty, cert price)
 *   Step 2 — Lesson upload (drag-and-drop, file type validation, 500 MB limit)
 *   Step 3 — Lesson reorder (drag handle) + AI content assistance panel
 *   Step 4 — Review & publish
 *
 * Design: futuristic glassmorphism UI with neon accents and step progress bar.
 */

import { useCallback, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useRouter } from 'next/navigation';
import GlassCard from '@/components/GlassCard';
import LoadingSkeleton from '@/components/LoadingSkeleton';
import api, { ApiError } from '@/lib/api';

// ─── Types ────────────────────────────────────────────────────────────────────

type Difficulty = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
type ContentType = 'VIDEO' | 'AUDIO' | 'TEXT' | 'QUIZ';

interface CourseMetadata {
  title: string;
  description: string;
  category: string;
  difficulty: Difficulty;
  certificatePrice: string; // string for controlled input, parsed on submit
  language: string;
  tags: string;
}

interface LessonDraft {
  id: string; // local draft ID
  title: string;
  contentType: ContentType;
  textContent: string;
  file: File | null;
  order: number;
}

interface AiAssistResult {
  summary: string;
  suggestedQuestions: Array<{
    question: string;
    options: string[];
    correctIndex: number;
  }>;
}

// ─── Step labels ──────────────────────────────────────────────────────────────

const STEPS = ['Course Info', 'Add Lessons', 'Reorder & AI', 'Publish'];

// ─── Step progress bar ────────────────────────────────────────────────────────

function StepBar({ current }: { current: number }) {
  return (
    <div className="mb-8 flex items-center gap-2">
      {STEPS.map((label, i) => (
        <div key={label} className="flex flex-1 flex-col items-center gap-1">
          <div
            className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold transition-all"
            style={{
              background: i <= current
                ? 'linear-gradient(135deg, #00f5ff, #8b5cf6)'
                : 'rgba(255,255,255,0.08)',
              color: i <= current ? '#050510' : 'rgba(255,255,255,0.3)',
            }}
          >
            {i < current ? '✓' : i + 1}
          </div>
          <span className={`text-[10px] ${i === current ? 'text-white' : 'text-white/30'}`}>
            {label}
          </span>
        </div>
      ))}
    </div>
  );
}

// ─── Step 1: Course metadata ──────────────────────────────────────────────────

function Step1({
  meta,
  onChange,
  onNext,
}: {
  meta: CourseMetadata;
  onChange: (k: keyof CourseMetadata, v: string) => void;
  onNext: () => void;
}) {
  const isValid = meta.title.trim() && meta.description.trim() && meta.category.trim();

  return (
    <GlassCard className="space-y-5 p-6">
      <h2 className="font-display text-lg font-semibold text-white">Course Information</h2>

      {/* Title */}
      <div>
        <label className="mb-1 block text-xs font-medium text-white/60">Course Title *</label>
        <input
          value={meta.title}
          onChange={(e) => onChange('title', e.target.value)}
          placeholder="e.g. React Fundamentals: From Zero to Hero"
          className="w-full rounded-xl bg-white/5 px-4 py-2.5 text-sm text-white placeholder-white/30 outline-none focus:ring-1"
          style={{ border: '1px solid rgba(255,255,255,0.1)', '--tw-ring-color': '#00f5ff40' } as React.CSSProperties}
          maxLength={200}
        />
      </div>

      {/* Description */}
      <div>
        <label className="mb-1 block text-xs font-medium text-white/60">Description *</label>
        <textarea
          value={meta.description}
          onChange={(e) => onChange('description', e.target.value)}
          placeholder="What will students learn in this course?"
          rows={3}
          className="w-full resize-none rounded-xl bg-white/5 px-4 py-2.5 text-sm text-white placeholder-white/30 outline-none focus:ring-1"
          style={{ border: '1px solid rgba(255,255,255,0.1)', '--tw-ring-color': '#00f5ff40' } as React.CSSProperties}
          maxLength={5000}
        />
      </div>

      {/* Category + Difficulty row */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-white/60">Category *</label>
          <input
            value={meta.category}
            onChange={(e) => onChange('category', e.target.value)}
            placeholder="e.g. Web Development"
            className="w-full rounded-xl bg-white/5 px-4 py-2.5 text-sm text-white placeholder-white/30 outline-none focus:ring-1"
            style={{ border: '1px solid rgba(255,255,255,0.1)', '--tw-ring-color': '#00f5ff40' } as React.CSSProperties}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-white/60">Difficulty</label>
          <select
            value={meta.difficulty}
            onChange={(e) => onChange('difficulty', e.target.value)}
            className="w-full rounded-xl bg-white/5 px-4 py-2.5 text-sm text-white outline-none focus:ring-1"
            style={{ border: '1px solid rgba(255,255,255,0.1)', '--tw-ring-color': '#00f5ff40' } as React.CSSProperties}
          >
            <option value="BEGINNER">Beginner</option>
            <option value="INTERMEDIATE">Intermediate</option>
            <option value="ADVANCED">Advanced</option>
          </select>
        </div>
      </div>

      {/* Certificate price + Language row */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-white/60">
            Certificate Price ($10–$50, optional)
          </label>
          <input
            type="number"
            value={meta.certificatePrice}
            onChange={(e) => onChange('certificatePrice', e.target.value)}
            placeholder="e.g. 29"
            min={10}
            max={50}
            className="w-full rounded-xl bg-white/5 px-4 py-2.5 text-sm text-white placeholder-white/30 outline-none focus:ring-1"
            style={{ border: '1px solid rgba(255,255,255,0.1)', '--tw-ring-color': '#00f5ff40' } as React.CSSProperties}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-white/60">Language</label>
          <select
            value={meta.language}
            onChange={(e) => onChange('language', e.target.value)}
            className="w-full rounded-xl bg-white/5 px-4 py-2.5 text-sm text-white outline-none focus:ring-1"
            style={{ border: '1px solid rgba(255,255,255,0.1)', '--tw-ring-color': '#00f5ff40' } as React.CSSProperties}
          >
            <option value="en">English</option>
            <option value="fr">French</option>
            <option value="sw">Swahili</option>
            <option value="es">Spanish</option>
          </select>
        </div>
      </div>

      {/* Tags */}
      <div>
        <label className="mb-1 block text-xs font-medium text-white/60">
          Tags (comma-separated)
        </label>
        <input
          value={meta.tags}
          onChange={(e) => onChange('tags', e.target.value)}
          placeholder="react, typescript, frontend"
          className="w-full rounded-xl bg-white/5 px-4 py-2.5 text-sm text-white placeholder-white/30 outline-none focus:ring-1"
          style={{ border: '1px solid rgba(255,255,255,0.1)', '--tw-ring-color': '#00f5ff40' } as React.CSSProperties}
        />
      </div>

      <button
        type="button"
        onClick={onNext}
        disabled={!isValid}
        className="w-full rounded-xl py-3 text-sm font-semibold text-dark-900 transition hover:opacity-90 disabled:opacity-40"
        style={{ background: 'linear-gradient(135deg, #00f5ff, #8b5cf6)' }}
      >
        Next: Add Lessons →
      </button>
    </GlassCard>
  );
}

// ─── Step 2: Lesson upload ────────────────────────────────────────────────────

function Step2({
  lessons,
  onAdd,
  onRemove,
  onNext,
  onBack,
}: {
  lessons: LessonDraft[];
  onAdd: (lesson: LessonDraft) => void;
  onRemove: (id: string) => void;
  onNext: () => void;
  onBack: () => void;
}) {
  const [title, setTitle] = useState('');
  const [contentType, setContentType] = useState<ContentType>('VIDEO');
  const [textContent, setTextContent] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const MAX_FILE_BYTES = 500 * 1024 * 1024; // 500 MB

  const handleFileDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const dropped = e.dataTransfer.files[0];
    if (dropped && dropped.size <= MAX_FILE_BYTES) setFile(dropped);
  }, [MAX_FILE_BYTES]);

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (picked && picked.size <= MAX_FILE_BYTES) setFile(picked);
  }, [MAX_FILE_BYTES]);

  const addLesson = useCallback(() => {
    if (!title.trim()) return;
    onAdd({
      id: `draft-${Date.now()}`,
      title: title.trim(),
      contentType,
      textContent,
      file,
      order: lessons.length + 1,
    });
    setTitle('');
    setTextContent('');
    setFile(null);
  }, [title, contentType, textContent, file, lessons.length, onAdd]);

  return (
    <div className="space-y-4">
      {/* Add lesson form */}
      <GlassCard className="space-y-4 p-6">
        <h2 className="font-display text-lg font-semibold text-white">Add Lessons</h2>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-white/60">Lesson Title *</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Introduction to React"
              className="w-full rounded-xl bg-white/5 px-4 py-2.5 text-sm text-white placeholder-white/30 outline-none"
              style={{ border: '1px solid rgba(255,255,255,0.1)' }}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-white/60">Content Type</label>
            <select
              value={contentType}
              onChange={(e) => setContentType(e.target.value as ContentType)}
              className="w-full rounded-xl bg-white/5 px-4 py-2.5 text-sm text-white outline-none"
              style={{ border: '1px solid rgba(255,255,255,0.1)' }}
            >
              <option value="VIDEO">Video</option>
              <option value="AUDIO">Audio</option>
              <option value="TEXT">Text / Markdown</option>
              <option value="QUIZ">Quiz</option>
            </select>
          </div>
        </div>

        {/* Text content area for TEXT lessons */}
        {contentType === 'TEXT' && (
          <div>
            <label className="mb-1 block text-xs font-medium text-white/60">Content (Markdown)</label>
            <textarea
              value={textContent}
              onChange={(e) => setTextContent(e.target.value)}
              placeholder="# Lesson Title&#10;&#10;Write your lesson content here…"
              rows={5}
              className="w-full resize-none rounded-xl bg-white/5 px-4 py-2.5 font-mono text-sm text-white placeholder-white/30 outline-none"
              style={{ border: '1px solid rgba(255,255,255,0.1)' }}
            />
          </div>
        )}

        {/* Drag-and-drop file upload for VIDEO/AUDIO/QUIZ */}
        {contentType !== 'TEXT' && (
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleFileDrop}
            className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed py-8 transition-colors"
            style={{
              borderColor: dragOver ? '#00f5ff' : 'rgba(255,255,255,0.1)',
              background: dragOver ? 'rgba(0,245,255,0.04)' : 'transparent',
            }}
          >
            <span className="mb-2 text-3xl">📁</span>
            <p className="text-sm text-white/50">
              {file ? file.name : 'Drag & drop or click to upload (max 500 MB)'}
            </p>
            <label className="mt-3 cursor-pointer rounded-lg px-4 py-1.5 text-xs font-medium text-dark-900 transition hover:opacity-90"
              style={{ background: 'linear-gradient(135deg, #00f5ff, #8b5cf6)' }}>
              Browse File
              <input type="file" className="hidden" onChange={handleFileInput}
                accept="video/*,audio/*,.pdf,.zip" />
            </label>
          </div>
        )}

        <button
          type="button"
          onClick={addLesson}
          disabled={!title.trim()}
          className="w-full rounded-xl py-2.5 text-sm font-medium text-dark-900 transition hover:opacity-90 disabled:opacity-40"
          style={{ background: 'linear-gradient(135deg, #10b981, #00f5ff)' }}
        >
          + Add Lesson
        </button>
      </GlassCard>

      {/* Lesson list */}
      {lessons.length > 0 && (
        <GlassCard className="p-4" glowColor="emerald">
          <h3 className="mb-3 text-sm font-semibold text-white">
            Lessons ({lessons.length})
          </h3>
          <div className="space-y-2">
            {lessons.map((l) => (
              <div key={l.id} className="flex items-center justify-between rounded-xl bg-white/5 px-4 py-2.5">
                <div>
                  <p className="text-sm font-medium text-white">{l.title}</p>
                  <p className="text-xs text-white/40">{l.contentType}{l.file ? ` · ${l.file.name}` : ''}</p>
                </div>
                <button type="button" onClick={() => onRemove(l.id)}
                  className="text-xs text-white/30 hover:text-red-400 transition">✕</button>
              </div>
            ))}
          </div>
        </GlassCard>
      )}

      <div className="flex gap-3">
        <button type="button" onClick={onBack}
          className="flex-1 rounded-xl py-3 text-sm font-medium text-white/60 transition hover:text-white"
          style={{ border: '1px solid rgba(255,255,255,0.1)' }}>
          ← Back
        </button>
        <button type="button" onClick={onNext} disabled={lessons.length === 0}
          className="flex-1 rounded-xl py-3 text-sm font-semibold text-dark-900 transition hover:opacity-90 disabled:opacity-40"
          style={{ background: 'linear-gradient(135deg, #00f5ff, #8b5cf6)' }}>
          Next: Reorder & AI →
        </button>
      </div>
    </div>
  );
}

// ─── Step 3: Reorder + AI content assist ─────────────────────────────────────

function Step3({
  lessons,
  onReorder,
  onNext,
  onBack,
  courseId,
}: {
  lessons: LessonDraft[];
  onReorder: (lessons: LessonDraft[]) => void;
  onNext: () => void;
  onBack: () => void;
  courseId: string | null;
}) {
  const [aiResult, setAiResult] = useState<AiAssistResult | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);

  /** Move a lesson up or down in the order */
  const move = useCallback((index: number, dir: -1 | 1) => {
    const next = [...lessons];
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target]!, next[index]!];
    onReorder(next.map((l, i) => ({ ...l, order: i + 1 })));
  }, [lessons, onReorder]);

  /** Call AI content assist for a lesson (requires courseId from Step 4 creation) */
  const runAiAssist = useCallback(async (lessonServerId: string) => {
    if (!lessonServerId) return;
    setAiLoading(true);
    setAiResult(null);
    try {
      const res = await api.post<{ data: AiAssistResult }>('/ai/content-assist', {
        lessonId: lessonServerId,
      });
      setAiResult(res.data);
    } catch {
      // silently fail — AI assist is optional
    } finally {
      setAiLoading(false);
    }
  }, []);

  return (
    <div className="space-y-4">
      <GlassCard className="p-6" glowColor="violet">
        <h2 className="mb-4 font-display text-lg font-semibold text-white">
          Reorder Lessons
        </h2>
        <div className="space-y-2">
          {lessons.map((l, i) => (
            <div key={l.id}
              className="flex items-center gap-3 rounded-xl bg-white/5 px-4 py-3">
              {/* Drag handle (visual only — actual reorder via buttons) */}
              <span className="cursor-grab text-white/20 select-none">⠿</span>
              <div className="flex-1">
                <p className="text-sm font-medium text-white">{l.title}</p>
                <p className="text-xs text-white/40">{l.contentType}</p>
              </div>
              <div className="flex gap-1">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0}
                  className="rounded-lg p-1 text-white/40 hover:text-white disabled:opacity-20 transition">↑</button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === lessons.length - 1}
                  className="rounded-lg p-1 text-white/40 hover:text-white disabled:opacity-20 transition">↓</button>
              </div>
            </div>
          ))}
        </div>
      </GlassCard>

      {/* AI Content Assist panel (Req 6.5) */}
      <GlassCard className="p-6" glowColor="violet">
        <h2 className="mb-2 font-display text-lg font-semibold text-white">
          🤖 AI Content Assist
        </h2>
        <p className="mb-4 text-xs text-white/40">
          Generate a lesson summary and suggested quiz questions for instructor review.
          {!courseId && ' (Available after publishing the course)'}
        </p>

        {courseId && (
          <>
            <select
              value={selectedLessonId ?? ''}
              onChange={(e) => setSelectedLessonId(e.target.value)}
              className="mb-3 w-full rounded-xl bg-white/5 px-4 py-2.5 text-sm text-white outline-none"
              style={{ border: '1px solid rgba(255,255,255,0.1)' }}
            >
              <option value="">Select a lesson…</option>
              {lessons.map((l) => (
                <option key={l.id} value={l.id}>{l.title}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => selectedLessonId && runAiAssist(selectedLessonId)}
              disabled={!selectedLessonId || aiLoading}
              className="w-full rounded-xl py-2.5 text-sm font-medium text-dark-900 transition hover:opacity-90 disabled:opacity-40"
              style={{ background: 'linear-gradient(135deg, #8b5cf6, #00f5ff)' }}
            >
              {aiLoading ? 'Generating…' : 'Generate AI Assistance'}
            </button>
          </>
        )}

        {aiLoading && <LoadingSkeleton variant="text" count={3} className="mt-4" />}

        {aiResult && (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl bg-white/5 p-4">
              <p className="mb-1 text-xs font-semibold text-white/60">Summary</p>
              <p className="text-sm text-white/80">{aiResult.summary}</p>
            </div>
            {aiResult.suggestedQuestions.length > 0 && (
              <div className="rounded-xl bg-white/5 p-4">
                <p className="mb-2 text-xs font-semibold text-white/60">
                  Suggested Questions ({aiResult.suggestedQuestions.length})
                </p>
                {aiResult.suggestedQuestions.map((q, i) => (
                  <div key={i} className="mb-2 text-sm text-white/70">
                    <p className="font-medium">{i + 1}. {q.question}</p>
                    <p className="text-xs text-white/40">
                      Answer: {q.options[q.correctIndex]}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </GlassCard>

      <div className="flex gap-3">
        <button type="button" onClick={onBack}
          className="flex-1 rounded-xl py-3 text-sm font-medium text-white/60 transition hover:text-white"
          style={{ border: '1px solid rgba(255,255,255,0.1)' }}>
          ← Back
        </button>
        <button type="button" onClick={onNext}
          className="flex-1 rounded-xl py-3 text-sm font-semibold text-dark-900 transition hover:opacity-90"
          style={{ background: 'linear-gradient(135deg, #00f5ff, #8b5cf6)' }}>
          Next: Review & Publish →
        </button>
      </div>
    </div>
  );
}

// ─── Step 4: Review & Publish ─────────────────────────────────────────────────

function Step4({
  meta,
  lessons,
  onBack,
  onPublish,
  publishing,
  error,
}: {
  meta: CourseMetadata;
  lessons: LessonDraft[];
  onBack: () => void;
  onPublish: () => void;
  publishing: boolean;
  error: string | null;
}) {
  return (
    <GlassCard className="space-y-5 p-6">
      <h2 className="font-display text-lg font-semibold text-white">Review & Publish</h2>

      {/* Summary */}
      <div className="space-y-3 rounded-xl bg-white/5 p-4">
        <div>
          <p className="text-xs text-white/40">Title</p>
          <p className="text-sm font-medium text-white">{meta.title}</p>
        </div>
        <div>
          <p className="text-xs text-white/40">Category / Difficulty</p>
          <p className="text-sm text-white">{meta.category} · {meta.difficulty}</p>
        </div>
        {meta.certificatePrice && (
          <div>
            <p className="text-xs text-white/40">Certificate Price</p>
            <p className="text-sm text-white">${meta.certificatePrice}</p>
          </div>
        )}
        <div>
          <p className="text-xs text-white/40">Lessons</p>
          <p className="text-sm text-white">{lessons.length} lesson{lessons.length !== 1 ? 's' : ''}</p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-400"
          style={{ border: '1px solid rgba(239,68,68,0.2)' }}>
          {error}
        </div>
      )}

      <div className="flex gap-3">
        <button type="button" onClick={onBack} disabled={publishing}
          className="flex-1 rounded-xl py-3 text-sm font-medium text-white/60 transition hover:text-white disabled:opacity-40"
          style={{ border: '1px solid rgba(255,255,255,0.1)' }}>
          ← Back
        </button>
        <button type="button" onClick={onPublish} disabled={publishing}
          className="flex-1 rounded-xl py-3 text-sm font-semibold text-dark-900 transition hover:opacity-90 disabled:opacity-40"
          style={{ background: 'linear-gradient(135deg, #00f5ff, #8b5cf6)' }}>
          {publishing ? 'Publishing…' : '🚀 Publish Course'}
        </button>
      </div>
    </GlassCard>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

/**
 * InstructorStudioPage orchestrates the 4-step course creation wizard.
 * It creates the course on the server at Step 4 (publish), uploading
 * lessons via multipart/form-data after the course record is created.
 */
export default function InstructorStudioPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [courseId, setCourseId] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);

  // Course metadata state
  const [meta, setMeta] = useState<CourseMetadata>({
    title: '',
    description: '',
    category: '',
    difficulty: 'BEGINNER',
    certificatePrice: '',
    language: 'en',
    tags: '',
  });

  // Lesson drafts state
  const [lessons, setLessons] = useState<LessonDraft[]>([]);

  const updateMeta = useCallback((k: keyof CourseMetadata, v: string) => {
    setMeta((prev) => ({ ...prev, [k]: v }));
  }, []);

  const addLesson = useCallback((l: LessonDraft) => {
    setLessons((prev) => [...prev, l]);
  }, []);

  const removeLesson = useCallback((id: string) => {
    setLessons((prev) => prev.filter((l) => l.id !== id));
  }, []);

  /**
   * Publish flow:
   * 1. POST /courses — create the course record
   * 2. For each lesson: POST /courses/:id/lessons (multipart for files)
   * 3. POST /courses/:id/publish — make it discoverable
   */
  const handlePublish = useCallback(async () => {
    setPublishing(true);
    setPublishError(null);

    try {
      // Step 1: Create course
      const certPrice = meta.certificatePrice
        ? parseFloat(meta.certificatePrice)
        : null;

      const courseRes = await api.post<{ data: { course: { id: string } } }>('/courses', {
        title: meta.title,
        description: meta.description,
        category: meta.category,
        difficulty: meta.difficulty,
        certificatePrice: certPrice,
        language: meta.language,
        tags: meta.tags.split(',').map((t) => t.trim()).filter(Boolean),
      });

      const newCourseId = courseRes.data.course.id;
      setCourseId(newCourseId);

      // Step 2: Upload lessons
      for (const lesson of lessons) {
        if (lesson.contentType === 'TEXT') {
          await api.post(`/courses/${newCourseId}/lessons`, {
            title: lesson.title,
            contentType: lesson.contentType,
            textContent: lesson.textContent,
          });
        } else if (lesson.file) {
          // Multipart upload for VIDEO/AUDIO/QUIZ
          const formData = new FormData();
          formData.append('title', lesson.title);
          formData.append('contentType', lesson.contentType);
          formData.append('file', lesson.file);

          const BASE_URL =
            (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_URL) ||
            'http://localhost:4000/api/v1';

          const { getAccessToken } = await import('@/lib/api');
          const token = getAccessToken();

          await fetch(`${BASE_URL}/courses/${newCourseId}/lessons`, {
            method: 'POST',
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            credentials: 'include',
            body: formData,
          });
        }
      }

      // Step 3: Publish
      await api.post(`/courses/${newCourseId}/publish`);

      // Navigate to the new course page
      router.push(`/courses/${newCourseId}`);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to publish course. Please try again.';
      setPublishError(msg);
    } finally {
      setPublishing(false);
    }
  }, [meta, lessons, router]);

  return (
    <div className="mx-auto max-w-2xl">
      {/* Page header */}
      <div className="mb-6">
        <h1
          className="font-display text-2xl font-bold text-white"
          style={{ fontFamily: 'Space Grotesk, system-ui, sans-serif' }}
        >
          🎓 Course Studio
        </h1>
        <p className="mt-1 text-sm text-white/40">
          Create and publish a new course
        </p>
      </div>

      {/* Step progress bar */}
      <StepBar current={step} />

      {/* Step content */}
      <AnimatePresence mode="wait">
        <motion.div
          key={step}
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -20 }}
          transition={{ duration: 0.2 }}
        >
          {step === 0 && (
            <Step1
              meta={meta}
              onChange={updateMeta}
              onNext={() => setStep(1)}
            />
          )}
          {step === 1 && (
            <Step2
              lessons={lessons}
              onAdd={addLesson}
              onRemove={removeLesson}
              onNext={() => setStep(2)}
              onBack={() => setStep(0)}
            />
          )}
          {step === 2 && (
            <Step3
              lessons={lessons}
              onReorder={setLessons}
              onNext={() => setStep(3)}
              onBack={() => setStep(1)}
              courseId={courseId}
            />
          )}
          {step === 3 && (
            <Step4
              meta={meta}
              lessons={lessons}
              onBack={() => setStep(2)}
              onPublish={handlePublish}
              publishing={publishing}
              error={publishError}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
