export interface ExperienceBullet {
  id: string;
  text: string;
}

export interface ExperienceRole {
  id: string;
  jobTitle: string;
  employer: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  location: string;
  description: string;
  achievements: ExperienceBullet[];
  createdAt?: any;
  updatedAt?: any;
}

export type CVLayout = 'chronological' | 'skills-focused' | 'project-based';

export type CVSectionKey = 'summary' | 'experience' | 'education' | 'skills' | 'projects' | 'custom';

export interface CVSectionConfig {
  id: string;
  key: CVSectionKey;
  title: string;
  visible: boolean;
  order: number;
}

export interface CVHeader {
  fullName: string;
  headline: string;
  email: string;
  phone: string;
  location: string;
  website: string;
  linkedin: string;
}

export interface CVBullet {
  id: string;
  text: string;
  included: boolean;
  sourceBulletId?: string;
}

export interface CVExperienceEntry {
  id: string;
  sourceExperienceId?: string;
  jobTitle: string;
  employer: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  location: string;
  description: string;
  bullets: CVBullet[];
}

export interface CVEducationEntry {
  id: string;
  degree: string;
  institution: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  location: string;
  details: string;
}

export interface CVSkillGroup {
  id: string;
  category: string;
  items: string[];
}

export interface CVHighlightAchievement {
  id: string;
  text: string;
  roleLabel?: string;
}

export interface CVProjectEntry {
  id: string;
  name: string;
  roleLabel: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  link: string;
  description: string;
  bullets: string[];
  relatedExperienceIds: string[];
}

export interface CVCustomItem {
  id: string;
  title: string;
  subtitle: string;
  date: string;
  description: string;
}

export interface CVDocument {
  id: string;
  privateName: string;
  layout: CVLayout;
  header: CVHeader;
  sections: CVSectionConfig[];
  summary: string;
  experiences: CVExperienceEntry[];
  education: CVEducationEntry[];
  skills: CVSkillGroup[];
  highlightedAchievements: CVHighlightAchievement[];
  projects: CVProjectEntry[];
  customSections: Record<string, CVCustomItem[]>;
  createdAt?: any;
  updatedAt?: any;
}

export interface CVSnapshot {
  sourceCvId: string;
  sourcePrivateName: string;
  snapshotDate: string;
  layout: CVLayout;
  header: CVHeader;
  sections: CVSectionConfig[];
  summary: string;
  experiences: CVExperienceEntry[];
  education: CVEducationEntry[];
  skills: CVSkillGroup[];
  highlightedAchievements: CVHighlightAchievement[];
  projects: CVProjectEntry[];
  customSections: Record<string, CVCustomItem[]>;
}

export type CallbackStatus = 'awaiting' | 'received' | 'closed_no_callback';

export type InterviewOutcome = 'pending' | 'passed' | 'rejected' | 'completed' | 'cancelled';

export interface InterviewRound {
  id: string;
  name: string;
  invitedDate: string;
  scheduledDate: string;
  outcome: InterviewOutcome;
  notes: string;
}

export type OfferOutcome = 'none' | 'offer_received' | 'accepted' | 'declined' | 'closed_no_offer';

export interface SubmittedApplicationDoc {
  mode: 'text' | 'file' | 'both' | 'none';
  text: string;
  fileName: string;
  fileUrl: string;
  fileType: string;
}

export interface JobApplication {
  id: string;
  company: string;
  companyLogoUrl: string;
  jobTitle: string;
  jobPostingUrl: string;
  dateApplied: string;
  isApplied: boolean;
  appliedAt: string;
  submittedApplication: SubmittedApplicationDoc;
  linkedCvId: string;
  linkedCvPrivateName: string;
  cvSnapshot: CVSnapshot | null;
  callbackStatus: CallbackStatus;
  callbackDate: string;
  callbackNotes: string;
  interviews: InterviewRound[];
  offerOutcome: OfferOutcome;
  offerDate: string;
  offerDecisionDate: string;
  offerNotes: string;
  createdAt?: any;
  updatedAt?: any;
}

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export type ApplicationStageKey =
  | 'draft'
  | 'awaiting'
  | 'callback_received'
  | 'interviewing'
  | 'offer_received'
  | 'accepted'
  | 'declined'
  | 'closed_no_callback'
  | 'closed_no_offer';

export interface TimelineEvent {
  id: string;
  date: string;
  sortDate: number;
  kind: 'applied' | 'callback' | 'interview_invite' | 'interview' | 'offer' | 'closed';
  title: string;
  detail?: string;
  tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger';
}

