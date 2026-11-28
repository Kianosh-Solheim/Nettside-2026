import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  collection,
  db,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  getDocs,
  handleFirestoreError,
  OperationType,
} from '../../firebase';
import {
  Plus,
  Search,
  Trash2,
  Edit2,
  Copy,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  GripVertical,
  Briefcase,
  GraduationCap,
  Wrench,
  FolderGit2,
  FileText,
  CheckCircle2,
  Loader2,
  AlertCircle,
  RefreshCw,
  Download,
  ChevronDown,
  ChevronUp,
  Save,
  Sparkles,
  X,
} from 'lucide-react';
import {
  ExperienceRole,
  CVDocument,
  CVLayout,
  CVSectionConfig,
  CVExperienceEntry,
  CVEducationEntry,
  CVSkillGroup,
  CVProjectEntry,
  CVCustomItem,
  SaveState,
  createId,
  formatDateRange,
  cloneExperienceToCVEntry,
  createInitialSections,
  reorderSectionsForLayout,
  sortExperiencesChronologically,
  hasSectionContent,
} from '../../types/career';
import { CVPreviewDocument } from './CVPreviewDocument';
import { exportCVToPdf } from '../../utils/cvPdfExport';

interface AdminProfileInfo {
  name?: string;
  role?: string;
  email?: string;
  location?: string;
  website?: string;
  phone?: string;
  mobile?: string;
}

interface CVBuilderTabProps {
  profile: AdminProfileInfo;
}

function isFirestoreTimestamp(val: any): boolean {
  return Boolean(val && typeof val === 'object' && typeof val.toMillis === 'function');
}

