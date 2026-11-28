import React, { useState, useEffect, useMemo, useRef } from 'react';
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
  storage,
  ref,
  uploadBytesResumable,
  getDownloadURL,
  handleFirestoreError,
  OperationType,
} from '../../firebase';
import {
  Plus,
  Search,
  LayoutGrid,
  Table as TableIcon,
  ExternalLink,
  FileText,
  FileCheck2,
  Calendar,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Loader2,
  Upload,
  Trash2,
  Edit2,
  X,
  PhoneCall,
  Award,
  ArrowUpDown,
  ChevronRight,
  Lock,
  Save,
} from 'lucide-react';
import {
  JobApplication,
  CVDocument,
  CVSnapshot,
  CallbackStatus,
  InterviewRound,
  InterviewOutcome,
  OfferOutcome,
  SaveState,
  ApplicationStageKey,
  createId,
  formatCVDate,
  createSnapshotFromCV,
  getCompanyInitials,
  getApplicationStage,
  getCallbackLabel,
  getInterviewOutcomeLabel,
  getOfferOutcomeLabel,
  buildApplicationTimeline,
} from '../../types/career';
import { CVPreviewDocument } from './CVPreviewDocument';

function isFirestoreTimestamp(val: any): boolean {
  return Boolean(val && typeof val === 'object' && typeof val.toMillis === 'function');
}

function normalizeUrlInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^(https?:\/\/|data:image\/|\/)/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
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