export function createId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatCVDate(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^present$/i.test(trimmed)) return 'Present';
  const ym = trimmed.match(/^(\d{4})-(\d{2})$/);
  if (ym) {
    const year = ym[1];
    const monthIdx = parseInt(ym[2], 10) - 1;
    if (monthIdx >= 0 && monthIdx < 12) {
      return `${MONTHS_SHORT[monthIdx]} ${year}`;
    }
  }
  const ymd = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymd) {
    const year = ymd[1];
    const monthIdx = parseInt(ymd[2], 10) - 1;
    const day = parseInt(ymd[3], 10);
    if (monthIdx >= 0 && monthIdx < 12) {
      return `${day} ${MONTHS_SHORT[monthIdx]} ${year}`;
    }
  }
  return trimmed;
}

export function formatDateRange(startDate?: string, endDate?: string, isCurrent?: boolean): string {
  const start = formatCVDate(startDate);
  const end = isCurrent ? 'Present' : formatCVDate(endDate);
  if (start && end) return `${start} — ${end}`;
  if (start && isCurrent) return `${start} — Present`;
  return start || end || '';
}

export function parseDateSortKey(raw?: string): number {
  if (!raw) return 0;
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  if (/^present$/i.test(trimmed)) return Number.MAX_SAFE_INTEGER;
  const ym = trimmed.match(/^(\d{4})-(\d{2})$/);
  if (ym) {
    return new Date(parseInt(ym[1], 10), parseInt(ym[2], 10) - 1, 1).getTime();
  }
  const ymd = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymd) {
    return new Date(parseInt(ymd[1], 10), parseInt(ymd[2], 10) - 1, parseInt(ymd[3], 10)).getTime();
  }
  const yearOnly = trimmed.match(/^(\d{4})$/);
  if (yearOnly) {
    return new Date(parseInt(yearOnly[1], 10), 0, 1).getTime();
  }
  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function sortExperiencesChronologically(experiences: CVExperienceEntry[]): CVExperienceEntry[] {
  return [...experiences].sort((a, b) => {
    if (a.isCurrent !== b.isCurrent) {
      return a.isCurrent ? -1 : 1;
    }
    const endDiff = parseDateSortKey(b.endDate) - parseDateSortKey(a.endDate);
    if (endDiff !== 0) return endDiff;
    return parseDateSortKey(b.startDate) - parseDateSortKey(a.startDate);
  });
}

export function cloneExperienceToCVEntry(role: ExperienceRole): CVExperienceEntry {
  return {
    id: createId('cvexp'),
    sourceExperienceId: role.id,
    jobTitle: role.jobTitle,
    employer: role.employer,
    startDate: role.startDate,
    endDate: role.isCurrent ? '' : role.endDate,
    isCurrent: role.isCurrent,
    location: role.location || '',
    description: role.description || '',
    bullets: (role.achievements || []).map((b) => ({
      id: createId('bul'),
      sourceBulletId: b.id,
      text: b.text,
      included: true,
    })),
  };
}

export const LAYOUT_DEFAULT_ORDERS: Record<CVLayout, CVSectionKey[]> = {
  chronological: ['summary', 'experience', 'education', 'skills', 'projects'],
  'skills-focused': ['summary', 'skills', 'experience', 'projects', 'education'],
  'project-based': ['summary', 'projects', 'experience', 'skills', 'education'],
};

export const BASE_SECTION_TITLES: Record<Exclude<CVSectionKey, 'custom'>, string> = {
  summary: 'Professional Summary',
  experience: 'Work Experience',
  education: 'Education',
  skills: 'Skills & Key Achievements',
  projects: 'Selected Projects',
};

export function createInitialSections(layout: CVLayout = 'chronological'): CVSectionConfig[] {
  const orderKeys = LAYOUT_DEFAULT_ORDERS[layout];
  return orderKeys.map((key, idx) => ({
    id: `sec_${key}`,
    key,
    title:
      key === 'skills'
        ? layout === 'skills-focused'
          ? 'Core Skills & Key Achievements'
          : 'Skills'
        : BASE_SECTION_TITLES[key as Exclude<CVSectionKey, 'custom'>],
    visible: true,
    order: idx,
  }));
}

export function reorderSectionsForLayout(
  layout: CVLayout,
  existingSections: CVSectionConfig[]
): CVSectionConfig[] {
  const orderKeys = LAYOUT_DEFAULT_ORDERS[layout];
  const byKey = new Map<string, CVSectionConfig>();
  const custom: CVSectionConfig[] = [];

  existingSections.forEach((sec) => {
    if (sec.key === 'custom') {
      custom.push({ ...sec });
    } else {
      byKey.set(sec.key, { ...sec });
    }
  });

  const orderedBase: CVSectionConfig[] = orderKeys.map((key, idx) => {
    const existing = byKey.get(key);
    let title = existing?.title || BASE_SECTION_TITLES[key as Exclude<CVSectionKey, 'custom'>];
    if (key === 'skills') {
      if (layout === 'skills-focused' && title === 'Skills') {
        title = 'Core Skills & Key Achievements';
      } else if (layout !== 'skills-focused' && title === 'Core Skills & Key Achievements') {
        title = 'Skills';
      }
    }
    return {
      id: existing?.id || `sec_${key}`,
      key,
      title,
      visible: existing ? existing.visible : true,
      order: idx,
    };
  });

  const combined = [...orderedBase, ...custom.sort((a, b) => a.order - b.order)];
  return combined.map((sec, idx) => ({ ...sec, order: idx }));
}