function stripUndefined<T>(obj: T): T {
  if (Array.isArray(obj)) {
    return obj.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (obj !== null && typeof obj === 'object' && Object.getPrototypeOf(obj) === Object.prototype) {
    const out: Record<string, any> = {};
    Object.entries(obj as Record<string, any>).forEach(([k, v]) => {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    });
    return out as T;
  }
  return obj;
}

function makeDefaultCV(profile: AdminProfileInfo, privateName = 'Master CV', layout: CVLayout = 'chronological'): CVDocument {
  return {
    id: createId('cv'),
    privateName,
    layout,
    header: {
      fullName: profile.name || 'Kianosh F. Solheim',
      headline: profile.role || '',
      email: profile.email || '',
      phone: profile.mobile || profile.phone || '',
      location: profile.location || '',
      website: profile.website || '',
      linkedin: '',
    },
    sections: createInitialSections(layout),
    summary: '',
    experiences: [],
    education: [],
    skills: [],
    highlightedAchievements: [],
    projects: [],
    customSections: {},
  };
}

export const CVBuilderTab: React.FC<CVBuilderTabProps> = ({ profile }) => {
  const [experiences, setExperiences] = useState<ExperienceRole[]>([]);
  const [cvs, setCvs] = useState<CVDocument[]>([]);
  const [activeCvId, setActiveCvId] = useState<string | null>(null);
  const [draftCv, setDraftCv] = useState<CVDocument | null>(null);
  const [loading, setLoading] = useState(true);

  // Save state
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveErrorMsg, setSaveErrorMsg] = useState<string>('');
  const saveTimeoutRef = useRef<number | null>(null);
  const pendingSaveRef = useRef<CVDocument | null>(null);

  // UI view state
  const [viewMode, setViewMode] = useState<'split' | 'editor' | 'preview'>('split');
  const [headerExpanded, setHeaderExpanded] = useState(false);
  const [sectionManagerOpen, setSectionManagerOpen] = useState(true);
  const [customSectionTitle, setCustomSectionTitle] = useState('');

  // Experience Library state
  const [librarySearch, setLibrarySearch] = useState('');
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<ExperienceRole | null>(null);
  const [roleSaveState, setRoleSaveState] = useState<SaveState>('idle');
  const [importingPublicCv, setImportingPublicCv] = useState(false);

  // Drag & Drop state
  const [dragPayload, setDragPayload] = useState<
    | { kind: 'library-role'; roleId: string }
    | { kind: 'cv-role'; fromIndex: number }
    | { kind: 'cv-bullet'; expId: string; fromIndex: number }
    | null
  >(null);
  const [dropSlotIndex, setDropSlotIndex] = useState<number | null>(null);

  // Subscribe to Experience Library & CV Documents
  useEffect(() => {
    const qExp = query(collection(db, 'cv_experiences'), orderBy('startDate', 'desc'));
    const unsubExp = onSnapshot(
      qExp,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as ExperienceRole[];
        setExperiences(list);
      },
      (err) => {
        console.error('cv_experiences listener error:', err);
        handleFirestoreError(err, OperationType.LIST, 'cv_experiences', true);
      }
    );

    const qCvs = query(collection(db, 'cv_documents'), orderBy('updatedAt', 'desc'));
    const unsubCvs = onSnapshot(
      qCvs,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as CVDocument[];
        setCvs(list);
        setLoading(false);

        setActiveCvId((prevId) => {
          if (prevId && list.some((c) => c.id === prevId)) return prevId;
          return list[0]?.id || null;
        });
      },
      (err) => {
        console.error('cv_documents listener error:', err);
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'cv_documents', true);
      }
    );

    return () => {
      unsubExp();
      unsubCvs();
    };
  }, []);

  // Load selected CV into draftCv when activeCvId changes (or initial load)
  useEffect(() => {
    if (!activeCvId) {
      setDraftCv(null);
      return;
    }
    const found = cvs.find((c) => c.id === activeCvId);
    if (found) {
      // Only overwrite draft if user isn't actively holding unsaved changes for this same CV
      if (!pendingSaveRef.current || pendingSaveRef.current.id !== found.id) {
        const cloned = JSON.parse(JSON.stringify(found)) as CVDocument;
        cloned.createdAt = found.createdAt;
        cloned.updatedAt = found.updatedAt;
        setDraftCv(cloned);
        setSaveState('saved');
      }
    }
  }, [activeCvId, cvs]);

  const persistCV = async (cvToSave: CVDocument) => {
    setSaveState('saving');
    setSaveErrorMsg('');
    pendingSaveRef.current = cvToSave;
    try {
      const { id, createdAt, updatedAt, ...rest } = cvToSave;
      const payload = stripUndefined({
        ...rest,
        privateName: (rest.privateName || 'Untitled CV').trim().slice(0, 200),
        updatedAt: serverTimestamp(),
        createdAt: isFirestoreTimestamp(createdAt) ? createdAt : serverTimestamp(),
      });
      await setDoc(doc(db, 'cv_documents', id), payload);
      if (pendingSaveRef.current?.id === id) {
        pendingSaveRef.current = null;
      }
      setSaveState('saved');
    } catch (error: any) {
      console.error('Failed to save CV:', error);
      setSaveState('error');
      setSaveErrorMsg(error?.message || 'Could not save changes');
    }
  };

  const updateDraftCV = (updater: (prev: CVDocument) => CVDocument, immediate = false) => {
    setDraftCv((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      pendingSaveRef.current = next;
      setSaveState('saving');
      if (saveTimeoutRef.current) {
        window.clearTimeout(saveTimeoutRef.current);
      }
      if (immediate) {
        void persistCV(next);
      } else {
        saveTimeoutRef.current = window.setTimeout(() => {
          void persistCV(next);
        }, 650);
      }
      return next;
    });
  };

  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) window.clearTimeout(saveTimeoutRef.current);
    };
  }, []);

  const handleCreateNewCV = async () => {
    const newName = `Tailored CV ${cvs.length + 1}`;
    const newCv = makeDefaultCV(profile, newName, 'chronological');
    setDraftCv(newCv);
    setActiveCvId(newCv.id);
    await persistCV(newCv);
  };

  const handleDuplicateCV = async () => {
    if (!draftCv) return;
    const copy: CVDocument = JSON.parse(JSON.stringify(draftCv));
    copy.id = createId('cv');
    copy.privateName = `${draftCv.privateName} (Copy)`;
    delete copy.createdAt;
    delete copy.updatedAt;
    setDraftCv(copy);
    setActiveCvId(copy.id);
    await persistCV(copy);
  };

  const handleDeleteCV = async (cvId: string) => {
    try {
      await deleteDoc(doc(db, 'cv_documents', cvId));
      if (activeCvId === cvId) {
        pendingSaveRef.current = null;
        const remaining = cvs.filter((c) => c.id !== cvId);
        setActiveCvId(remaining[0]?.id || null);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `cv_documents/${cvId}`, true);
    }
  };

  const handleSwitchLayout = (nextLayout: CVLayout) => {
    updateDraftCV((prev) => {
      const nextSections = reorderSectionsForLayout(nextLayout, prev.sections);
      const nextExperiences =
        nextLayout === 'chronological'
          ? sortExperiencesChronologically(prev.experiences)
          : prev.experiences;
      return {
        ...prev,
        layout: nextLayout,
        sections: nextSections,
        experiences: nextExperiences,
      };
    }, true);
  };

  // Experience Library CRUD
  const openNewRoleModal = () => {
    setEditingRole({
      id: createId('exp'),
      jobTitle: '',
      employer: '',
      startDate: '',
      endDate: '',
      isCurrent: false,
      location: '',
      description: '',
      achievements: [{ id: createId('ach'), text: '' }],
    });
    setRoleSaveState('idle');
    setRoleModalOpen(true);
  };

  const openEditRoleModal = (role: ExperienceRole) => {
    const cloned = JSON.parse(JSON.stringify(role)) as ExperienceRole;
    cloned.createdAt = role.createdAt;
    cloned.updatedAt = role.updatedAt;
    setEditingRole(cloned);
    setRoleSaveState('idle');
    setRoleModalOpen(true);
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRole) return;
    if (!editingRole.jobTitle.trim() || !editingRole.employer.trim() || !editingRole.startDate.trim()) {
      setRoleSaveState('error');
      return;
    }

    setRoleSaveState('saving');
    try {
      const cleanAchievements = (editingRole.achievements || [])
        .map((a) => ({ id: a.id || createId('ach'), text: a.text.trim() }))
        .filter((a) => a.text.length > 0);

      const { id, createdAt, updatedAt, ...rest } = editingRole;
      await setDoc(
        doc(db, 'cv_experiences', id),
        stripUndefined({
          ...rest,
          jobTitle: editingRole.jobTitle.trim(),
          employer: editingRole.employer.trim(),
          startDate: editingRole.startDate.trim(),
          endDate: editingRole.isCurrent ? '' : (editingRole.endDate || '').trim(),
          isCurrent: Boolean(editingRole.isCurrent),
          location: (editingRole.location || '').trim(),
          description: (editingRole.description || '').trim(),
          achievements: cleanAchievements,
          createdAt: isFirestoreTimestamp(createdAt) ? createdAt : serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      setRoleSaveState('saved');
      setRoleModalOpen(false);
      setEditingRole(null);
    } catch (error) {
      console.error('Failed to save experience role:', error);
      setRoleSaveState('error');
    }
  };

  const handleDeleteLibraryRole = async (roleId: string) => {
    try {
      await deleteDoc(doc(db, 'cv_experiences', roleId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `cv_experiences/${roleId}`, true);
    }
  };

  const handleImportFromPublicCV = async () => {
    setImportingPublicCv(true);
    try {
      const snap = await getDocs(query(collection(db, 'cv'), orderBy('order', 'asc')));
      for (const secDoc of snap.docs) {
        const secData = secDoc.data();
        const titleLower = (secData.title || '').toLowerCase();
        if (titleLower.includes('work') || titleLower.includes('experience') || titleLower.includes('volunteer')) {
          const items = Array.isArray(secData.items) ? secData.items : [];
          for (const item of items) {
            if (!item.title) continue;
            const dateStr = String(item.date || '');
            const parts = dateStr.split(/[-—–]/).map((s: string) => s.trim());
            const start = parts[0] || dateStr || '2024';
            const end = parts[1] || '';
            const isCurrent = /present/i.test(end) || /present/i.test(dateStr);
            const rawLines = String(item.description || '')
              .split('\n')
              .map((l: string) => l.replace(/^[-*•]\s*/, '').trim())
              .filter(Boolean);

            const newId = createId('exp');
            await setDoc(doc(db, 'cv_experiences', newId), {
              jobTitle: item.title,
              employer: item.subtitle || secData.title,
              startDate: start,
              endDate: isCurrent ? '' : end,
              isCurrent,
              location: '',
              description: rawLines.length === 1 ? rawLines[0] : '',
              achievements:
                rawLines.length > 1
                  ? rawLines.map((text: string) => ({ id: createId('ach'), text }))
                  : [],
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }
    } catch (error) {
      console.error('Failed to import from public CV:', error);
    } finally {
      setImportingPublicCv(false);
    }
  };

  // Filtered library roles
  const filteredExperiences = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    if (!q) return experiences;
    return experiences.filter(
      (r) =>
        r.jobTitle.toLowerCase().includes(q) ||
        r.employer.toLowerCase().includes(q) ||
        (r.location || '').toLowerCase().includes(q) ||
        (r.description || '').toLowerCase().includes(q) ||
        (r.achievements || []).some((a) => a.text.toLowerCase().includes(q))
    );
  }, [experiences, librarySearch]);

  // Insert or Reorder CV Experience helpers
  const insertLibraryRoleAt = (role: ExperienceRole, insertIndex?: number) => {
    if (!draftCv) return;
    const cloned = cloneExperienceToCVEntry(role);
    updateDraftCV((prev) => {
      const nextExps = [...prev.experiences];
      const idx =
        typeof insertIndex === 'number' && insertIndex >= 0 && insertIndex <= nextExps.length
          ? insertIndex
          : nextExps.length;
      nextExps.splice(idx, 0, cloned);
      return { ...prev, experiences: nextExps };
    });
  };

  const moveCVExperience = (fromIndex: number, toIndex: number) => {
    updateDraftCV((prev) => {
      const list = [...prev.experiences];
      if (toIndex < 0 || toIndex >= list.length || fromIndex === toIndex) return prev;
      const [moved] = list.splice(fromIndex, 1);
      list.splice(toIndex, 0, moved);
      return { ...prev, experiences: list };
    });
  };

  const removeCVExperience = (expId: string) => {
    updateDraftCV((prev) => ({
      ...prev,
      experiences: prev.experiences.filter((e) => e.id !== expId),
      projects: prev.projects.map((p) => ({
        ...p,
        relatedExperienceIds: (p.relatedExperienceIds || []).filter((rid) => rid !== expId),
      })),
    }));
  };

  const moveBullet = (expId: string, fromIdx: number, toIdx: number) => {
    updateDraftCV((prev) => ({
      ...prev,
      experiences: prev.experiences.map((exp) => {
        if (exp.id !== expId) return exp;
        const bullets = [...exp.bullets];
        if (toIdx < 0 || toIdx >= bullets.length || fromIdx === toIdx) return exp;
        const [moved] = bullets.splice(fromIdx, 1);
        bullets.splice(toIdx, 0, moved);
        return { ...exp, bullets };
      }),
    }));
  };

  const moveSection = (fromIdx: number, toIdx: number) => {
    updateDraftCV((prev) => {
      const ordered = [...prev.sections].sort((a, b) => a.order - b.order);
      if (toIdx < 0 || toIdx >= ordered.length) return prev;
      const [moved] = ordered.splice(fromIdx, 1);
      ordered.splice(toIdx, 0, moved);
      return {
        ...prev,
        sections: ordered.map((s, idx) => ({ ...s, order: idx })),
      };
    });
  };

  const handleDropOnSlot = (slotIdx: number) => {
    if (!dragPayload) return;
    if (dragPayload.kind === 'library-role') {
      const role = experiences.find((r) => r.id === dragPayload.roleId);
      if (role) {
        insertLibraryRoleAt(role, slotIdx);
      }
    } else if (dragPayload.kind === 'cv-role') {
      const adjusted =
        dragPayload.fromIndex < slotIdx ? Math.max(0, slotIdx - 1) : slotIdx;
      moveCVExperience(dragPayload.fromIndex, adjusted);
    }
    setDragPayload(null);
    setDropSlotIndex(null);
  };

  // Section renderers inside editor
  const renderSectionEditor = (section: CVSectionConfig) => {
    if (!draftCv) return null;

    if (section.key === 'summary') {
      return (
        <div className="space-y-3">
          <textarea
            rows={4}
            value={draftCv.summary}
            onChange={(e) =>
              updateDraftCV((prev) => ({ ...prev, summary: e.target.value }))
            }
            placeholder="Write a concise professional summary tailored to this CV..."
            className="w-full px-4 py-3 bg-paper border border-ink/10 rounded-xl text-sm leading-relaxed focus:outline-none focus:border-accent"
          />
        </div>
      );
    }

    if (section.key === 'experience') {
      return (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink/60">
            <span>
              Drag roles from the Experience Library into any slot below, or use Add / Move controls.
              Edits here only affect this CV.
            </span>
            {draftCv.experiences.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  updateDraftCV((prev) => ({
                    ...prev,
                    experiences: sortExperiencesChronologically(prev.experiences),
                  }))
                }
                className="text-xs font-semibold text-accent hover:underline cursor-pointer whitespace-nowrap"
              >
                Sort most recent first
              </button>
            )}
          </div>

          {/* Slot 0 drop zone */}
          <div
            onDragOver={(e) => {
              if (dragPayload?.kind === 'library-role' || dragPayload?.kind === 'cv-role') {
                e.preventDefault();
                setDropSlotIndex(0);
              }
            }}
            onDragLeave={() => setDropSlotIndex(null)}
            onDrop={(e) => {
              e.preventDefault();
              handleDropOnSlot(0);
            }}
            className={`transition-all rounded-xl ${
              dragPayload?.kind === 'library-role' || dragPayload?.kind === 'cv-role'
                ? dropSlotIndex === 0
                  ? 'h-12 border-2 border-dashed border-accent bg-accent/10 flex items-center justify-center text-xs font-semibold text-accent'
                  : 'h-7 border border-dashed border-ink/20 flex items-center justify-center text-[11px] text-ink/40'
                : 'h-1'
            }`}
          >
            {(dragPayload?.kind === 'library-role' || dragPayload?.kind === 'cv-role') &&
              (dropSlotIndex === 0 ? 'Release to insert at position 1' : 'Drop here (Position 1)')}
          </div>

          {draftCv.experiences.length === 0 ? (
            <div
              onDragOver={(e) => {
                if (dragPayload?.kind === 'library-role') {
                  e.preventDefault();
                  setDropSlotIndex(0);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                handleDropOnSlot(0);
              }}
              className="py-10 px-6 text-center border-2 border-dashed border-ink/15 rounded-2xl bg-paper/40"
            >
              <Briefcase size={24} className="mx-auto mb-2 text-ink/30" />
              <p className="text-sm font-medium text-ink/70">No work experience in this CV yet</p>
              <p className="text-xs text-ink/45 mt-1">
                Drag a role from the Experience Library beside the editor or click &ldquo;Add&rdquo; on any role.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {draftCv.experiences.map((exp, expIdx) => (
                <React.Fragment key={exp.id}>
                  <div
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', exp.id);
                      setDragPayload({ kind: 'cv-role', fromIndex: expIdx });
                    }}
                    onDragEnd={() => {
                      setDragPayload(null);
                      setDropSlotIndex(null);
                    }}
                    className="p-4 sm:p-5 rounded-2xl bg-paper border border-ink/10 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="p-1.5 rounded-lg text-ink/40 cursor-grab active:cursor-grabbing hover:text-ink hover:bg-surface"
                          title="Drag to reorder role"
                        >
                          <GripVertical size={16} />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-medium text-ink/45 tabular-nums">
                              #{expIdx + 1}
                            </span>
                            <h4 className="font-semibold text-sm text-ink truncate">
                              {exp.jobTitle || 'Untitled Role'}
                            </h4>
                            <span aria-hidden="true" className="text-ink/30">·</span>
                            <span className="text-xs text-ink/70">{exp.employer}</span>
                          </div>
                          <p className="text-xs text-ink/50 mt-0.5 tabular-nums">
                            {formatDateRange(exp.startDate, exp.endDate, exp.isCurrent)}
                            {exp.location ? ` · ${exp.location}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveCVExperience(expIdx, expIdx - 1)}
                          disabled={expIdx === 0}
                          aria-label={`Move ${exp.jobTitle} up`}
                          className="min-w-[36px] min-h-[36px] px-2.5 py-1.5 rounded-lg border border-ink/10 text-xs font-medium text-ink/70 hover:text-ink hover:bg-surface disabled:opacity-30 cursor-pointer inline-flex items-center gap-1"
                        >
                          <ArrowUp size={13} />
                          <span className="hidden sm:inline">Move up</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => moveCVExperience(expIdx, expIdx + 1)}
                          disabled={expIdx === draftCv.experiences.length - 1}
                          aria-label={`Move ${exp.jobTitle} down`}
                          className="min-w-[36px] min-h-[36px] px-2.5 py-1.5 rounded-lg border border-ink/10 text-xs font-medium text-ink/70 hover:text-ink hover:bg-surface disabled:opacity-30 cursor-pointer inline-flex items-center gap-1"
                        >
                          <ArrowDown size={13} />
                          <span className="hidden sm:inline">Move down</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeCVExperience(exp.id)}
                          aria-label={`Remove ${exp.jobTitle} from this CV`}
                          className="min-w-[36px] min-h-[36px] px-2.5 py-1.5 rounded-lg border border-red-500/20 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer inline-flex items-center gap-1"
                        >
                          <Trash2 size={13} />
                          <span className="hidden sm:inline">Remove</span>
                        </button>
                      </div>
                    </div>

                    {/* CV-specific editable fields */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-ink/5">
                      <div>
                        <label className="block text-[11px] font-medium text-ink/55 mb-1">
                          Role Title (this CV)
                        </label>
                        <input
                          type="text"
                          value={exp.jobTitle}
                          onChange={(e) =>
                            updateDraftCV((prev) => ({
                              ...prev,
                              experiences: prev.experiences.map((item) =>
                                item.id === exp.id ? { ...item, jobTitle: e.target.value } : item
                              ),
                            }))
                          }
                          className="w-full px-3 py-2 bg-surface border border-ink/10 rounded-lg text-sm focus:outline-none focus:border-accent"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-ink/55 mb-1">
                          Employer
                        </label>
                        <input
                          type="text"
                          value={exp.employer}
                          onChange={(e) =>
                            updateDraftCV((prev) => ({
                              ...prev,
                              experiences: prev.experiences.map((item) =>
                                item.id === exp.id ? { ...item, employer: e.target.value } : item
                              ),
                            }))
                          }
                          className="w-full px-3 py-2 bg-surface border border-ink/10 rounded-lg text-sm focus:outline-none focus:border-accent"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-medium text-ink/55 mb-1">
                            Start Date
                          </label>
                          <input
                            type="text"
                            placeholder="YYYY-MM or Jan 2023"
                            value={exp.startDate}
                            onChange={(e) =>
                              updateDraftCV((prev) => ({
                                ...prev,
                                experiences: prev.experiences.map((item) =>
                                  item.id === exp.id ? { ...item, startDate: e.target.value } : item
                                ),
                              }))
                            }
                            className="w-full px-3 py-2 bg-surface border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-ink/55 mb-1">
                            End Date
                          </label>
                          <input
                            type="text"
                            disabled={exp.isCurrent}
                            placeholder={exp.isCurrent ? 'Present' : 'YYYY-MM'}
                            value={exp.isCurrent ? 'Present' : exp.endDate}
                            onChange={(e) =>
                              updateDraftCV((prev) => ({
                                ...prev,
                                experiences: prev.experiences.map((item) =>
                                  item.id === exp.id ? { ...item, endDate: e.target.value } : item
                                ),
                              }))
                            }
                            className="w-full px-3 py-2 bg-surface border border-ink/10 rounded-lg text-xs disabled:opacity-60 focus:outline-none focus:border-accent"
                          />
                        </div>
                      </div>
                      <div className="flex items-end justify-between gap-3">
                        <div className="flex-1">
                          <label className="block text-[11px] font-medium text-ink/55 mb-1">
                            Location (optional)
                          </label>
                          <input
                            type="text"
                            value={exp.location}
                            onChange={(e) =>
                              updateDraftCV((prev) => ({
                                ...prev,
                                experiences: prev.experiences.map((item) =>
                                  item.id === exp.id ? { ...item, location: e.target.value } : item
                                ),
                              }))
                            }
                            className="w-full px-3 py-2 bg-surface border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
                          />
                        </div>
                        <label className="inline-flex items-center gap-2 pb-2 text-xs text-ink/75 cursor-pointer select-none whitespace-nowrap">
                          <input
                            type="checkbox"
                            checked={exp.isCurrent}
                            onChange={(e) =>
                              updateDraftCV((prev) => ({
                                ...prev,
                                experiences: prev.experiences.map((item) =>
                                  item.id === exp.id
                                    ? {
                                        ...item,
                                        isCurrent: e.target.checked,
                                        endDate: e.target.checked ? '' : item.endDate,
                                      }
                                    : item
                                ),
                              }))
                            }
                            className="accent-accent w-4 h-4"
                          />
                          Current (Present)
                        </label>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-ink/55 mb-1">
                        Role Summary (optional)
                      </label>
                      <textarea
                        rows={2}
                        value={exp.description}
                        onChange={(e) =>
                          updateDraftCV((prev) => ({
                            ...prev,
                            experiences: prev.experiences.map((item) =>
                              item.id === exp.id ? { ...item, description: e.target.value } : item
                            ),
                          }))
                        }
                        placeholder="Optional context paragraph for this role..."
                        className="w-full px-3 py-2 bg-surface border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
                      />
                    </div>

                    {/* Tailored Achievement Bullets */}
                    <div className="space-y-2 pt-2 border-t border-ink/5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-ink/75">
                          Achievements ({exp.bullets.filter((b) => b.included).length}/{exp.bullets.length} included)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateDraftCV((prev) => ({
                              ...prev,
                              experiences: prev.experiences.map((item) =>
                                item.id === exp.id
                                  ? {
                                      ...item,
                                      bullets: [
                                        ...item.bullets,
                                        { id: createId('bul'), text: '', included: true },
                                      ],
                                    }
                                  : item
                              ),
                            }))
                          }
                          className="text-xs font-semibold text-accent hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus size={13} />
                          Add bullet
                        </button>
                      </div>

                      <div className="space-y-2">
                        {exp.bullets.map((bullet, bIdx) => (
                          <div
                            key={bullet.id}
                            draggable
                            onDragStart={(e) => {
                              e.stopPropagation();
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', bullet.id);
                              setDragPayload({ kind: 'cv-bullet', expId: exp.id, fromIndex: bIdx });
                            }}
                            onDragOver={(e) => {
                              if (dragPayload?.kind === 'cv-bullet' && dragPayload.expId === exp.id) {
                                e.preventDefault();
                                e.stopPropagation();
                              }
                            }}
                            onDrop={(e) => {
                              if (dragPayload?.kind === 'cv-bullet' && dragPayload.expId === exp.id) {
                                e.preventDefault();
                                e.stopPropagation();
                                moveBullet(exp.id, dragPayload.fromIndex, bIdx);
                                setDragPayload(null);
                              }
                            }}
                            className={`flex items-start gap-2 p-2 rounded-xl border transition-colors ${
                              bullet.included
                                ? 'bg-surface border-ink/10'
                                : 'bg-paper/40 border-ink/5 opacity-60'
                            }`}
                          >
                            <span
                              className="mt-2 text-ink/35 cursor-grab active:cursor-grabbing"
                              title="Drag to reorder bullet"
                            >
                              <GripVertical size={14} />
                            </span>
                            <input
                              type="checkbox"
                              checked={bullet.included}
                              aria-label={`Include achievement ${bIdx + 1}`}
                              onChange={(e) =>
                                updateDraftCV((prev) => ({
                                  ...prev,
                                  experiences: prev.experiences.map((item) =>
                                    item.id === exp.id
                                      ? {
                                          ...item,
                                          bullets: item.bullets.map((b) =>
                                            b.id === bullet.id ? { ...b, included: e.target.checked } : b
                                          ),
                                        }
                                      : item
                                  ),
                                }))
                              }
                              className="mt-2.5 accent-accent w-4 h-4 shrink-0 cursor-pointer"
                            />
                            <textarea
                              rows={2}
                              value={bullet.text}
                              placeholder="Tailor achievement wording for this CV..."
                              onChange={(e) =>
                                updateDraftCV((prev) => ({
                                  ...prev,
                                  experiences: prev.experiences.map((item) =>
                                    item.id === exp.id
                                      ? {
                                          ...item,
                                          bullets: item.bullets.map((b) =>
                                            b.id === bullet.id ? { ...b, text: e.target.value } : b
                                          ),
                                        }
                                      : item
                                  ),
                                }))
                              }
                              className="flex-1 px-2.5 py-1.5 bg-paper border border-ink/10 rounded-lg text-xs leading-snug focus:outline-none focus:border-accent resize-y"
                            />
                            <div className="flex flex-col sm:flex-row items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => moveBullet(exp.id, bIdx, bIdx - 1)}
                                disabled={bIdx === 0}
                                aria-label="Move bullet up"
                                className="p-1.5 rounded-md border border-ink/10 text-ink/60 hover:text-ink disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveBullet(exp.id, bIdx, bIdx + 1)}
                                disabled={bIdx === exp.bullets.length - 1}
                                aria-label="Move bullet down"
                                className="p-1.5 rounded-md border border-ink/10 text-ink/60 hover:text-ink disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateDraftCV((prev) => ({
                                    ...prev,
                                    experiences: prev.experiences.map((item) =>
                                      item.id === exp.id
                                        ? {
                                            ...item,
                                            bullets: item.bullets.filter((b) => b.id !== bullet.id),
                                          }
                                        : item
                                    ),
                                  }))
                                }
                                aria-label="Remove bullet"
                                className="p-1.5 rounded-md border border-red-500/15 text-red-500 hover:bg-red-500/10 cursor-pointer"
                              >
                                <X size={12} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Drop slot after role expIdx */}
                  <div
                    onDragOver={(e) => {
                      if (dragPayload?.kind === 'library-role' || dragPayload?.kind === 'cv-role') {
                        e.preventDefault();
                        setDropSlotIndex(expIdx + 1);
                      }
                    }}
                    onDragLeave={() => setDropSlotIndex(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDropOnSlot(expIdx + 1);
                    }}
                    className={`transition-all rounded-xl ${
                      dragPayload?.kind === 'library-role' || dragPayload?.kind === 'cv-role'
                        ? dropSlotIndex === expIdx + 1
                          ? 'h-12 border-2 border-dashed border-accent bg-accent/10 flex items-center justify-center text-xs font-semibold text-accent'
                          : 'h-7 border border-dashed border-ink/20 flex items-center justify-center text-[11px] text-ink/40'
                        : 'h-1'
                    }`}
                  >
                    {(dragPayload?.kind === 'library-role' || dragPayload?.kind === 'cv-role') &&
                      (dropSlotIndex === expIdx + 1
                        ? `Release to place at position ${expIdx + 2}`
                        : `Drop here (Position ${expIdx + 2})`)}
                  </div>
                </React.Fragment>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (section.key === 'education') {
      return (
        <div className="space-y-4">
          {draftCv.education.map((edu, idx) => (
            <div key={edu.id} className="p-4 rounded-xl bg-paper border border-ink/10 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink/70">Education #{idx + 1}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() =>
                      updateDraftCV((prev) => {
                        const list = [...prev.education];
                        const [m] = list.splice(idx, 1);
                        list.splice(idx - 1, 0, m);
                        return { ...prev, education: list };
                      })
                    }
                    className="p-1.5 rounded-lg border border-ink/10 text-ink/60 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    disabled={idx === draftCv.education.length - 1}
                    onClick={() =>
                      updateDraftCV((prev) => {
                        const list = [...prev.education];
                        const [m] = list.splice(idx, 1);
                        list.splice(idx + 1, 0, m);
                        return { ...prev, education: list };
                      })
                    }
                    className="p-1.5 rounded-lg border border-ink/10 text-ink/60 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateDraftCV((prev) => ({
                        ...prev,
                        education: prev.education.filter((e) => e.id !== edu.id),
                      }))
                    }
                    className="p-1.5 rounded-lg border border-red-500/20 text-red-500 hover:bg-red-500/10 cursor-pointer"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="Degree / Program"
                  value={edu.degree}
                  onChange={(e) =>
                    updateDraftCV((prev) => ({
                      ...prev,
                      education: prev.education.map((x) =>
                        x.id === edu.id ? { ...x, degree: e.target.value } : x
                      ),
                    }))
                  }
                  className="px-3 py-2 bg-surface border border-ink/10 rounded-lg text-sm focus:outline-none focus:border-accent"
                />
                <input
                  type="text"
                  placeholder="Institution"
                  value={edu.institution}
                  onChange={(e) =>
                    updateDraftCV((prev) => ({
                      ...prev,
                      education: prev.education.map((x) =>
                        x.id === edu.id ? { ...x, institution: e.target.value } : x
                      ),
                    }))
                  }
                  className="px-3 py-2 bg-surface border border-ink/10 rounded-lg text-sm focus:outline-none focus:border-accent"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Start (e.g. 2022-08)"
                    value={edu.startDate}
                    onChange={(e) =>
                      updateDraftCV((prev) => ({
                        ...prev,
                        education: prev.education.map((x) =>
                          x.id === edu.id ? { ...x, startDate: e.target.value } : x
                        ),
                      }))
                    }
                    className="px-3 py-2 bg-surface border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
                  />
                  <input
                    type="text"
                    disabled={edu.isCurrent}
                    placeholder={edu.isCurrent ? 'Present' : 'End'}
                    value={edu.isCurrent ? 'Present' : edu.endDate}
                    onChange={(e) =>
                      updateDraftCV((prev) => ({
                        ...prev,
                        education: prev.education.map((x) =>
                          x.id === edu.id ? { ...x, endDate: e.target.value } : x
                        ),
                      }))
                    }
                    className="px-3 py-2 bg-surface border border-ink/10 rounded-lg text-xs disabled:opacity-60 focus:outline-none focus:border-accent"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    placeholder="Location (optional)"
                    value={edu.location}
                    onChange={(e) =>
                      updateDraftCV((prev) => ({
                        ...prev,
                        education: prev.education.map((x) =>
                          x.id === edu.id ? { ...x, location: e.target.value } : x
                        ),
                      }))
                    }
                    className="flex-1 px-3 py-2 bg-surface border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
                  />
                  <label className="inline-flex items-center gap-1.5 text-xs text-ink/70 whitespace-nowrap cursor-pointer">
                    <input
                      type="checkbox"
                      checked={edu.isCurrent}
                      onChange={(e) =>
                        updateDraftCV((prev) => ({
                          ...prev,
                          education: prev.education.map((x) =>
                            x.id === edu.id
                              ? { ...x, isCurrent: e.target.checked, endDate: e.target.checked ? '' : x.endDate }
                              : x
                          ),
                        }))
                      }
                      className="accent-accent"
                    />
                    Present
                  </label>
                </div>
              </div>
              <input
                type="text"
                placeholder="Honors, thesis, relevant coursework (optional)"
                value={edu.details}
                onChange={(e) =>
                  updateDraftCV((prev) => ({
                    ...prev,
                    education: prev.education.map((x) =>
                      x.id === edu.id ? { ...x, details: e.target.value } : x
                    ),
                  }))
                }
                className="w-full px-3 py-2 bg-surface border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
              />
            </div>
          ))}
          <button
            type="button"
            onClick={() => {
              const entry: CVEducationEntry = {
                id: createId('edu'),
                degree: '',
                institution: '',
                startDate: '',
                endDate: '',
                isCurrent: false,
                location: '',
                details: '',
              };
              updateDraftCV((prev) => ({ ...prev, education: [...prev.education, entry] }));
            }}
            className="w-full py-2.5 rounded-xl border border-dashed border-ink/20 text-xs font-semibold text-ink/70 hover:border-accent hover:text-accent transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus size={14} /> Add Education Entry
          </button>
        </div>
      );
    }

    if (section.key === 'skills') {
      return (
        <div className="space-y-5">
          {/* Skill Groups */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-ink/70">Skill Groups</h4>
              <button
                type="button"
                onClick={() => {
                  const grp: CVSkillGroup = { id: createId('sk'), category: '', items: [] };
                  updateDraftCV((prev) => ({ ...prev, skills: [...prev.skills, grp] }));
                }}
                className="text-xs font-semibold text-accent hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus size={13} /> Add Skill Group
              </button>
            </div>

            {draftCv.skills.map((grp) => (
              <div key={grp.id} className="flex flex-col sm:flex-row gap-2 p-3 rounded-xl bg-paper border border-ink/10">
                <input
                  type="text"
                  placeholder="Category (e.g. Languages & Frameworks)"
                  value={grp.category}
                  onChange={(e) =>
                    updateDraftCV((prev) => ({
                      ...prev,
                      skills: prev.skills.map((s) =>
                        s.id === grp.id ? { ...s, category: e.target.value } : s
                      ),
                    }))
                  }
                  className="sm:w-52 px-3 py-2 bg-surface border border-ink/10 rounded-lg text-xs font-semibold focus:outline-none focus:border-accent"
                />
                <input
                  type="text"
                  placeholder="Comma-separated skills (e.g. TypeScript, React, Python)"
                  value={grp.items.join(', ')}
                  onChange={(e) =>
                    updateDraftCV((prev) => ({
                      ...prev,
                      skills: prev.skills.map((s) =>
                        s.id === grp.id
                          ? { ...s, items: e.target.value.split(',').map((t) => t.trimStart()) }
                          : s
                      ),
                    }))
                  }
                  className="flex-1 px-3 py-2 bg-surface border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateDraftCV((prev) => ({
                      ...prev,
                      skills: prev.skills.filter((s) => s.id !== grp.id),
                    }))
                  }
                  className="p-2 rounded-lg border border-red-500/20 text-red-500 hover:bg-red-500/10 self-start sm:self-center cursor-pointer"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>

          {/* Highlighted Achievements for Skills-focused CV */}
          <div className="space-y-2 pt-3 border-t border-ink/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-semibold text-ink/75">
                  Highlighted Key Achievements
                </h4>
                <p className="text-[11px] text-ink/45">
                  Displayed prominently in the Skills section (ideal for Skills-Focused layout).
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  updateDraftCV((prev) => ({
                    ...prev,
                    highlightedAchievements: [
                      ...(prev.highlightedAchievements || []),
                      { id: createId('hl'), text: '', roleLabel: '' },
                    ],
                  }))
                }
                className="text-xs font-semibold text-accent hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus size={13} /> Add Highlight
              </button>
            </div>

            {(draftCv.highlightedAchievements || []).map((hl) => (
              <div key={hl.id} className="flex flex-col sm:flex-row gap-2 p-2.5 rounded-xl bg-paper border border-ink/10">
                <input
                  type="text"
                  placeholder="Measurable achievement..."
                  value={hl.text}
                  onChange={(e) =>
                    updateDraftCV((prev) => ({
                      ...prev,
                      highlightedAchievements: prev.highlightedAchievements.map((x) =>
                        x.id === hl.id ? { ...x, text: e.target.value } : x
                      ),
                    }))
                  }
                  className="flex-1 px-3 py-2 bg-surface border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
                />
                <input
                  type="text"
                  placeholder="Role context (optional)"
                  value={hl.roleLabel || ''}
                  onChange={(e) =>
                    updateDraftCV((prev) => ({
                      ...prev,
                      highlightedAchievements: prev.highlightedAchievements.map((x) =>
                        x.id === hl.id ? { ...x, roleLabel: e.target.value } : x
                      ),
                    }))
                  }
                  className="sm:w-44 px-3 py-2 bg-surface border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateDraftCV((prev) => ({
                      ...prev,
                      highlightedAchievements: prev.highlightedAchievements.filter((x) => x.id !== hl.id),
                    }))
                  }
                  className="p-2 rounded-lg border border-red-500/20 text-red-500 hover:bg-red-500/10 self-start sm:self-center cursor-pointer"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (section.key === 'projects') {
      return (
        <div className="space-y-4">
          {draftCv.projects.map((proj, idx) => (
            <div key={proj.id} className="p-4 rounded-xl bg-paper border border-ink/10 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink/70">Project #{idx + 1}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() =>
                      updateDraftCV((prev) => {
                        const list = [...prev.projects];
                        const [m] = list.splice(idx, 1);
                        list.splice(idx - 1, 0, m);
                        return { ...prev, projects: list };
                      })
                    }
                    className="p-1.5 rounded-lg border border-ink/10 text-ink/60 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    disabled={idx === draftCv.projects.length - 1}
                    onClick={() =>
                      updateDraftCV((prev) => {
                        const list = [...prev.projects];
                        const [m] = list.splice(idx, 1);
                        list.splice(idx + 1, 0, m);
                        return { ...prev, projects: list };
                      })
                    }
                    className="p-1.5 rounded-lg border border-ink/10 text-ink/60 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateDraftCV((prev) => ({
                        ...prev,
                        projects: prev.projects.filter((p) => p.id !== proj.id),
                      }))
                    }
                    className="p-1.5 rounded-lg border border-red-500/20 text-red-500 hover:bg-red-500/10 cursor-pointer"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="Project Name"
                  value={proj.name}
                  onChange={(e) =>
                    updateDraftCV((prev) => ({
                      ...prev,
                      projects: prev.projects.map((x) =>
                        x.id === proj.id ? { ...x, name: e.target.value } : x
                      ),
                    }))
                  }
                  className="px-3 py-2 bg-surface border border-ink/10 rounded-lg text-sm focus:outline-none focus:border-accent"
                />
                <input
                  type="text"
                  placeholder="Role / Context (e.g. Lead Engineer)"
                  value={proj.roleLabel}
                  onChange={(e) =>
                    updateDraftCV((prev) => ({
                      ...prev,
                      projects: prev.projects.map((x) =>
                        x.id === proj.id ? { ...x, roleLabel: e.target.value } : x
                      ),
                    }))
                  }
                  className="px-3 py-2 bg-surface border border-ink/10 rounded-lg text-sm focus:outline-none focus:border-accent"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Start (YYYY-MM)"
                    value={proj.startDate}
                    onChange={(e) =>
                      updateDraftCV((prev) => ({
                        ...prev,
                        projects: prev.projects.map((x) =>
                          x.id === proj.id ? { ...x, startDate: e.target.value } : x
                        ),
                      }))
                    }
                    className="px-3 py-2 bg-surface border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
                  />
                  <input
                    type="text"
                    disabled={proj.isCurrent}
                    placeholder={proj.isCurrent ? 'Present' : 'End'}
                    value={proj.isCurrent ? 'Present' : proj.endDate}
                    onChange={(e) =>
                      updateDraftCV((prev) => ({
                        ...prev,
                        projects: prev.projects.map((x) =>
                          x.id === proj.id ? { ...x, endDate: e.target.value } : x
                        ),
                      }))
                    }
                    className="px-3 py-2 bg-surface border border-ink/10 rounded-lg text-xs disabled:opacity-60 focus:outline-none focus:border-accent"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    placeholder="Link (optional)"
                    value={proj.link}
                    onChange={(e) =>
                      updateDraftCV((prev) => ({
                        ...prev,
                        projects: prev.projects.map((x) =>
                          x.id === proj.id ? { ...x, link: e.target.value } : x
                        ),
                      }))
                    }
                    className="flex-1 px-3 py-2 bg-surface border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
                  />
                  <label className="inline-flex items-center gap-1.5 text-xs text-ink/70 whitespace-nowrap cursor-pointer">
                    <input
                      type="checkbox"
                      checked={proj.isCurrent}
                      onChange={(e) =>
                        updateDraftCV((prev) => ({
                          ...prev,
                          projects: prev.projects.map((x) =>
                            x.id === proj.id
                              ? { ...x, isCurrent: e.target.checked, endDate: e.target.checked ? '' : x.endDate }
                              : x
                          ),
                        }))
                      }
                      className="accent-accent"
                    />
                    Present
                  </label>
                </div>
              </div>

              <textarea
                rows={2}
                placeholder="Project description & outcomes..."
                value={proj.description}
                onChange={(e) =>
                  updateDraftCV((prev) => ({
                    ...prev,
                    projects: prev.projects.map((x) =>
                      x.id === proj.id ? { ...x, description: e.target.value } : x
                    ),
                  }))
                }
                className="w-full px-3 py-2 bg-surface border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
              />

              {/* Related Roles linking for Project-Based layout */}
              {draftCv.experiences.length > 0 && (
                <div className="pt-2 border-t border-ink/5">
                  <span className="block text-[11px] font-medium text-ink/60 mb-1.5">
                    Related Roles (shown with project in Project-Based layout):
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {draftCv.experiences.map((exp) => {
                      const linked = (proj.relatedExperienceIds || []).includes(exp.id);
                      return (
                        <label
                          key={exp.id}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs cursor-pointer transition-colors ${
                            linked
                              ? 'border-accent bg-accent/10 text-ink font-medium'
                              : 'border-ink/10 bg-surface text-ink/65'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={linked}
                            onChange={(e) =>
                              updateDraftCV((prev) => ({
                                ...prev,
                                projects: prev.projects.map((x) => {
                                  if (x.id !== proj.id) return x;
                                  const existing = x.relatedExperienceIds || [];
                                  return {
                                    ...x,
                                    relatedExperienceIds: e.target.checked
                                      ? [...existing, exp.id]
                                      : existing.filter((id) => id !== exp.id),
                                  };
                                }),
                              }))
                            }
                            className="accent-accent"
                          />
                          <span>
                            {exp.jobTitle} ({exp.employer})
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ))}

          <button
            type="button"
            onClick={() => {
              const proj: CVProjectEntry = {
                id: createId('proj'),
                name: '',
                roleLabel: '',
                startDate: '',
                endDate: '',
                isCurrent: false,
                link: '',
                description: '',
                bullets: [],
                relatedExperienceIds: [],
              };
              updateDraftCV((prev) => ({ ...prev, projects: [...prev.projects, proj] }));
            }}
            className="w-full py-2.5 rounded-xl border border-dashed border-ink/20 text-xs font-semibold text-ink/70 hover:border-accent hover:text-accent transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus size={14} /> Add Project
          </button>
        </div>
      );
    }

    // Custom section
    const customItems = (draftCv.customSections || {})[section.id] || [];
    return (
      <div className="space-y-3">
        {customItems.map((item) => (
          <div key={item.id} className="p-3 rounded-xl bg-paper border border-ink/10 space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                placeholder="Title"
                value={item.title}
                onChange={(e) =>
                  updateDraftCV((prev) => ({
                    ...prev,
                    customSections: {
                      ...prev.customSections,
                      [section.id]: customItems.map((c) =>
                        c.id === item.id ? { ...c, title: e.target.value } : c
                      ),
                    },
                  }))
                }
                className="px-3 py-2 bg-surface border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
              />
              <input
                type="text"
                placeholder="Subtitle / Org"
                value={item.subtitle}
                onChange={(e) =>
                  updateDraftCV((prev) => ({
                    ...prev,
                    customSections: {
                      ...prev.customSections,
                      [section.id]: customItems.map((c) =>
                        c.id === item.id ? { ...c, subtitle: e.target.value } : c
                      ),
                    },
                  }))
                }
                className="px-3 py-2 bg-surface border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Date"
                  value={item.date}
                  onChange={(e) =>
                    updateDraftCV((prev) => ({
                      ...prev,
                      customSections: {
                        ...prev.customSections,
                        [section.id]: customItems.map((c) =>
                          c.id === item.id ? { ...c, date: e.target.value } : c
                        ),
                      },
                    }))
                  }
                  className="flex-1 px-3 py-2 bg-surface border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateDraftCV((prev) => ({
                      ...prev,
                      customSections: {
                        ...prev.customSections,
                        [section.id]: customItems.filter((c) => c.id !== item.id),
                      },
                    }))
                  }
                  className="p-2 rounded-lg border border-red-500/20 text-red-500 hover:bg-red-500/10 cursor-pointer"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
            <input
              type="text"
              placeholder="Details (optional)"
              value={item.description}
              onChange={(e) =>
                updateDraftCV((prev) => ({
                  ...prev,
                  customSections: {
                    ...prev.customSections,
                    [section.id]: customItems.map((c) =>
                      c.id === item.id ? { ...c, description: e.target.value } : c
                    ),
                  },
                }))
              }
              className="w-full px-3 py-2 bg-surface border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
            />
          </div>
        ))}
        <button
          type="button"
          onClick={() => {
            const item: CVCustomItem = {
              id: createId('citem'),
              title: '',
              subtitle: '',
              date: '',
              description: '',
            };
            updateDraftCV((prev) => ({
              ...prev,
              customSections: {
                ...prev.customSections,
                [section.id]: [...customItems, item],
              },
            }));
          }}
          className="w-full py-2 rounded-xl border border-dashed border-ink/20 text-xs font-semibold text-ink/70 hover:border-accent hover:text-accent cursor-pointer inline-flex items-center justify-center gap-1"
        >
          <Plus size={13} /> Add Item to {section.title}
        </button>
      </div>
    );
  };

  const orderedSections = useMemo(
    () => (draftCv ? [...draftCv.sections].sort((a, b) => a.order - b.order) : []),
    [draftCv]
  );

  if (loading) {
    return (
      <div className="py-24 flex items-center justify-center">
        <Loader2 className="animate-spin text-accent" size={28} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Workspace Header & CV Switcher */}
      <div className="bg-surface rounded-3xl border border-ink/10 p-5 md:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl sm:text-3xl font-serif">CV Builder & Experience Library</h2>
            <p className="text-xs text-ink/55 mt-1">
              Build reusable roles once, tailor multiple private CVs independently, and export selectable PDFs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {draftCv && (
              <div className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-xl bg-paper border border-ink/10">
                {saveState === 'saving' && (
                  <>
                    <Loader2 size={13} className="animate-spin text-amber-500" />
                    <span className="text-ink/75 font-medium">Saving...</span>
                  </>
                )}
                {saveState === 'saved' && (
                  <>
                    <CheckCircle2 size={13} className="text-emerald-500" />
                    <span className="text-ink/75 font-medium">Saved</span>
                  </>
                )}
                {saveState === 'error' && (
                  <>
                    <AlertCircle size={13} className="text-red-500" />
                    <span className="text-red-500 font-medium" title={saveErrorMsg}>
                      Needs retry
                    </span>
                    <button
                      type="button"
                      onClick={() => draftCv && persistCV(draftCv)}
                      className="ml-1 underline font-semibold text-red-500 hover:text-red-400 cursor-pointer"
                    >
                      Retry
                    </button>
                  </>
                )}
                {saveState === 'idle' && <span className="text-ink/50">Ready</span>}
              </div>
            )}

            <button
              type="button"
              onClick={handleCreateNewCV}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent text-white text-xs font-semibold hover:bg-accent/90 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus size={14} />
              New CV
            </button>

            {draftCv && (
              <>
                <button
                  type="button"
                  onClick={() => persistCV(draftCv)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-paper border border-ink/10 text-xs font-semibold text-ink hover:border-accent transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Save size={14} />
                  Save
                </button>
                <button
                  type="button"
                  onClick={handleDuplicateCV}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-paper border border-ink/10 text-xs font-semibold text-ink hover:border-accent transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Copy size={14} />
                  Duplicate
                </button>
                <button
                  type="button"
                  onClick={() => exportCVToPdf(draftCv, draftCv.privateName || draftCv.header.fullName)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-paper border border-ink/10 text-xs font-semibold text-ink hover:border-accent transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download size={14} />
                  Export PDF
                </button>
              </>
            )}
          </div>
        </div>

        {/* CV Selection, Private Name, Layout Switcher & View Toggle */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-4 border-t border-ink/10">
          <div className="md:col-span-4">
            <label className="block text-[11px] font-medium text-ink/55 mb-1">
              Open Saved CV ({cvs.length})
            </label>
            <select
              value={activeCvId || ''}
              onChange={(e) => {
                if (pendingSaveRef.current) {
                  void persistCV(pendingSaveRef.current);
                }
                setActiveCvId(e.target.value || null);
              }}
              className="w-full px-3.5 py-2.5 bg-paper border border-ink/10 rounded-xl text-sm text-ink focus:outline-none focus:border-accent"
            >
              {cvs.length === 0 && <option value="">No CVs created yet</option>}
              {cvs.map((cv) => (
                <option key={cv.id} value={cv.id}>
                  {cv.privateName} ({cv.layout})
                </option>
              ))}
            </select>
          </div>

          {draftCv && (
            <>
              <div className="md:col-span-4">
                <label className="block text-[11px] font-medium text-ink/55 mb-1">
                  Private CV Name (Admin-only, hidden from PDF)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={draftCv.privateName}
                    onChange={(e) =>
                      updateDraftCV((prev) => ({ ...prev, privateName: e.target.value }))
                    }
                    placeholder="e.g. Technical Backend CV"
                    className="flex-1 px-3.5 py-2.5 bg-paper border border-ink/10 rounded-xl text-sm font-medium focus:outline-none focus:border-accent"
                  />
                  {cvs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleDeleteCV(draftCv.id)}
                      title="Delete this CV"
                      aria-label="Delete this CV"
                      className="p-2.5 rounded-xl border border-red-500/20 text-red-500 hover:bg-red-500/10 cursor-pointer shrink-0"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </div>

              <div className="md:col-span-4 flex flex-col justify-between gap-2">
                <label className="block text-[11px] font-medium text-ink/55">
                  CV Layout & Workspace View
                </label>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex p-1 rounded-xl bg-paper border border-ink/10">
                    {(
                      [
                        { id: 'chronological', label: 'Chronological' },
                        { id: 'skills-focused', label: 'Skills' },
                        { id: 'project-based', label: 'Projects' },
                      ] as const
                    ).map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => handleSwitchLayout(l.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          draftCv.layout === l.id
                            ? 'bg-accent text-white'
                            : 'text-ink/65 hover:text-ink'
                        }`}
                      >
                        {l.label}
                      </button>
                    ))}
                  </div>

                  <div className="inline-flex p-1 rounded-xl bg-paper border border-ink/10">
                    {(
                      [
                        { id: 'split', label: 'Split' },
                        { id: 'editor', label: 'Editor' },
                        { id: 'preview', label: 'Preview' },
                      ] as const
                    ).map((vm) => (
                      <button
                        key={vm.id}
                        type="button"
                        onClick={() => setViewMode(vm.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          viewMode === vm.id
                            ? 'bg-ink text-paper'
                            : 'text-ink/65 hover:text-ink'
                        }`}
                      >
                        {vm.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Main Split Workspace: Experience Library beside CV Editor (+ Live Preview) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Experience Library Column */}
        {viewMode !== 'preview' && (
          <aside className="lg:col-span-4 xl:col-span-4 bg-surface rounded-3xl border border-ink/10 p-5 space-y-4 lg:sticky lg:top-24">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-lg font-serif font-semibold">Experience Library</h3>
                <p className="text-xs text-ink/50 tabular-nums">
                  {experiences.length} {experiences.length === 1 ? 'role' : 'roles'} saved
                </p>
              </div>
              <button
                type="button"
                onClick={openNewRoleModal}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-accent text-white text-xs font-semibold hover:bg-accent/90 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus size={14} /> Add Role
              </button>
            </div>

            <div className="relative">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/40" />
              <input
                type="text"
                value={librarySearch}
                onChange={(e) => setLibrarySearch(e.target.value)}
                placeholder="Search title, employer, or skill..."
                className="w-full pl-9 pr-3 py-2.5 bg-paper border border-ink/10 rounded-xl text-xs focus:outline-none focus:border-accent"
              />
            </div>

            {experiences.length === 0 && (
              <div className="p-5 rounded-2xl bg-paper border border-dashed border-ink/15 text-center space-y-3">
                <p className="text-xs text-ink/60">
                  Add work roles once to reuse and tailor across all your CVs.
                </p>
                <button
                  type="button"
                  onClick={handleImportFromPublicCV}
                  disabled={importingPublicCv}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-ink/15 text-xs font-medium text-ink hover:border-accent cursor-pointer disabled:opacity-50"
                >
                  {importingPublicCv ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                  Import from Public CV
                </button>
              </div>
            )}

            <div className="space-y-3 max-h-[68vh] overflow-y-auto pr-1 custom-scrollbar">
              {filteredExperiences.map((role) => (
                <div
                  key={role.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'copy';
                    e.dataTransfer.setData('text/plain', role.id);
                    setDragPayload({ kind: 'library-role', roleId: role.id });
                  }}
                  onDragEnd={() => {
                    setDragPayload(null);
                    setDropSlotIndex(null);
                  }}
                  className="p-3.5 rounded-2xl bg-paper border border-ink/10 hover:border-accent/40 transition-colors cursor-grab active:cursor-grabbing space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <GripVertical size={15} className="text-ink/35 mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <h4 className="font-semibold text-sm text-ink leading-snug">
                          {role.jobTitle}
                        </h4>
                        <p className="text-xs text-ink/70 mt-0.5">{role.employer}</p>
                        <p className="text-[11px] text-ink/50 mt-0.5 tabular-nums">
                          {formatDateRange(role.startDate, role.endDate, role.isCurrent)}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-ink/5">
                    <span className="text-[11px] text-ink/45 tabular-nums">
                      {role.achievements?.length || 0} bullets
                    </span>
                    <div className="flex items-center gap-1.5">
                      {draftCv && (
                        <button
                          type="button"
                          onClick={() => insertLibraryRoleAt(role)}
                          className="px-2.5 py-1.5 rounded-lg bg-accent/10 text-accent text-xs font-semibold hover:bg-accent hover:text-white transition-colors cursor-pointer"
                        >
                          Add
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditRoleModal(role)}
                        aria-label={`Edit ${role.jobTitle}`}
                        className="p-1.5 rounded-lg border border-ink/10 text-ink/60 hover:text-ink cursor-pointer"
                      >
                        <Edit2 size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteLibraryRole(role.id)}
                        aria-label={`Delete ${role.jobTitle} from library`}
                        className="p-1.5 rounded-lg border border-red-500/15 text-red-500 hover:bg-red-500/10 cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </aside>
        )}

        {/* CV Editor & Live Preview Column(s) */}
        <div
          className={`${
            viewMode === 'preview' ? 'lg:col-span-12' : 'lg:col-span-8 xl:col-span-8'
          } space-y-6`}
        >
          {!draftCv ? (
            <div className="bg-surface rounded-3xl border border-ink/10 p-12 text-center space-y-4">
              <FileText size={36} className="mx-auto text-ink/25" />
              <h3 className="text-xl font-serif">Create Your First Tailored CV</h3>
              <p className="text-sm text-ink/60 max-w-md mx-auto">
                Start a CV to drag roles from your Experience Library, customize achievement bullets, switch layouts, and export a clean PDF.
              </p>
              <button
                type="button"
                onClick={handleCreateNewCV}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent text-white text-xs font-semibold hover:bg-accent/90 cursor-pointer"
              >
                <Plus size={15} /> Create CV
              </button>
            </div>
          ) : (
            <div
              className={`grid grid-cols-1 ${
                viewMode === 'split' ? '2xl:grid-cols-2' : ''
              } gap-6 items-start`}
            >
              {/* Editor Pane */}
              {viewMode !== 'preview' && (
                <div className="space-y-5">
                  {/* Personal Header Collapsible */}
                  <div className="bg-surface rounded-2xl border border-ink/10 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setHeaderExpanded((v) => !v)}
                      className="w-full px-5 py-4 flex items-center justify-between text-left cursor-pointer hover:bg-ink/[0.02]"
                    >
                      <div>
                        <h3 className="text-base font-serif font-semibold">CV Header & Contact</h3>
                        <p className="text-xs text-ink/50">
                          {draftCv.header.fullName} · {draftCv.header.headline || 'Set headline'}
                        </p>
                      </div>
                      {headerExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                    </button>
                    {headerExpanded && (
                      <div className="px-5 pb-5 pt-2 border-t border-ink/5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          placeholder="Full Name"
                          value={draftCv.header.fullName}
                          onChange={(e) =>
                            updateDraftCV((prev) => ({
                              ...prev,
                              header: { ...prev.header, fullName: e.target.value },
                            }))
                          }
                          className="px-3.5 py-2 bg-paper border border-ink/10 rounded-xl text-sm focus:outline-none focus:border-accent"
                        />
                        <input
                          type="text"
                          placeholder="Headline / Target Role"
                          value={draftCv.header.headline}
                          onChange={(e) =>
                            updateDraftCV((prev) => ({
                              ...prev,
                              header: { ...prev.header, headline: e.target.value },
                            }))
                          }
                          className="px-3.5 py-2 bg-paper border border-ink/10 rounded-xl text-sm focus:outline-none focus:border-accent"
                        />
                        <input
                          type="email"
                          placeholder="Email"
                          value={draftCv.header.email}
                          onChange={(e) =>
                            updateDraftCV((prev) => ({
                              ...prev,
                              header: { ...prev.header, email: e.target.value },
                            }))
                          }
                          className="px-3.5 py-2 bg-paper border border-ink/10 rounded-xl text-xs focus:outline-none focus:border-accent"
                        />
                        <input
                          type="text"
                          placeholder="Phone"
                          value={draftCv.header.phone}
                          onChange={(e) =>
                            updateDraftCV((prev) => ({
                              ...prev,
                              header: { ...prev.header, phone: e.target.value },
                            }))
                          }
                          className="px-3.5 py-2 bg-paper border border-ink/10 rounded-xl text-xs focus:outline-none focus:border-accent"
                        />
                        <input
                          type="text"
                          placeholder="Location"
                          value={draftCv.header.location}
                          onChange={(e) =>
                            updateDraftCV((prev) => ({
                              ...prev,
                              header: { ...prev.header, location: e.target.value },
                            }))
                          }
                          className="px-3.5 py-2 bg-paper border border-ink/10 rounded-xl text-xs focus:outline-none focus:border-accent"
                        />
                        <input
                          type="text"
                          placeholder="Website"
                          value={draftCv.header.website}
                          onChange={(e) =>
                            updateDraftCV((prev) => ({
                              ...prev,
                              header: { ...prev.header, website: e.target.value },
                            }))
                          }
                          className="px-3.5 py-2 bg-paper border border-ink/10 rounded-xl text-xs focus:outline-none focus:border-accent"
                        />
                        <input
                          type="text"
                          placeholder="LinkedIn URL or handle"
                          value={draftCv.header.linkedin}
                          onChange={(e) =>
                            updateDraftCV((prev) => ({
                              ...prev,
                              header: { ...prev.header, linkedin: e.target.value },
                            }))
                          }
                          className="sm:col-span-2 px-3.5 py-2 bg-paper border border-ink/10 rounded-xl text-xs focus:outline-none focus:border-accent"
                        />
                      </div>
                    )}
                  </div>

                  {/* Section Visibility & Reorder Manager */}
                  <div className="bg-surface rounded-2xl border border-ink/10 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setSectionManagerOpen((v) => !v)}
                      className="w-full px-5 py-3.5 flex items-center justify-between text-left cursor-pointer hover:bg-ink/[0.02]"
                    >
                      <div>
                        <h3 className="text-sm font-semibold">Sections Order & Visibility</h3>
                        <p className="text-[11px] text-ink/50">
                          Reorder, hide, or add custom sections. Empty sections are omitted in PDF export.
                        </p>
                      </div>
                      {sectionManagerOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </button>
                    {sectionManagerOpen && (
                      <div className="px-5 pb-4 pt-2 border-t border-ink/5 space-y-2">
                        {orderedSections.map((sec, idx) => {
                          const hasContent = hasSectionContent(draftCv, sec);
                          return (
                            <div
                              key={sec.id}
                              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-paper border border-ink/10"
                            >
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                <span className="text-xs text-ink/40 tabular-nums">{idx + 1}.</span>
                                <input
                                  type="text"
                                  value={sec.title}
                                  onChange={(e) =>
                                    updateDraftCV((prev) => ({
                                      ...prev,
                                      sections: prev.sections.map((s) =>
                                        s.id === sec.id ? { ...s, title: e.target.value } : s
                                      ),
                                    }))
                                  }
                                  className="flex-1 min-w-[120px] bg-transparent text-xs font-semibold text-ink focus:outline-none focus:border-b focus:border-accent"
                                />
                                {!hasContent && sec.visible && (
                                  <span className="text-[11px] text-ink/40 whitespace-nowrap">
                                    Empty (omitted)
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateDraftCV((prev) => ({
                                      ...prev,
                                      sections: prev.sections.map((s) =>
                                        s.id === sec.id ? { ...s, visible: !s.visible } : s
                                      ),
                                    }))
                                  }
                                  aria-label={sec.visible ? `Hide ${sec.title}` : `Show ${sec.title}`}
                                  className={`px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                                    sec.visible
                                      ? 'border-ink/10 text-ink/75 hover:text-ink'
                                      : 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                                  }`}
                                >
                                  {sec.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                                  {sec.visible ? 'Shown' : 'Hidden'}
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => moveSection(idx, idx - 1)}
                                  aria-label={`Move ${sec.title} up`}
                                  className="p-1.5 rounded-lg border border-ink/10 text-ink/60 disabled:opacity-30 cursor-pointer"
                                >
                                  <ArrowUp size={12} />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === orderedSections.length - 1}
                                  onClick={() => moveSection(idx, idx + 1)}
                                  aria-label={`Move ${sec.title} down`}
                                  className="p-1.5 rounded-lg border border-ink/10 text-ink/60 disabled:opacity-30 cursor-pointer"
                                >
                                  <ArrowDown size={12} />
                                </button>
                                {sec.key === 'custom' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateDraftCV((prev) => {
                                        const nextCustom = { ...(prev.customSections || {}) };
                                        delete nextCustom[sec.id];
                                        return {
                                          ...prev,
                                          sections: prev.sections.filter((s) => s.id !== sec.id),
                                          customSections: nextCustom,
                                        };
                                      })
                                    }
                                    aria-label={`Delete ${sec.title}`}
                                    className="p-1.5 rounded-lg border border-red-500/20 text-red-500 hover:bg-red-500/10 cursor-pointer"
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}

                        <div className="flex gap-2 pt-2">
                          <input
                            type="text"
                            value={customSectionTitle}
                            onChange={(e) => setCustomSectionTitle(e.target.value)}
                            placeholder="Add custom section (e.g. Certifications, Volunteering)..."
                            className="flex-1 px-3 py-2 bg-paper border border-ink/10 rounded-xl text-xs focus:outline-none focus:border-accent"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const title = customSectionTitle.trim() || 'Additional Section';
                              const newSecId = createId('sec_custom');
                              updateDraftCV((prev) => ({
                                ...prev,
                                sections: [
                                  ...prev.sections,
                                  {
                                    id: newSecId,
                                    key: 'custom',
                                    title,
                                    visible: true,
                                    order: prev.sections.length,
                                  },
                                ],
                                customSections: {
                                  ...(prev.customSections || {}),
                                  [newSecId]: [],
                                },
                              }));
                              setCustomSectionTitle('');
                            }}
                            className="px-3.5 py-2 rounded-xl border border-ink/15 bg-paper text-xs font-semibold hover:border-accent cursor-pointer whitespace-nowrap"
                          >
                            + Add Section
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Section Content Editors (Rendered in current section order) */}
                  {orderedSections.map((section) => {
                    const SectionIcon =
                      section.key === 'experience'
                        ? Briefcase
                        : section.key === 'education'
                        ? GraduationCap
                        : section.key === 'skills'
                        ? Wrench
                        : section.key === 'projects'
                        ? FolderGit2
                        : FileText;

                    return (
                      <div
                        key={section.id}
                        className={`bg-surface rounded-2xl border p-5 space-y-4 transition-opacity ${
                          section.visible ? 'border-ink/10' : 'border-ink/5 opacity-55'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <SectionIcon size={16} className="text-accent" />
                            <h3 className="text-lg font-serif font-semibold">{section.title}</h3>
                            {!section.visible && (
                              <span className="text-xs text-ink/50">· Hidden from CV</span>
                            )}
                          </div>
                        </div>
                        {renderSectionEditor(section)}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Live Preview Pane (Rendered in split mode on 2xl or preview mode) */}
              {(viewMode === 'split' || viewMode === 'preview') && (
                <div className={viewMode === 'split' ? '2xl:sticky 2xl:top-24' : ''}>
                  <CVPreviewDocument
                    cv={draftCv}
                    exportFileName={draftCv.privateName || draftCv.header.fullName}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Add/Edit Library Experience Modal */}
      {roleModalOpen && editingRole && (
        <div className="fixed inset-0 z-[160] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-surface border border-ink/15 rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-2xl font-serif">
                  {experiences.some((r) => r.id === editingRole.id)
                    ? 'Edit Library Role'
                    : 'Add Work Experience'}
                </h3>
                <p className="text-xs text-ink/50 mt-0.5">
                  Editing library roles does not alter tailored copies already placed inside CVs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoleModalOpen(false)}
                className="p-2 rounded-xl hover:bg-paper text-ink/60 hover:text-ink cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveRole} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-ink/65 mb-1">
                    Job Title *
                  </label>
                  <input
                    required
                    type="text"
                    placeholder="e.g. Senior Software Engineer"
                    value={editingRole.jobTitle}
                    onChange={(e) =>
                      setEditingRole((prev) => (prev ? { ...prev, jobTitle: e.target.value } : prev))
                    }
                    className="w-full px-3.5 py-2.5 bg-paper border border-ink/10 rounded-xl text-sm focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink/65 mb-1">
                    Employer *
                  </label>
                  <input
                    required
                    type="text"
                    placeholder="e.g. Nordic Systems AS"
                    value={editingRole.employer}
                    onChange={(e) =>
                      setEditingRole((prev) => (prev ? { ...prev, employer: e.target.value } : prev))
                    }
                    className="w-full px-3.5 py-2.5 bg-paper border border-ink/10 rounded-xl text-sm focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink/65 mb-1">
                    Start Date * (YYYY-MM or text)
                  </label>
                  <input
                    required
                    type="text"
                    placeholder="e.g. 2023-01 or Jan 2023"
                    value={editingRole.startDate}
                    onChange={(e) =>
                      setEditingRole((prev) => (prev ? { ...prev, startDate: e.target.value } : prev))
                    }
                    className="w-full px-3.5 py-2.5 bg-paper border border-ink/10 rounded-xl text-sm focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-ink/65">End Date</label>
                    <label className="inline-flex items-center gap-1.5 text-xs text-ink/75 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingRole.isCurrent}
                        onChange={(e) =>
                          setEditingRole((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  isCurrent: e.target.checked,
                                  endDate: e.target.checked ? '' : prev.endDate,
                                }
                              : prev
                          )
                        }
                        className="accent-accent"
                      />
                      Current role (Present)
                    </label>
                  </div>
                  <input
                    type="text"
                    disabled={editingRole.isCurrent}
                    placeholder={editingRole.isCurrent ? 'Present' : 'e.g. 2025-06'}
                    value={editingRole.isCurrent ? 'Present' : editingRole.endDate}
                    onChange={(e) =>
                      setEditingRole((prev) => (prev ? { ...prev, endDate: e.target.value } : prev))
                    }
                    className="w-full px-3.5 py-2.5 bg-paper border border-ink/10 rounded-xl text-sm disabled:opacity-60 focus:outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-ink/65 mb-1">
                  Location (optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Bergen, Norway / Remote"
                  value={editingRole.location}
                  onChange={(e) =>
                    setEditingRole((prev) => (prev ? { ...prev, location: e.target.value } : prev))
                  }
                  className="w-full px-3.5 py-2.5 bg-paper border border-ink/10 rounded-xl text-sm focus:outline-none focus:border-accent"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-ink/65 mb-1">
                  Role Description (optional)
                </label>
                <textarea
                  rows={2}
                  placeholder="Scope, team size, or general responsibilities..."
                  value={editingRole.description}
                  onChange={(e) =>
                    setEditingRole((prev) => (prev ? { ...prev, description: e.target.value } : prev))
                  }
                  className="w-full px-3.5 py-2.5 bg-paper border border-ink/10 rounded-xl text-sm focus:outline-none focus:border-accent"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-ink/75">
                    Achievement Bullets
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingRole((prev) =>
                        prev
                          ? {
                              ...prev,
                              achievements: [
                                ...(prev.achievements || []),
                                { id: createId('ach'), text: '' },
                              ],
                            }
                          : prev
                      )
                    }
                    className="text-xs font-semibold text-accent hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus size={13} /> Add Bullet
                  </button>
                </div>

                <div className="space-y-2">
                  {(editingRole.achievements || []).map((ach, idx) => (
                    <div key={ach.id} className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder={`Achievement #${idx + 1}...`}
                        value={ach.text}
                        onChange={(e) =>
                          setEditingRole((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  achievements: prev.achievements.map((a) =>
                                    a.id === ach.id ? { ...a, text: e.target.value } : a
                                  ),
                                }
                              : prev
                          )
                        }
                        className="flex-1 px-3 py-2 bg-paper border border-ink/10 rounded-xl text-xs focus:outline-none focus:border-accent"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEditingRole((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  achievements: prev.achievements.filter((a) => a.id !== ach.id),
                                }
                              : prev
                          )
                        }
                        className="p-2 rounded-lg border border-red-500/20 text-red-500 hover:bg-red-500/10 cursor-pointer"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {roleSaveState === 'error' && (
                <p className="text-xs text-red-500 flex items-center gap-1.5">
                  <AlertCircle size={14} /> Please provide Job Title, Employer, and Start Date.
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-ink/10">
                <button
                  type="button"
                  onClick={() => setRoleModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-ink/10 text-xs font-semibold text-ink/70 hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={roleSaveState === 'saving'}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent text-white text-xs font-semibold hover:bg-accent/90 disabled:opacity-50 cursor-pointer"
                >
                  {roleSaveState === 'saving' ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  Save to Library
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