const CompanyBadge: React.FC<{
  company: string;
  logoUrl?: string;
  size?: 'sm' | 'md' | 'lg';
}> = ({ company, logoUrl, size = 'md' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [logoUrl]);

  const dims =
    size === 'lg'
      ? 'w-14 h-14 text-lg rounded-2xl'
      : size === 'sm'
      ? 'w-8 h-8 text-xs rounded-lg'
      : 'w-11 h-11 text-sm rounded-xl';

  if (logoUrl && !imgFailed) {
    return (
      <div
        className={`${dims} bg-white border border-ink/10 flex items-center justify-center overflow-hidden shrink-0 p-1.5`}
      >
        <img
          src={logoUrl}
          alt={`${company} logo`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      aria-label={`${company} initials`}
      className={`${dims} bg-paper border border-ink/15 flex items-center justify-center font-serif font-bold text-ink/75 shrink-0`}
    >
      {getCompanyInitials(company)}
    </div>
  );
};

export const JobTrackerTab: React.FC = () => {
  const [applications, setApplications] = useState<JobApplication[]>([]);
  const [cvs, setCvs] = useState<CVDocument[]>([]);
  const [loading, setLoading] = useState(true);

  // Shared View, Search, Filter & Sort State (preserved across Table <-> Grid toggle)
  const [viewType, setViewType] = useState<'table' | 'grid'>('table');
  const [searchQuery, setSearchQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<'all' | ApplicationStageKey>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

  // Selected Detail / Modals
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [detailDraft, setDetailDraft] = useState<JobApplication | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveError, setSaveError] = useState('');
  const saveTimeoutRef = useRef<number | null>(null);
  const pendingDetailRef = useRef<JobApplication | null>(null);

  // Quick-view sub-modals for Submitted Application & Submitted CV Snapshot
  const [viewingSubmittedApp, setViewingSubmittedApp] = useState<JobApplication | null>(null);
  const [viewingSubmittedCv, setViewingSubmittedCv] = useState<{
    title: string;
    company: string;
    snapshot: CVSnapshot;
  } | null>(null);

  // Create / Edit Metadata Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingFormAppId, setEditingFormAppId] = useState<string | null>(null);
  const [formState, setFormState] = useState<{
    company: string;
    companyLogoUrl: string;
    jobTitle: string;
    jobPostingUrl: string;
    dateApplied: string;
    isApplied: boolean;
    applicationText: string;
    fileName: string;
    fileUrl: string;
    fileType: string;
    linkedCvId: string;
  }>({
    company: '',
    companyLogoUrl: '',
    jobTitle: '',
    jobPostingUrl: '',
    dateApplied: new Date().toISOString().slice(0, 10),
    isApplied: true,
    applicationText: '',
    fileName: '',
    fileUrl: '',
    fileType: '',
    linkedCvId: '',
  });
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [formSaveState, setFormSaveState] = useState<SaveState>('idle');
  const [formError, setFormError] = useState('');

  // Add Interview Round state inside Detail view
  const [newRoundName, setNewRoundName] = useState('');
  const [newRoundInvited, setNewRoundInvited] = useState(new Date().toISOString().slice(0, 10));
  const [newRoundScheduled, setNewRoundScheduled] = useState('');
  const [newRoundOutcome, setNewRoundOutcome] = useState<InterviewOutcome>('pending');
  const [newRoundNotes, setNewRoundNotes] = useState('');

  useEffect(() => {
    const qApps = query(collection(db, 'job_applications'), orderBy('dateApplied', 'desc'));
    const unsubApps = onSnapshot(
      qApps,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as JobApplication[];
        setApplications(list);
        setLoading(false);
      },
      (err) => {
        console.error('job_applications listener error:', err);
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'job_applications', true);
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
      },
      (err) => {
        console.error('cv_documents listener error in tracker:', err);
        handleFirestoreError(err, OperationType.LIST, 'cv_documents', true);
      }
    );

    return () => {
      unsubApps();
      unsubCvs();
    };
  }, []);

  useEffect(() => {
    if (!selectedAppId) {
      setDetailDraft(null);
      return;
    }
    const found = applications.find((a) => a.id === selectedAppId);
    if (found) {
      if (!pendingDetailRef.current || pendingDetailRef.current.id !== found.id) {
        const cloned = JSON.parse(JSON.stringify(found)) as JobApplication;
        cloned.createdAt = found.createdAt;
        cloned.updatedAt = found.updatedAt;
        setDetailDraft(cloned);
        setSaveState('saved');
      }
    } else {
      setSelectedAppId(null);
      setDetailDraft(null);
    }
  }, [selectedAppId, applications]);

  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) window.clearTimeout(saveTimeoutRef.current);
    };
  }, []);

  const persistApplication = async (appToSave: JobApplication) => {
    setSaveState('saving');
    setSaveError('');
    pendingDetailRef.current = appToSave;
    try {
      const { id, createdAt, updatedAt, ...rest } = appToSave;
      await setDoc(
        doc(db, 'job_applications', id),
        stripUndefined({
          ...rest,
          companyLogoUrl: normalizeUrlInput(rest.companyLogoUrl || ''),
          jobPostingUrl: normalizeUrlInput(rest.jobPostingUrl || ''),
          updatedAt: serverTimestamp(),
          createdAt: isFirestoreTimestamp(createdAt) ? createdAt : serverTimestamp(),
        })
      );
      if (pendingDetailRef.current?.id === id) {
        pendingDetailRef.current = null;
      }
      setSaveState('saved');
    } catch (err: any) {
      console.error('Failed to save application:', err);
      setSaveState('error');
      setSaveError(err?.message || 'Save failed');
    }
  };

  const updateDetailDraft = (updater: (prev: JobApplication) => JobApplication, immediate = false) => {
    setDetailDraft((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      pendingDetailRef.current = next;
      setSaveState('saving');
      if (saveTimeoutRef.current) window.clearTimeout(saveTimeoutRef.current);
      if (immediate) {
        void persistApplication(next);
      } else {
        saveTimeoutRef.current = window.setTimeout(() => {
          void persistApplication(next);
        }, 500);
      }
      return next;
    });
  };

  const openCreateModal = () => {
    setEditingFormAppId(null);
    setFormState({
      company: '',
      companyLogoUrl: '',
      jobTitle: '',
      jobPostingUrl: '',
      dateApplied: new Date().toISOString().slice(0, 10),
      isApplied: true,
      applicationText: '',
      fileName: '',
      fileUrl: '',
      fileType: '',
      linkedCvId: cvs[0]?.id || '',
    });
    setUploadProgress(null);
    setFormSaveState('idle');
    setFormError('');
    setFormOpen(true);
  };

  const openEditMetadataModal = (app: JobApplication) => {
    setEditingFormAppId(app.id);
    setFormState({
      company: app.company,
      companyLogoUrl: app.companyLogoUrl || '',
      jobTitle: app.jobTitle,
      jobPostingUrl: app.jobPostingUrl || '',
      dateApplied: app.dateApplied,
      isApplied: app.isApplied,
      applicationText: app.submittedApplication?.text || '',
      fileName: app.submittedApplication?.fileName || '',
      fileUrl: app.submittedApplication?.fileUrl || '',
      fileType: app.submittedApplication?.fileType || '',
      linkedCvId: app.linkedCvId || '',
    });
    setUploadProgress(null);
    setFormSaveState('idle');
    setFormError('');
    setFormOpen(true);
  };

  const handleUploadApplicationDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadProgress(0);
    setFormError('');
    try {
      const storageRef = ref(storage, `uploads/job_applications/${Date.now()}_${file.name}`);
      const uploadTask = uploadBytesResumable(storageRef, file);
      uploadTask.on(
        'state_changed',
        (snap) => {
          setUploadProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
        },
        (err) => {
          console.error('Upload error:', err);
          setFormError(`Upload failed: ${err.message}`);
          setUploadProgress(null);
        },
        async () => {
          const url = await getDownloadURL(uploadTask.snapshot.ref);
          setFormState((prev) => ({
            ...prev,
            fileName: file.name,
            fileUrl: url,
            fileType: file.type || 'application/octet-stream',
          }));
          setUploadProgress(null);
        }
      );
    } catch (err: any) {
      setFormError(err?.message || 'Upload failed');
      setUploadProgress(null);
    }
  };

  const handleSaveApplicationForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.company.trim() || !formState.jobTitle.trim() || !formState.dateApplied.trim()) {
      setFormError('Company, Job Title, and Date Applied are required.');
      return;
    }

    setFormSaveState('saving');
    setFormError('');

    try {
      const existing = editingFormAppId
        ? applications.find((a) => a.id === editingFormAppId)
        : undefined;

      const selectedCv = cvs.find((c) => c.id === formState.linkedCvId);
      const hasText = formState.applicationText.trim().length > 0;
      const hasFile = formState.fileUrl.trim().length > 0;
      const mode: 'both' | 'text' | 'file' | 'none' =
        hasText && hasFile ? 'both' : hasText ? 'text' : hasFile ? 'file' : 'none';

      // Preserve existing snapshot if already applied & same CV unless newly marking applied or explicitly linking first snapshot
      let cvSnapshot: CVSnapshot | null = existing?.cvSnapshot || null;
      const transitioningToApplied = formState.isApplied && (!existing || !existing.isApplied);

      if (formState.isApplied && selectedCv) {
        if (!cvSnapshot || transitioningToApplied || existing?.linkedCvId !== selectedCv.id) {
          const snapDate = formState.dateApplied
            ? new Date(`${formState.dateApplied}T12:00:00`).toISOString()
            : new Date().toISOString();
          cvSnapshot = createSnapshotFromCV(selectedCv, snapDate);
        }
      }

      const appId = existing?.id || createId('app');
      const payload: Omit<JobApplication, 'id'> = {
        company: formState.company.trim(),
        companyLogoUrl: normalizeUrlInput(formState.companyLogoUrl),
        jobTitle: formState.jobTitle.trim(),
        jobPostingUrl: normalizeUrlInput(formState.jobPostingUrl),
        dateApplied: formState.dateApplied.trim(),
        isApplied: formState.isApplied,
        appliedAt: formState.isApplied
          ? existing?.appliedAt || new Date().toISOString()
          : '',
        submittedApplication: {
          mode,
          text: formState.applicationText,
          fileName: formState.fileName,
          fileUrl: formState.fileUrl,
          fileType: formState.fileType,
        },
        linkedCvId: selectedCv?.id || formState.linkedCvId || '',
        linkedCvPrivateName:
          selectedCv?.privateName || existing?.linkedCvPrivateName || '',
        cvSnapshot,
        callbackStatus: existing?.callbackStatus || 'awaiting',
        callbackDate: existing?.callbackDate || '',
        callbackNotes: existing?.callbackNotes || '',
        interviews: existing?.interviews || [],
        offerOutcome: existing?.offerOutcome || 'none',
        offerDate: existing?.offerDate || '',
        offerDecisionDate: existing?.offerDecisionDate || '',
        offerNotes: existing?.offerNotes || '',
      };

      await setDoc(
        doc(db, 'job_applications', appId),
        stripUndefined({
          ...payload,
          createdAt: isFirestoreTimestamp(existing?.createdAt) ? existing.createdAt : serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      setFormSaveState('saved');
      setFormOpen(false);
      setSelectedAppId(appId);
    } catch (err: any) {
      console.error('Failed to save application:', err);
      setFormSaveState('error');
      setFormError(err?.message || 'Failed to save application');
    }
  };

  const handleMarkAsAppliedNow = (app: JobApplication) => {
    const workingCv = cvs.find((c) => c.id === app.linkedCvId);
    const snapshot = workingCv
      ? createSnapshotFromCV(workingCv, new Date().toISOString())
      : app.cvSnapshot;
    const today = app.dateApplied || new Date().toISOString().slice(0, 10);

    updateDetailDraft(
      (prev) => ({
        ...prev,
        isApplied: true,
        dateApplied: today,
        appliedAt: new Date().toISOString(),
        cvSnapshot: snapshot || prev.cvSnapshot,
        linkedCvPrivateName: workingCv?.privateName || prev.linkedCvPrivateName,
      }),
      true
    );
  };

  const handleDeleteApplication = async (appId: string) => {
    try {
      await deleteDoc(doc(db, 'job_applications', appId));
      if (selectedAppId === appId) {
        pendingDetailRef.current = null;
        setSelectedAppId(null);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `job_applications/${appId}`, true);
    }
  };

  const handleOpenCvForApp = (app: JobApplication) => {
    if (app.cvSnapshot) {
      setViewingSubmittedCv({
        title: app.jobTitle,
        company: app.company,
        snapshot: app.cvSnapshot,
      });
      return;
    }
    const workingCv = cvs.find((c) => c.id === app.linkedCvId);
    if (workingCv) {
      setViewingSubmittedCv({
        title: app.jobTitle,
        company: app.company,
        snapshot: createSnapshotFromCV(workingCv),
      });
    }
  };

  // Filtered & Sorted Applications (shared across Table and Grid views!)
  const filteredApplications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return applications
      .filter((app) => {
        if (q) {
          const matchesText =
            app.company.toLowerCase().includes(q) ||
            app.jobTitle.toLowerCase().includes(q);
          if (!matchesText) return false;
        }
        if (stageFilter !== 'all') {
          const st = getApplicationStage(app);
          if (st.key !== stageFilter) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const da = Date.parse(a.dateApplied || '') || 0;
        const dbDate = Date.parse(b.dateApplied || '') || 0;
        return sortOrder === 'newest' ? dbDate - da : da - dbDate;
      });
  }, [applications, searchQuery, stageFilter, sortOrder]);

  const stageToneStyle = (tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger') => {
    switch (tone) {
      case 'success':
        return 'text-emerald-600 dark:text-emerald-400';
      case 'info':
        return 'text-sky-600 dark:text-sky-400';
      case 'warning':
        return 'text-amber-600 dark:text-amber-400';
      case 'danger':
        return 'text-red-600 dark:text-red-400';
      default:
        return 'text-ink/60';
    }
  };

  const renderStageIcon = (tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger') => {
    switch (tone) {
      case 'success':
        return <CheckCircle2 size={14} className="text-emerald-500 shrink-0" />;
      case 'info':
        return <PhoneCall size={14} className="text-sky-500 shrink-0" />;
      case 'warning':
        return <Clock size={14} className="text-amber-500 shrink-0" />;
      case 'danger':
        return <XCircle size={14} className="text-red-500 shrink-0" />;
      default:
        return <FileText size={14} className="text-ink/45 shrink-0" />;
    }
  };

  if (loading) {
    return (
      <div className="py-24 flex items-center justify-center">
        <Loader2 className="animate-spin text-accent" size={28} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Shared Controls */}
      <div className="bg-surface rounded-3xl border border-ink/10 p-5 md:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl sm:text-3xl font-serif">Job Application Tracker</h2>
            <p className="text-xs text-ink/55 mt-1">
              Track applications per role, archive exact CV snapshots sent, and log callbacks, interviews, and offers.
            </p>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-accent text-white text-xs font-semibold hover:bg-accent/90 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus size={15} />
            Log Application
          </button>
        </div>

        {/* Filter, Search, Sort & View Switcher Toolbar */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-4 border-t border-ink/10">
          <div className="md:col-span-5 relative">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/40" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by company or job title..."
              className="w-full pl-9 pr-3 py-2.5 bg-paper border border-ink/10 rounded-xl text-xs focus:outline-none focus:border-accent"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value as any)}
              aria-label="Filter by stage or outcome"
              className="w-full px-3.5 py-2.5 bg-paper border border-ink/10 rounded-xl text-xs text-ink focus:outline-none focus:border-accent"
            >
              <option value="all">All Stages ({applications.length})</option>
              <option value="awaiting">Awaiting response</option>
              <option value="callback_received">Callback received</option>
              <option value="interviewing">Interviewing</option>
              <option value="offer_received">Offer received</option>
              <option value="accepted">Offer accepted</option>
              <option value="declined">Offer declined</option>
              <option value="closed_no_callback">Closed without a callback</option>
              <option value="closed_no_offer">Closed without an offer</option>
              <option value="draft">Draft (Not sent)</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="button"
              onClick={() => setSortOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'))}
              className="w-full px-3 py-2.5 bg-paper border border-ink/10 rounded-xl text-xs font-medium text-ink/80 hover:border-accent inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <ArrowUpDown size={13} />
              {sortOrder === 'newest' ? 'Newest First' : 'Oldest First'}
            </button>
          </div>

          <div className="md:col-span-2 flex justify-end">
            <div className="inline-flex w-full md:w-auto p-1 rounded-xl bg-paper border border-ink/10">
              <button
                type="button"
                onClick={() => setViewType('table')}
                className={`flex-1 md:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  viewType === 'table' ? 'bg-ink text-paper' : 'text-ink/60 hover:text-ink'
                }`}
              >
                <TableIcon size={13} />
                Table
              </button>
              <button
                type="button"
                onClick={() => setViewType('grid')}
                className={`flex-1 md:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  viewType === 'grid' ? 'bg-ink text-paper' : 'text-ink/60 hover:text-ink'
                }`}
              >
                <LayoutGrid size={13} />
                Grid
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Empty State */}
      {applications.length === 0 ? (
        <div className="bg-surface rounded-3xl border border-ink/10 p-12 text-center space-y-4">
          <FileCheck2 size={36} className="mx-auto text-ink/25" />
          <h3 className="text-xl font-serif">No Job Applications Logged Yet</h3>
          <p className="text-sm text-ink/60 max-w-md mx-auto">
            Create an application record to save the exact CV snapshot you sent, attach your cover letter, and track callbacks, interview rounds, and offers.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent text-white text-xs font-semibold hover:bg-accent/90 cursor-pointer"
          >
            <Plus size={15} /> Log First Application
          </button>
        </div>
      ) : filteredApplications.length === 0 ? (
        <div className="bg-surface rounded-3xl border border-ink/10 p-10 text-center space-y-2">
          <p className="text-sm font-medium text-ink/70">No applications match your current search or filter.</p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setStageFilter('all');
            }}
            className="text-xs font-semibold text-accent hover:underline cursor-pointer"
          >
            Reset search & filters
          </button>
        </div>
      ) : viewType === 'table' ? (
        /* TABLE VIEW */
        <div className="bg-surface rounded-3xl border border-ink/10 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead>
                <tr className="border-b border-ink/10 text-[11px] uppercase tracking-wider font-semibold text-ink/50 bg-paper/40">
                  <th className="py-3.5 px-4">Company</th>
                  <th className="py-3.5 px-4">Job Title</th>
                  <th className="py-3.5 px-4">Date Applied</th>
                  <th className="py-3.5 px-4">Callback Status</th>
                  <th className="py-3.5 px-4">Latest Interview Round</th>
                  <th className="py-3.5 px-4">Offer Outcome</th>
                  <th className="py-3.5 px-4 text-right">Submitted Docs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/5 text-sm">
                {filteredApplications.map((app) => {
                  const latestRound =
                    app.interviews && app.interviews.length > 0
                      ? app.interviews[app.interviews.length - 1]
                      : null;

                  const hasAppDoc =
                    app.submittedApplication?.mode && app.submittedApplication.mode !== 'none';
                  const hasCvDoc = Boolean(app.cvSnapshot || app.linkedCvId);

                  return (
                    <tr
                      key={app.id}
                      onClick={() => setSelectedAppId(app.id)}
                      className="hover:bg-paper/60 transition-colors cursor-pointer group"
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <CompanyBadge company={app.company} logoUrl={app.companyLogoUrl} size="sm" />
                          <span className="font-medium text-ink whitespace-nowrap">
                            {app.company}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-ink group-hover:text-accent transition-colors">
                          {app.jobTitle}
                        </div>
                        {!app.isApplied && (
                          <span className="text-[11px] text-ink/45">Draft</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-ink/75 tabular-nums whitespace-nowrap">
                        {formatCVDate(app.dateApplied)}
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        <span
                          className={`font-medium ${
                            app.callbackStatus === 'received'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : app.callbackStatus === 'closed_no_callback'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {getCallbackLabel(app.callbackStatus)}
                        </span>
                        {app.callbackStatus === 'received' && app.callbackDate && (
                          <span className="block text-[11px] text-ink/50 tabular-nums">
                            {formatCVDate(app.callbackDate)}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        {latestRound ? (
                          <div>
                            <span className="font-medium text-ink">
                              {latestRound.name || `Round ${app.interviews.length}`}
                            </span>
                            <span className="block text-[11px] text-ink/55">
                              {getInterviewOutcomeLabel(latestRound.outcome)} ({app.interviews.length})
                            </span>
                          </div>
                        ) : (
                          <span className="text-ink/35">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        {app.offerOutcome !== 'none' ? (
                          <div>
                            <span
                              className={`font-medium ${
                                app.offerOutcome === 'accepted' || app.offerOutcome === 'offer_received'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : app.offerOutcome === 'declined'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-red-600 dark:text-red-400'
                              }`}
                            >
                              {getOfferOutcomeLabel(app.offerOutcome)}
                            </span>
                            {app.offerDate && (
                              <span className="block text-[11px] text-ink/50 tabular-nums">
                                {formatCVDate(app.offerDate)}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-ink/35">—</span>
                        )}
                      </td>
                      <td
                        className="py-3.5 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={!hasAppDoc}
                            onClick={() => setViewingSubmittedApp(app)}
                            className="px-2.5 py-1.5 rounded-lg border border-ink/10 bg-paper text-xs font-medium text-ink/80 hover:border-accent hover:text-accent disabled:opacity-35 cursor-pointer"
                          >
                            Open Application
                          </button>
                          <button
                            type="button"
                            disabled={!hasCvDoc}
                            onClick={() => handleOpenCvForApp(app)}
                            className="px-2.5 py-1.5 rounded-lg border border-ink/10 bg-paper text-xs font-medium text-ink/80 hover:border-accent hover:text-accent disabled:opacity-35 cursor-pointer"
                          >
                            Open CV
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* GRID VIEW */
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredApplications.map((app) => {
            const stage = getApplicationStage(app);
            return (
              <div
                key={app.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedAppId(app.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedAppId(app.id);
                  }
                }}
                className="bg-surface rounded-3xl border border-ink/10 hover:border-accent/40 p-5 flex flex-col justify-between gap-4 transition-colors cursor-pointer text-left"
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <CompanyBadge company={app.company} logoUrl={app.companyLogoUrl} size="lg" />
                    <span className="text-xs text-ink/50 tabular-nums whitespace-nowrap">
                      {formatCVDate(app.dateApplied)}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-lg font-serif font-bold text-ink leading-snug">
                      {app.jobTitle}
                    </h3>
                    <p className="text-sm text-ink/70 mt-0.5">{app.company}</p>
                  </div>
                </div>

                <div className="pt-3 border-t border-ink/5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {renderStageIcon(stage.tone)}
                    <span className={`text-xs font-semibold truncate ${stageToneStyle(stage.tone)}`}>
                      {stage.label}
                    </span>
                  </div>

                  <span className="text-xs text-ink/45 inline-flex items-center gap-0.5 shrink-0">
                    Details <ChevronRight size={14} />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* UNIFIED APPLICATION DETAIL MODAL */}
      {detailDraft && (
        <div className="fixed inset-0 z-[155] flex items-center justify-center p-3 sm:p-6 bg-black/65 backdrop-blur-sm">
          <div className="bg-surface border border-ink/15 rounded-3xl max-w-4xl w-full max-h-[92vh] overflow-y-auto p-5 sm:p-8 shadow-2xl space-y-6 custom-scrollbar">
            {/* Top Bar: Identity, Save State & Actions */}
            <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-ink/10">
              <div className="flex items-start gap-4 min-w-0">
                <CompanyBadge
                  company={detailDraft.company}
                  logoUrl={detailDraft.companyLogoUrl}
                  size="lg"
                />
                <div className="min-w-0">
                  <h3 className="text-2xl sm:text-3xl font-serif font-bold text-ink leading-tight">
                    {detailDraft.jobTitle}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink/70 mt-1">
                    <span className="font-semibold text-ink">{detailDraft.company}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      Applied {formatCVDate(detailDraft.dateApplied)}
                    </span>
                    {detailDraft.jobPostingUrl && (
                      <>
                        <span aria-hidden="true">·</span>
                        <a
                          href={detailDraft.jobPostingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-accent hover:underline"
                        >
                          Job Posting <ExternalLink size={11} />
                        </a>
                      </>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-2">
                    {renderStageIcon(getApplicationStage(detailDraft).tone)}
                    <span
                      className={`text-xs font-semibold ${stageToneStyle(
                        getApplicationStage(detailDraft).tone
                      )}`}
                    >
                      {getApplicationStage(detailDraft).label}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-xl bg-paper border border-ink/10">
                  {saveState === 'saving' && (
                    <>
                      <Loader2 size={13} className="animate-spin text-amber-500" />
                      <span>Saving...</span>
                    </>
                  )}
                  {saveState === 'saved' && (
                    <>
                      <CheckCircle2 size={13} className="text-emerald-500" />
                      <span>Saved</span>
                    </>
                  )}
                  {saveState === 'error' && (
                    <>
                      <AlertCircle size={13} className="text-red-500" />
                      <span className="text-red-500" title={saveError}>
                        Needs retry
                      </span>
                      <button
                        type="button"
                        onClick={() => persistApplication(detailDraft)}
                        className="underline font-semibold text-red-500 ml-1 cursor-pointer"
                      >
                        Retry
                      </button>
                    </>
                  )}
                </div>

                {!detailDraft.isApplied && (
                  <button
                    type="button"
                    onClick={() => handleMarkAsAppliedNow(detailDraft)}
                    className="px-3.5 py-2 rounded-xl bg-accent text-white text-xs font-semibold hover:bg-accent/90 cursor-pointer"
                  >
                    Mark as Applied & Snapshot CV
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => openEditMetadataModal(detailDraft)}
                  className="p-2 rounded-xl border border-ink/10 bg-paper text-ink/70 hover:text-ink cursor-pointer"
                  title="Edit role info or attached documents"
                >
                  <Edit2 size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteApplication(detailDraft.id)}
                  className="p-2 rounded-xl border border-red-500/20 text-red-500 hover:bg-red-500/10 cursor-pointer"
                  title="Delete application"
                >
                  <Trash2 size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (pendingDetailRef.current) {
                      void persistApplication(pendingDetailRef.current);
                    }
                    setSelectedAppId(null);
                  }}
                  className="p-2 rounded-xl border border-ink/10 bg-paper text-ink/70 hover:text-ink cursor-pointer"
                  aria-label="Close application detail"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Submitted Application & Submitted CV Near the Top */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl bg-paper border border-ink/10 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink/75 uppercase tracking-wider">
                    Submitted Application
                  </span>
                  {detailDraft.submittedApplication?.mode &&
                  detailDraft.submittedApplication.mode !== 'none' ? (
                    <button
                      type="button"
                      onClick={() => setViewingSubmittedApp(detailDraft)}
                      className="text-xs font-semibold text-accent hover:underline cursor-pointer"
                    >
                      Open Full Application
                    </button>
                  ) : null}
                </div>

                {detailDraft.submittedApplication?.text ? (
                  <p className="text-xs text-ink/75 line-clamp-3 whitespace-pre-wrap">
                    {detailDraft.submittedApplication.text}
                  </p>
                ) : (
                  <p className="text-xs text-ink/45">
                    {detailDraft.submittedApplication?.fileUrl
                      ? 'Uploaded document attached below.'
                      : 'No application text or file attached yet.'}
                  </p>
                )}

                {detailDraft.submittedApplication?.fileUrl && (
                  <a
                    href={detailDraft.submittedApplication.fileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline"
                  >
                    <FileText size={13} />
                    {detailDraft.submittedApplication.fileName || 'Open Uploaded Document'}
                    <ExternalLink size={11} />
                  </a>
                )}
              </div>

              <div className="p-4 rounded-2xl bg-paper border border-ink/10 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink/75 uppercase tracking-wider">
                    Submitted CV Version
                  </span>
                  {detailDraft.cvSnapshot && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium tabular-nums">
                      <Lock size={11} />
                      Snapshot {formatCVDate(detailDraft.cvSnapshot.snapshotDate.slice(0, 10))}
                    </span>
                  )}
                </div>

                {detailDraft.cvSnapshot ? (
                  <div className="space-y-2">
                    <p className="text-xs text-ink/75">
                      Frozen copy of{' '}
                      <span className="font-semibold">
                        {detailDraft.cvSnapshot.sourcePrivateName || detailDraft.linkedCvPrivateName || 'CV'}
                      </span>{' '}
                      ({detailDraft.cvSnapshot.layout}, {detailDraft.cvSnapshot.experiences.length} roles).
                      Safe from future edits to your working CV.
                    </p>
                    <button
                      type="button"
                      onClick={() => handleOpenCvForApp(detailDraft)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-accent text-white text-xs font-semibold hover:bg-accent/90 cursor-pointer"
                    >
                      <FileCheck2 size={14} />
                      Open Submitted CV Snapshot
                    </button>
                  </div>
                ) : detailDraft.linkedCvId ? (
                  <div className="space-y-2">
                    <p className="text-xs text-ink/60">
                      Linked working CV: {detailDraft.linkedCvPrivateName || 'Selected CV'}. Mark as
                      applied to freeze a dated snapshot.
                    </p>
                    <button
                      type="button"
                      onClick={() => handleOpenCvForApp(detailDraft)}
                      className="text-xs font-semibold text-accent hover:underline cursor-pointer"
                    >
                      Preview Linked Working CV
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-ink/45">
                    No CV linked to this application yet. Click Edit to attach one.
                  </p>
                )}
              </div>
            </div>

            {/* Callback Status */}
            <div className="p-5 rounded-2xl bg-paper border border-ink/10 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-base font-serif font-semibold">Callback Tracking</h4>
                <span className="text-xs text-ink/55">
                  Distinguish awaiting response from closed without a callback
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(
                  [
                    { value: 'awaiting', label: 'Awaiting response' },
                    { value: 'received', label: 'Callback received' },
                    { value: 'closed_no_callback', label: 'Closed without a callback' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() =>
                      updateDetailDraft((prev) => ({
                        ...prev,
                        callbackStatus: opt.value,
                        callbackDate:
                          opt.value === 'received' && !prev.callbackDate
                            ? new Date().toISOString().slice(0, 10)
                            : prev.callbackDate,
                      }))
                    }
                    className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                      detailDraft.callbackStatus === opt.value
                        ? 'border-accent bg-accent text-white'
                        : 'border-ink/10 bg-surface text-ink/75 hover:border-ink/30'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-ink/55 mb-1">
                    Callback / Closure Date
                  </label>
                  <input
                    type="date"
                    value={detailDraft.callbackDate || ''}
                    onChange={(e) =>
                      updateDetailDraft((prev) => ({ ...prev, callbackDate: e.target.value }))
                    }
                    className="w-full px-3 py-2 bg-surface border border-ink/10 rounded-xl text-xs focus:outline-none focus:border-accent"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-ink/55 mb-1">
                    Callback Notes
                  </label>
                  <input
                    type="text"
                    placeholder="Recruiter name, initial call details, or closure note..."
                    value={detailDraft.callbackNotes || ''}
                    onChange={(e) =>
                      updateDetailDraft((prev) => ({ ...prev, callbackNotes: e.target.value }))
                    }
                    className="w-full px-3 py-2 bg-surface border border-ink/10 rounded-xl text-xs focus:outline-none focus:border-accent"
                  />
                </div>
              </div>
            </div>

            {/* Interview Rounds */}
            <div className="p-5 rounded-2xl bg-paper border border-ink/10 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-base font-serif font-semibold">
                    Interview Rounds ({detailDraft.interviews?.length || 0})
                  </h4>
                  <p className="text-xs text-ink/55">
                    Add as many rounds as needed to record exactly how far you got.
                  </p>
                </div>
              </div>

              {(detailDraft.interviews || []).length > 0 && (
                <div className="space-y-3">
                  {detailDraft.interviews.map((round, idx) => (
                    <div
                      key={round.id}
                      className="p-4 rounded-xl bg-surface border border-ink/10 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                          <span className="text-xs text-ink/45 tabular-nums font-semibold">
                            Round {idx + 1}
                          </span>
                          <input
                            type="text"
                            value={round.name}
                            onChange={(e) =>
                              updateDetailDraft((prev) => ({
                                ...prev,
                                interviews: prev.interviews.map((r) =>
                                  r.id === round.id ? { ...r, name: e.target.value } : r
                                ),
                              }))
                            }
                            placeholder="e.g. Recruiter call, Technical interview..."
                            className="flex-1 px-3 py-1.5 bg-paper border border-ink/10 rounded-lg text-sm font-semibold focus:outline-none focus:border-accent"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateDetailDraft((prev) => ({
                              ...prev,
                              interviews: prev.interviews.filter((r) => r.id !== round.id),
                            }))
                          }
                          aria-label={`Delete ${round.name}`}
                          className="p-1.5 rounded-lg border border-red-500/20 text-red-500 hover:bg-red-500/10 cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium text-ink/55 mb-1">
                            Invited Date
                          </label>
                          <input
                            type="date"
                            value={round.invitedDate || ''}
                            onChange={(e) =>
                              updateDetailDraft((prev) => ({
                                ...prev,
                                interviews: prev.interviews.map((r) =>
                                  r.id === round.id ? { ...r, invitedDate: e.target.value } : r
                                ),
                              }))
                            }
                            className="w-full px-3 py-2 bg-paper border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-ink/55 mb-1">
                            Scheduled Interview Date
                          </label>
                          <input
                            type="date"
                            value={round.scheduledDate || ''}
                            onChange={(e) =>
                              updateDetailDraft((prev) => ({
                                ...prev,
                                interviews: prev.interviews.map((r) =>
                                  r.id === round.id ? { ...r, scheduledDate: e.target.value } : r
                                ),
                              }))
                            }
                            className="w-full px-3 py-2 bg-paper border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-ink/55 mb-1">
                            Outcome
                          </label>
                          <select
                            value={round.outcome}
                            onChange={(e) =>
                              updateDetailDraft((prev) => ({
                                ...prev,
                                interviews: prev.interviews.map((r) =>
                                  r.id === round.id
                                    ? { ...r, outcome: e.target.value as InterviewOutcome }
                                    : r
                                ),
                              }))
                            }
                            className="w-full px-3 py-2 bg-paper border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
                          >
                            <option value="pending">Scheduled / Pending</option>
                            <option value="passed">Advanced / Passed</option>
                            <option value="rejected">Did not advance</option>
                            <option value="completed">Completed</option>
                            <option value="cancelled">Cancelled</option>
                          </select>
                        </div>
                      </div>

                      <input
                        type="text"
                        placeholder="Interviewers, topics, feedback notes..."
                        value={round.notes || ''}
                        onChange={(e) =>
                          updateDetailDraft((prev) => ({
                            ...prev,
                            interviews: prev.interviews.map((r) =>
                              r.id === round.id ? { ...r, notes: e.target.value } : r
                            ),
                          }))
                        }
                        className="w-full px-3 py-2 bg-paper border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Add New Interview Round Form */}
              <div className="p-4 rounded-xl border border-dashed border-ink/20 bg-surface/50 space-y-3">
                <p className="text-xs font-semibold text-ink/75">Add Interview Round</p>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <input
                    type="text"
                    placeholder="Round name (e.g. Recruiter call)"
                    value={newRoundName}
                    onChange={(e) => setNewRoundName(e.target.value)}
                    className="sm:col-span-2 px-3 py-2 bg-paper border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
                  />
                  <input
                    type="date"
                    title="Invited date"
                    value={newRoundInvited}
                    onChange={(e) => setNewRoundInvited(e.target.value)}
                    className="px-3 py-2 bg-paper border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
                  />
                  <input
                    type="date"
                    title="Scheduled interview date"
                    value={newRoundScheduled}
                    onChange={(e) => setNewRoundScheduled(e.target.value)}
                    className="px-3 py-2 bg-paper border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
                  />
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <select
                    value={newRoundOutcome}
                    onChange={(e) => setNewRoundOutcome(e.target.value as InterviewOutcome)}
                    className="sm:w-48 px-3 py-2 bg-paper border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
                  >
                    <option value="pending">Scheduled / Pending</option>
                    <option value="passed">Advanced / Passed</option>
                    <option value="rejected">Did not advance</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Optional notes..."
                    value={newRoundNotes}
                    onChange={(e) => setNewRoundNotes(e.target.value)}
                    className="flex-1 px-3 py-2 bg-paper border border-ink/10 rounded-lg text-xs focus:outline-none focus:border-accent"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const round: InterviewRound = {
                        id: createId('rnd'),
                        name:
                          newRoundName.trim() ||
                          `Interview Round ${(detailDraft.interviews?.length || 0) + 1}`,
                        invitedDate: newRoundInvited,
                        scheduledDate: newRoundScheduled,
                        outcome: newRoundOutcome,
                        notes: newRoundNotes.trim(),
                      };
                      updateDetailDraft(
                        (prev) => ({
                          ...prev,
                          callbackStatus:
                            prev.callbackStatus === 'awaiting' ? 'received' : prev.callbackStatus,
                          callbackDate: prev.callbackDate || newRoundInvited || '',
                          interviews: [...(prev.interviews || []), round],
                        }),
                        true
                      );
                      setNewRoundName('');
                      setNewRoundScheduled('');
                      setNewRoundOutcome('pending');
                      setNewRoundNotes('');
                    }}
                    className="px-4 py-2 rounded-lg bg-accent text-white text-xs font-semibold hover:bg-accent/90 whitespace-nowrap cursor-pointer inline-flex items-center justify-center gap-1"
                  >
                    <Plus size={13} /> Add Round
                  </button>
                </div>
              </div>
            </div>

            {/* Offer Outcome (Tracked Separately) */}
            <div className="p-5 rounded-2xl bg-paper border border-ink/10 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-base font-serif font-semibold flex items-center gap-2">
                  <Award size={16} className="text-accent" />
                  Offer & Final Outcome
                </h4>
              </div>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { value: 'none', label: 'No offer yet' },
                    { value: 'offer_received', label: 'Offer received' },
                    { value: 'accepted', label: 'Offer accepted' },
                    { value: 'declined', label: 'Offer declined' },
                    { value: 'closed_no_offer', label: 'Closed without an offer' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() =>
                      updateDetailDraft((prev) => ({
                        ...prev,
                        offerOutcome: opt.value,
                        offerDate:
                          (opt.value === 'offer_received' ||
                            opt.value === 'accepted' ||
                            opt.value === 'declined') &&
                          !prev.offerDate
                            ? new Date().toISOString().slice(0, 10)
                            : prev.offerDate,
                        offerDecisionDate:
                          (opt.value === 'accepted' ||
                            opt.value === 'declined' ||
                            opt.value === 'closed_no_offer') &&
                          !prev.offerDecisionDate
                            ? new Date().toISOString().slice(0, 10)
                            : prev.offerDecisionDate,
                      }))
                    }
                    className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                      detailDraft.offerOutcome === opt.value
                        ? 'border-accent bg-accent text-white'
                        : 'border-ink/10 bg-surface text-ink/75 hover:border-ink/30'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-ink/55 mb-1">
                    Offer Date
                  </label>
                  <input
                    type="date"
                    value={detailDraft.offerDate || ''}
                    onChange={(e) =>
                      updateDetailDraft((prev) => ({ ...prev, offerDate: e.target.value }))
                    }
                    className="w-full px-3 py-2 bg-surface border border-ink/10 rounded-xl text-xs focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-ink/55 mb-1">
                    Decision / Closure Date
                  </label>
                  <input
                    type="date"
                    value={detailDraft.offerDecisionDate || ''}
                    onChange={(e) =>
                      updateDetailDraft((prev) => ({ ...prev, offerDecisionDate: e.target.value }))
                    }
                    className="w-full px-3 py-2 bg-surface border border-ink/10 rounded-xl text-xs focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-ink/55 mb-1">
                    Offer / Outcome Notes
                  </label>
                  <input
                    type="text"
                    placeholder="Compensation, start date, or closure reason..."
                    value={detailDraft.offerNotes || ''}
                    onChange={(e) =>
                      updateDetailDraft((prev) => ({ ...prev, offerNotes: e.target.value }))
                    }
                    className="w-full px-3 py-2 bg-surface border border-ink/10 rounded-xl text-xs focus:outline-none focus:border-accent"
                  />
                </div>
              </div>
            </div>

            {/* Dated Timeline */}
            <div className="p-5 rounded-2xl bg-paper border border-ink/10 space-y-4">
              <h4 className="text-base font-serif font-semibold flex items-center gap-2">
                <Calendar size={16} className="text-accent" />
                Dated Application Timeline
              </h4>

              {buildApplicationTimeline(detailDraft).length === 0 ? (
                <p className="text-xs text-ink/50">
                  No dated events yet. Mark as applied or record callbacks, interviews, or an offer.
                </p>
              ) : (
                <ol className="relative border-l border-ink/15 ml-2.5 space-y-4 pl-5">
                  {buildApplicationTimeline(detailDraft).map((evt) => (
                    <li key={evt.id} className="relative">
                      <span
                        className={`absolute -left-[25px] top-1 w-2.5 h-2.5 rounded-full border-2 border-paper ${
                          evt.tone === 'success'
                            ? 'bg-emerald-500'
                            : evt.tone === 'danger'
                            ? 'bg-red-500'
                            : evt.tone === 'warning'
                            ? 'bg-amber-500'
                            : 'bg-sky-500'
                        }`}
                      />
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="text-sm font-semibold text-ink">{evt.title}</span>
                        <span className="text-xs text-ink/55 tabular-nums">
                          {formatCVDate(evt.date)}
                        </span>
                      </div>
                      {evt.detail && <p className="text-xs text-ink/65 mt-0.5">{evt.detail}</p>}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CREATE / EDIT APPLICATION METADATA MODAL */}
      {formOpen && (
        <div className="fixed inset-0 z-[160] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm">
          <div className="bg-surface border border-ink/15 rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-2xl font-serif">
                {editingFormAppId ? 'Edit Job Application' : 'Log Job Application'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-2 rounded-xl hover:bg-paper text-ink/60 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveApplicationForm} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-ink/65 mb-1">
                    Company *
                  </label>
                  <input
                    required
                    type="text"
                    placeholder="e.g. Equinor"
                    value={formState.company}
                    onChange={(e) => setFormState((p) => ({ ...p, company: e.target.value }))}
                    className="w-full px-3.5 py-2.5 bg-paper border border-ink/10 rounded-xl text-sm focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink/65 mb-1">
                    Job Title *
                  </label>
                  <input
                    required
                    type="text"
                    placeholder="e.g. Policy Analyst"
                    value={formState.jobTitle}
                    onChange={(e) => setFormState((p) => ({ ...p, jobTitle: e.target.value }))}
                    className="w-full px-3.5 py-2.5 bg-paper border border-ink/10 rounded-xl text-sm focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink/65 mb-1">
                    Company Logo URL (optional — uses initials if blank)
                  </label>
                  <input
                    type="text"
                    placeholder="https://..."
                    value={formState.companyLogoUrl}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, companyLogoUrl: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 bg-paper border border-ink/10 rounded-xl text-xs focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink/65 mb-1">
                    Date Applied *
                  </label>
                  <input
                    required
                    type="date"
                    value={formState.dateApplied}
                    onChange={(e) => setFormState((p) => ({ ...p, dateApplied: e.target.value }))}
                    className="w-full px-3.5 py-2.5 bg-paper border border-ink/10 rounded-xl text-xs focus:outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-ink/65 mb-1">
                  Job Posting Link (optional)
                </label>
                <input
                  type="url"
                  placeholder="https://..."
                  value={formState.jobPostingUrl}
                  onChange={(e) => setFormState((p) => ({ ...p, jobPostingUrl: e.target.value }))}
                  className="w-full px-3.5 py-2.5 bg-paper border border-ink/10 rounded-xl text-xs focus:outline-none focus:border-accent"
                />
              </div>

              <div className="p-4 rounded-2xl bg-paper border border-ink/10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-ink/80">
                    Link CV Submitted
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formState.isApplied}
                      onChange={(e) =>
                        setFormState((p) => ({ ...p, isApplied: e.target.checked }))
                      }
                      className="accent-accent w-4 h-4"
                    />
                    Mark as Applied (saves immutable dated CV copy)
                  </label>
                </div>
                <select
                  value={formState.linkedCvId}
                  onChange={(e) => setFormState((p) => ({ ...p, linkedCvId: e.target.value }))}
                  className="w-full px-3.5 py-2.5 bg-surface border border-ink/10 rounded-xl text-xs focus:outline-none focus:border-accent"
                >
                  <option value="">-- Select a CV from CV Builder --</option>
                  {cvs.map((cv) => (
                    <option key={cv.id} value={cv.id}>
                      {cv.privateName} ({cv.layout}, {cv.experiences?.length || 0} roles)
                    </option>
                  ))}
                </select>
              </div>

              <div className="p-4 rounded-2xl bg-paper border border-ink/10 space-y-3">
                <label className="block text-xs font-semibold text-ink/80">
                  Attached Application (Text and/or Uploaded Document)
                </label>
                <textarea
                  rows={4}
                  placeholder="Paste the exact cover letter or application text you sent..."
                  value={formState.applicationText}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, applicationText: e.target.value }))
                  }
                  className="w-full px-3.5 py-2.5 bg-surface border border-ink/10 rounded-xl text-xs leading-relaxed focus:outline-none focus:border-accent"
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-ink/15 bg-surface text-xs font-medium text-ink hover:border-accent cursor-pointer">
                    <Upload size={14} />
                    <span>{formState.fileName ? 'Replace Uploaded File' : 'Upload Application File'}</span>
                    <input
                      type="file"
                      className="hidden"
                      onChange={handleUploadApplicationDoc}
                    />
                  </label>

                  {uploadProgress !== null && (
                    <span className="text-xs text-accent font-medium tabular-nums">
                      Uploading... {uploadProgress}%
                    </span>
                  )}

                  {formState.fileUrl && (
                    <div className="flex items-center gap-2 text-xs text-ink/75">
                      <FileText size={13} className="text-accent" />
                      <span className="truncate max-w-[200px]">{formState.fileName}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setFormState((p) => ({ ...p, fileName: '', fileUrl: '', fileType: '' }))
                        }
                        className="text-red-500 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {formError && (
                <p className="text-xs text-red-500 flex items-center gap-1.5">
                  <AlertCircle size={14} /> {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-ink/10">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 rounded-xl border border-ink/10 text-xs font-semibold text-ink/70 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSaveState === 'saving' || uploadProgress !== null}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent text-white text-xs font-semibold hover:bg-accent/90 disabled:opacity-50 cursor-pointer"
                >
                  {formSaveState === 'saving' ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Save size={14} />
                  )}
                  {editingFormAppId ? 'Save Application' : 'Save Job Application'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SUBMITTED APPLICATION VIEWER MODAL */}
      {viewingSubmittedApp && (
        <div className="fixed inset-0 z-[165] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-surface border border-ink/15 rounded-3xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 sm:p-8 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-ink/10">
              <div>
                <p className="text-xs text-ink/55 tabular-nums">
                  Submitted {formatCVDate(viewingSubmittedApp.dateApplied)}
                </p>
                <h3 className="text-2xl font-serif font-bold mt-0.5">
                  {viewingSubmittedApp.jobTitle} · {viewingSubmittedApp.company}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setViewingSubmittedApp(null)}
                className="p-2 rounded-xl hover:bg-paper text-ink/60 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {viewingSubmittedApp.submittedApplication?.text && (
              <div className="p-4 rounded-2xl bg-paper border border-ink/10">
                <p className="text-xs font-semibold text-ink/60 mb-2">Application Text Sent</p>
                <p className="text-sm text-ink/85 whitespace-pre-wrap leading-relaxed">
                  {viewingSubmittedApp.submittedApplication.text}
                </p>
              </div>
            )}

            {viewingSubmittedApp.submittedApplication?.fileUrl && (
              <div className="p-4 rounded-2xl bg-paper border border-ink/10 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <FileText size={20} className="text-accent shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">
                      {viewingSubmittedApp.submittedApplication.fileName || 'Submitted Document'}
                    </p>
                    <p className="text-xs text-ink/50">
                      {viewingSubmittedApp.submittedApplication.fileType || 'Uploaded file'}
                    </p>
                  </div>
                </div>
                <a
                  href={viewingSubmittedApp.submittedApplication.fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent text-white text-xs font-semibold hover:bg-accent/90 shrink-0"
                >
                  Open File <ExternalLink size={13} />
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBMITTED CV SNAPSHOT VIEWER MODAL */}
      {viewingSubmittedCv && (
        <div className="fixed inset-0 z-[165] flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-sm">
          <div className="bg-surface border border-ink/15 rounded-3xl max-w-4xl w-full max-h-[92vh] overflow-y-auto p-5 sm:p-8 shadow-2xl space-y-5 custom-scrollbar">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-ink/10">
              <div>
                <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                  <Lock size={13} />
                  <span>
                    Immutable Submitted CV Copy · Captured{' '}
                    {formatCVDate(viewingSubmittedCv.snapshot.snapshotDate.slice(0, 10))}
                  </span>
                </div>
                <h3 className="text-xl sm:text-2xl font-serif font-bold mt-1">
                  {viewingSubmittedCv.title} at {viewingSubmittedCv.company}
                </h3>
                <p className="text-xs text-ink/55">
                  Source CV: {viewingSubmittedCv.snapshot.sourcePrivateName || 'Tailored CV'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingSubmittedCv(null)}
                className="p-2 rounded-xl hover:bg-paper text-ink/60 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <CVPreviewDocument
              cv={viewingSubmittedCv.snapshot}
              exportFileName={`${viewingSubmittedCv.company}_${viewingSubmittedCv.title}_Submitted_CV`}
              compact
              snapshotDateLabel={`Submitted copy (${formatCVDate(
                viewingSubmittedCv.snapshot.snapshotDate.slice(0, 10)
              )})`}
            />
          </div>
        </div>
      )}
    </div>
  );
};