export function createSnapshotFromCV(cv: CVDocument, snapshotDate?: string): CVSnapshot {
  const isoDate = snapshotDate || new Date().toISOString();
  return JSON.parse(
    JSON.stringify({
      sourceCvId: cv.id,
      sourcePrivateName: cv.privateName,
      snapshotDate: isoDate,
      layout: cv.layout,
      header: cv.header,
      sections: cv.sections,
      summary: cv.summary,
      experiences: cv.experiences,
      education: cv.education,
      skills: cv.skills,
      highlightedAchievements: cv.highlightedAchievements || [],
      projects: cv.projects,
      customSections: cv.customSections || {},
    })
  );
}

export function hasSectionContent(cv: Pick<CVDocument, 'summary' | 'experiences' | 'education' | 'skills' | 'highlightedAchievements' | 'projects' | 'customSections'>, section: CVSectionConfig): boolean {
  if (!section.visible) return false;
  switch (section.key) {
    case 'summary':
      return Boolean(cv.summary && cv.summary.trim().length > 0);
    case 'experience':
      return (cv.experiences || []).length > 0;
    case 'education':
      return (cv.education || []).length > 0;
    case 'skills':
      return (
        (cv.skills || []).some((g) => g.category.trim().length > 0 || g.items.some((i) => i.trim().length > 0)) ||
        (cv.highlightedAchievements || []).some((h) => h.text.trim().length > 0)
      );
    case 'projects':
      return (cv.projects || []).length > 0;
    case 'custom': {
      const items = (cv.customSections || {})[section.id] || [];
      return items.length > 0;
    }
    default:
      return false;
  }
}

export function getCompanyInitials(company?: string): string {
  const clean = (company || '').trim();
  if (!clean) return '?';
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function getApplicationStage(app: JobApplication): {
  key: ApplicationStageKey;
  label: string;
  tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger';
} {
  if (!app.isApplied) {
    return { key: 'draft', label: 'Draft (Not yet sent)', tone: 'neutral' };
  }
  if (app.offerOutcome === 'accepted') {
    return { key: 'accepted', label: 'Offer Accepted', tone: 'success' };
  }
  if (app.offerOutcome === 'declined') {
    return { key: 'declined', label: 'Offer Declined', tone: 'warning' };
  }
  if (app.offerOutcome === 'offer_received') {
    return { key: 'offer_received', label: 'Offer Received', tone: 'success' };
  }
  if (app.offerOutcome === 'closed_no_offer') {
    return { key: 'closed_no_offer', label: 'Closed without Offer', tone: 'danger' };
  }
  if (app.interviews && app.interviews.length > 0) {
    const latest = app.interviews[app.interviews.length - 1];
    return {
      key: 'interviewing',
      label: `Interview: ${latest.name || `Round ${app.interviews.length}`}`,
      tone: latest.outcome === 'rejected' ? 'danger' : 'info',
    };
  }
  if (app.callbackStatus === 'received') {
    return { key: 'callback_received', label: 'Callback Received', tone: 'info' };
  }
  if (app.callbackStatus === 'closed_no_callback') {
    return { key: 'closed_no_callback', label: 'Closed without a callback', tone: 'danger' };
  }
  return { key: 'awaiting', label: 'Awaiting response', tone: 'warning' };
}

export function getCallbackLabel(status: CallbackStatus): string {
  switch (status) {
    case 'received':
      return 'Callback received';
    case 'closed_no_callback':
      return 'Closed without a callback';
    case 'awaiting':
    default:
      return 'Awaiting response';
  }
}

export function getInterviewOutcomeLabel(outcome: InterviewOutcome): string {
  switch (outcome) {
    case 'passed':
      return 'Advanced / Passed';
    case 'rejected':
      return 'Did not advance';
    case 'completed':
      return 'Completed';
    case 'cancelled':
      return 'Cancelled';
    case 'pending':
    default:
      return 'Scheduled / Pending';
  }
}

export function getOfferOutcomeLabel(outcome: OfferOutcome): string {
  switch (outcome) {
    case 'offer_received':
      return 'Offer received';
    case 'accepted':
      return 'Offer accepted';
    case 'declined':
      return 'Offer declined';
    case 'closed_no_offer':
      return 'Closed without an offer';
    case 'none':
    default:
      return 'No offer yet';
  }
}

export function buildApplicationTimeline(app: JobApplication): TimelineEvent[] {
  const events: TimelineEvent[] = [];

  if (app.isApplied && app.dateApplied) {
    events.push({
      id: 'evt_applied',
      date: app.dateApplied,
      sortDate: parseDateSortKey(app.dateApplied),
      kind: 'applied',
      title: 'Application submitted',
      detail: app.cvSnapshot
        ? `Submitted CV snapshot saved (${formatCVDate(app.cvSnapshot.snapshotDate.slice(0, 10))})`
        : 'Marked as applied',
      tone: 'info',
    });
  }

  if (app.callbackStatus === 'received') {
    const d = app.callbackDate || app.dateApplied;
    events.push({
      id: 'evt_callback_received',
      date: app.callbackDate || 'Date not set',
      sortDate: parseDateSortKey(d) + 1000,
      kind: 'callback',
      title: 'Callback received',
      detail: app.callbackNotes || 'Employer responded to application',
      tone: 'success',
    });
  } else if (app.callbackStatus === 'closed_no_callback') {
    const d = app.callbackDate || app.dateApplied;
    events.push({
      id: 'evt_callback_closed',
      date: app.callbackDate || 'Closed',
      sortDate: parseDateSortKey(d) + 1000,
      kind: 'closed',
      title: 'Closed without a callback',
      detail: app.callbackNotes || 'No callback received before closing',
      tone: 'danger',
    });
  }

  (app.interviews || []).forEach((round, idx) => {
    if (round.invitedDate) {
      events.push({
        id: `evt_inv_${round.id}`,
        date: round.invitedDate,
        sortDate: parseDateSortKey(round.invitedDate) + 2000 + idx * 10,
        kind: 'interview_invite',
        title: `Invited to ${round.name || `Round ${idx + 1}`}`,
        detail: round.scheduledDate ? `Scheduled for ${formatCVDate(round.scheduledDate)}` : undefined,
        tone: 'info',
      });
    }
    if (round.scheduledDate) {
      events.push({
        id: `evt_int_${round.id}`,
        date: round.scheduledDate,
        sortDate: parseDateSortKey(round.scheduledDate) + 3000 + idx * 10,
        kind: 'interview',
        title: `${round.name || `Interview Round ${idx + 1}`} · ${getInterviewOutcomeLabel(round.outcome)}`,
        detail: round.notes || undefined,
        tone:
          round.outcome === 'passed'
            ? 'success'
            : round.outcome === 'rejected'
            ? 'danger'
            : round.outcome === 'cancelled'
            ? 'warning'
            : 'info',
      });
    }
  });

  if (app.offerOutcome === 'offer_received' || app.offerOutcome === 'accepted' || app.offerOutcome === 'declined') {
    const offerDt = app.offerDate || app.dateApplied;
    events.push({
      id: 'evt_offer_received',
      date: app.offerDate || 'Date not set',
      sortDate: parseDateSortKey(offerDt) + 5000,
      kind: 'offer',
      title: 'Offer received',
      detail: app.offerNotes || undefined,
      tone: 'success',
    });
  }

  if (app.offerOutcome === 'accepted') {
    const decDt = app.offerDecisionDate || app.offerDate || app.dateApplied;
    events.push({
      id: 'evt_offer_accepted',
      date: app.offerDecisionDate || app.offerDate || 'Accepted',
      sortDate: parseDateSortKey(decDt) + 6000,
      kind: 'offer',
      title: 'Offer accepted',
      tone: 'success',
    });
  } else if (app.offerOutcome === 'declined') {
    const decDt = app.offerDecisionDate || app.offerDate || app.dateApplied;
    events.push({
      id: 'evt_offer_declined',
      date: app.offerDecisionDate || app.offerDate || 'Declined',
      sortDate: parseDateSortKey(decDt) + 6000,
      kind: 'offer',
      title: 'Offer declined',
      tone: 'warning',
    });
  } else if (app.offerOutcome === 'closed_no_offer') {
    const closeDt = app.offerDecisionDate || app.offerDate || app.dateApplied;
    events.push({
      id: 'evt_offer_closed',
      date: app.offerDecisionDate || app.offerDate || 'Closed',
      sortDate: parseDateSortKey(closeDt) + 6000,
      kind: 'closed',
      title: 'Closed without an offer',
      detail: app.offerNotes || undefined,
      tone: 'danger',
    });
  }

  return events.sort((a, b) => a.sortDate - b.sortDate);
}
