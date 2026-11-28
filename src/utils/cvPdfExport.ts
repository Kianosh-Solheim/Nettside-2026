import { jsPDF } from 'jspdf';
import {
  CVDocument,
  CVSnapshot,
  CVSectionConfig,
  CVExperienceEntry,
  formatCVDate,
  formatDateRange,
  hasSectionContent,
} from '../types/career';

export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;
export const MARGIN_X_MM = 16;
export const MARGIN_TOP_MM = 16;
export const MARGIN_BOTTOM_MM = 16;
export const CONTENT_WIDTH_MM = A4_WIDTH_MM - MARGIN_X_MM * 2; // 178mm
export const CONTENT_HEIGHT_MM = A4_HEIGHT_MM - MARGIN_TOP_MM - MARGIN_BOTTOM_MM; // 265mm

export type RenderCVSource = Omit<CVDocument, 'id' | 'privateName'> | CVSnapshot;

export type CVBlock =
  | {
      kind: 'header';
      height: number;
      fullName: string;
      headline: string;
      contactParts: string[];
    }
  | {
      kind: 'section-heading';
      height: number;
      title: string;
      sectionId: string;
    }
  | {
      kind: 'paragraph';
      height: number;
      lines: string[];
    }
  | {
      kind: 'experience-item';
      height: number;
      jobTitle: string;
      employer: string;
      dateRange: string;
      location: string;
      descriptionLines: string[];
      bullets: string[][];
    }
  | {
      kind: 'education-item';
      height: number;
      degree: string;
      institution: string;
      dateRange: string;
      location: string;
      detailLines: string[];
    }
  | {
      kind: 'skills-group';
      height: number;
      category: string;
      lines: string[];
    }
  | {
      kind: 'highlight-achievement';
      height: number;
      lines: string[];
      roleLabel?: string;
    }
  | {
      kind: 'project-item';
      height: number;
      name: string;
      roleLabel: string;
      dateRange: string;
      link: string;
      relatedRolesText: string;
      descriptionLines: string[];
      bullets: string[][];
    }
  | {
      kind: 'custom-item';
      height: number;
      title: string;
      subtitle: string;
      date: string;
      descriptionLines: string[];
    };

export interface PaginatedCVPage {
  pageNumber: number;
  blocks: CVBlock[];
}

export interface PaginatedCVResult {
  pages: PaginatedCVPage[];
  omittedEmptySections: string[];
  hiddenSections: string[];
}

const LINE_HEIGHT_BODY = 4.6;
const LINE_HEIGHT_SUB = 4.2;

function safeSplitText(doc: jsPDF, text: string, maxWidth: number): string[] {
  const clean = (text || '').replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  const paragraphs = clean.split('\n');
  const allLines: string[] = [];
  paragraphs.forEach((p) => {
    if (!p.trim()) {
      allLines.push('');
    } else {
      const wrapped = doc.splitTextToSize(p, maxWidth) as string[];
      allLines.push(...wrapped);
    }
  });
  return allLines;
}

export function buildPaginatedCV(cv: RenderCVSource): PaginatedCVResult {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const fontFamily = cv.layout === 'chronological' ? 'times' : 'helvetica';

  const blocks: CVBlock[] = [];
  const omittedEmptySections: string[] = [];
  const hiddenSections: string[] = [];

  // 1. Header Block
  const contactParts: string[] = [];
  if (cv.header?.email?.trim()) contactParts.push(cv.header.email.trim());
  if (cv.header?.phone?.trim()) contactParts.push(cv.header.phone.trim());
  if (cv.header?.location?.trim()) contactParts.push(cv.header.location.trim());
  if (cv.header?.website?.trim()) contactParts.push(cv.header.website.trim());
  if (cv.header?.linkedin?.trim()) contactParts.push(cv.header.linkedin.trim());

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(9.5);
  const contactJoined = contactParts.join('  |  ');
  const contactLines = contactJoined ? safeSplitText(doc, contactJoined, CONTENT_WIDTH_MM) : [];

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(11);
  const headlineLines = cv.header?.headline?.trim()
    ? safeSplitText(doc, cv.header.headline.trim(), CONTENT_WIDTH_MM)
    : [];

  const headerHeight =
    9 + // Name line
    (headlineLines.length > 0 ? headlineLines.length * 5 + 1.5 : 0) +
    (contactLines.length > 0 ? contactLines.length * 4.2 + 2 : 0) +
    5; // Bottom border + gap

  blocks.push({
    kind: 'header',
    height: headerHeight,
    fullName: cv.header?.fullName?.trim() || 'Curriculum Vitae',
    headline: cv.header?.headline?.trim() || '',
    contactParts,
  });

  // Sort visible sections by order
  const orderedSections = [...(cv.sections || [])].sort((a, b) => a.order - b.order);

  const expById = new Map<string, CVExperienceEntry>();
  (cv.experiences || []).forEach((exp) => {
    expById.set(exp.id, exp);
    if (exp.sourceExperienceId) expById.set(exp.sourceExperienceId, exp);
  });

  const pushSectionHeading = (section: CVSectionConfig) => {
    blocks.push({
      kind: 'section-heading',
      height: 9.5,
      title: section.title,
      sectionId: section.id,
    });
  };

  orderedSections.forEach((section) => {
    if (!section.visible) {
      hiddenSections.push(section.title);
      return;
    }
    if (!hasSectionContent(cv, section)) {
      omittedEmptySections.push(section.title);
      return;
    }

    pushSectionHeading(section);

    if (section.key === 'summary') {
      doc.setFont(fontFamily, 'normal');
      doc.setFontSize(10);
      const lines = safeSplitText(doc, cv.summary, CONTENT_WIDTH_MM);
      blocks.push({
        kind: 'paragraph',
        height: lines.length * LINE_HEIGHT_BODY + 3.5,
        lines,
      });
    } else if (section.key === 'experience') {
      (cv.experiences || []).forEach((exp) => {
        const dateRange = formatDateRange(exp.startDate, exp.endDate, exp.isCurrent);
        doc.setFont(fontFamily, 'normal');
        doc.setFontSize(9.5);
        const descriptionLines = exp.description?.trim()
          ? safeSplitText(doc, exp.description, CONTENT_WIDTH_MM)
          : [];

        const includedBullets = (exp.bullets || []).filter((b) => b.included && b.text.trim());
        const bulletsLines = includedBullets.map((b) =>
          safeSplitText(doc, b.text, CONTENT_WIDTH_MM - 5.5)
        );

        let h = 5.2; // Title + Date row
        if (exp.employer || exp.location) h += 4.6;
        if (descriptionLines.length > 0) h += descriptionLines.length * LINE_HEIGHT_SUB + 1.5;
        bulletsLines.forEach((bLines) => {
          h += Math.max(1, bLines.length) * LINE_HEIGHT_SUB + 0.8;
        });
        h += 3.5; // Bottom spacing

        blocks.push({
          kind: 'experience-item',
          height: h,
          jobTitle: exp.jobTitle || 'Role',
          employer: exp.employer || '',
          dateRange,
          location: exp.location || '',
          descriptionLines,
          bullets: bulletsLines,
        });
      });
    } else if (section.key === 'education') {
      (cv.education || []).forEach((edu) => {
        const dateRange = formatDateRange(edu.startDate, edu.endDate, edu.isCurrent);
        doc.setFont(fontFamily, 'normal');
        doc.setFontSize(9.5);
        const detailLines = edu.details?.trim()
          ? safeSplitText(doc, edu.details, CONTENT_WIDTH_MM)
          : [];

        let h = 5.2;
        if (edu.institution || edu.location) h += 4.6;
        if (detailLines.length > 0) h += detailLines.length * LINE_HEIGHT_SUB + 1;
        h += 3;

        blocks.push({
          kind: 'education-item',
          height: h,
          degree: edu.degree || 'Degree',
          institution: edu.institution || '',
          dateRange,
          location: edu.location || '',
          detailLines,
        });
      });
    } else if (section.key === 'skills') {
      // In skills-focused layout, render highlighted achievements first if present
      const highlights = (cv.highlightedAchievements || []).filter((h) => h.text.trim());
      if (highlights.length > 0) {
        doc.setFont(fontFamily, 'normal');
        doc.setFontSize(9.5);
        highlights.forEach((hl) => {
          const textWithRole = hl.roleLabel?.trim()
            ? `${hl.text.trim()} (${hl.roleLabel.trim()})`
            : hl.text.trim();
          const lines = safeSplitText(doc, textWithRole, CONTENT_WIDTH_MM - 5.5);
          blocks.push({
            kind: 'highlight-achievement',
            height: Math.max(1, lines.length) * LINE_HEIGHT_SUB + 1.5,
            lines,
            roleLabel: hl.roleLabel,
          });
        });
      }

      // If skills-focused and no manual highlightedAchievements, surface top included bullets from experiences
      if (cv.layout === 'skills-focused' && highlights.length === 0) {
        const autoBullets: { text: string; roleLabel: string }[] = [];
        (cv.experiences || []).forEach((exp) => {
          (exp.bullets || [])
            .filter((b) => b.included && b.text.trim())
            .slice(0, 2)
            .forEach((b) => {
              autoBullets.push({
                text: b.text.trim(),
                roleLabel: `${exp.jobTitle}${exp.employer ? `, ${exp.employer}` : ''}`,
              });
            });
        });
        doc.setFont(fontFamily, 'normal');
        doc.setFontSize(9.5);
        autoBullets.slice(0, 5).forEach((hl) => {
          const lines = safeSplitText(doc, `${hl.text} (${hl.roleLabel})`, CONTENT_WIDTH_MM - 5.5);
          blocks.push({
            kind: 'highlight-achievement',
            height: Math.max(1, lines.length) * LINE_HEIGHT_SUB + 1.5,
            lines,
            roleLabel: hl.roleLabel,
          });
        });
      }

      (cv.skills || []).forEach((group) => {
        const items = (group.items || []).map((i) => i.trim()).filter(Boolean);
        if (!group.category.trim() && items.length === 0) return;
        doc.setFont(fontFamily, 'normal');
        doc.setFontSize(9.5);
        const text = group.category.trim()
          ? `${group.category.trim()}: ${items.join(', ')}`
          : items.join(', ');
        const lines = safeSplitText(doc, text, CONTENT_WIDTH_MM);
        blocks.push({
          kind: 'skills-group',
          height: Math.max(1, lines.length) * LINE_HEIGHT_SUB + 2,
          category: group.category.trim(),
          lines,
        });
      });
    } else if (section.key === 'projects') {
      (cv.projects || []).forEach((proj) => {
        const dateRange = formatDateRange(proj.startDate, proj.endDate, proj.isCurrent);
        const relatedRoles = (proj.relatedExperienceIds || [])
          .map((rid) => expById.get(rid))
          .filter((r): r is CVExperienceEntry => Boolean(r))
          .map((r) => `${r.jobTitle}${r.employer ? ` at ${r.employer}` : ''}`);
        const relatedRolesText = relatedRoles.length > 0 ? `Related Role: ${relatedRoles.join(' · ')}` : '';

        doc.setFont(fontFamily, 'normal');
        doc.setFontSize(9.5);
        const descriptionLines = proj.description?.trim()
          ? safeSplitText(doc, proj.description, CONTENT_WIDTH_MM)
          : [];
        const bulletsLines = (proj.bullets || [])
          .map((b) => b.trim())
          .filter(Boolean)
          .map((b) => safeSplitText(doc, b, CONTENT_WIDTH_MM - 5.5));

        let h = 5.2;
        if (proj.roleLabel || proj.link) h += 4.4;
        if (relatedRolesText) h += 4.4;
        if (descriptionLines.length > 0) h += descriptionLines.length * LINE_HEIGHT_SUB + 1.2;
        bulletsLines.forEach((bLines) => {
          h += Math.max(1, bLines.length) * LINE_HEIGHT_SUB + 0.8;
        });
        h += 3.5;

        blocks.push({
          kind: 'project-item',
          height: h,
          name: proj.name || 'Project',
          roleLabel: proj.roleLabel || '',
          dateRange,
          link: proj.link || '',
          relatedRolesText,
          descriptionLines,
          bullets: bulletsLines,
        });
      });
    } else if (section.key === 'custom') {
      const customItems = (cv.customSections || {})[section.id] || [];
      customItems.forEach((item) => {
        doc.setFont(fontFamily, 'normal');
        doc.setFontSize(9.5);
        const descriptionLines = item.description?.trim()
          ? safeSplitText(doc, item.description, CONTENT_WIDTH_MM)
          : [];
        let h = 5.2;
        if (item.subtitle) h += 4.4;
        if (descriptionLines.length > 0) h += descriptionLines.length * LINE_HEIGHT_SUB + 1;
        h += 3;
        blocks.push({
          kind: 'custom-item',
          height: h,
          title: item.title || 'Item',
          subtitle: item.subtitle || '',
          date: formatCVDate(item.date),
          descriptionLines,
        });
      });
    }
  });

  // Paginate blocks while preventing orphaned section headings
  const pages: PaginatedCVPage[] = [];
  let currentBlocks: CVBlock[] = [];
  let currentHeight = 0;

  const flushPage = () => {
    if (currentBlocks.length > 0) {
      pages.push({ pageNumber: pages.length + 1, blocks: currentBlocks });
      currentBlocks = [];
      currentHeight = 0;
    }
  };

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const nextBlock = blocks[i + 1];

    // Prevent section heading from sitting alone at bottom of page
    const minPairHeight =
      block.kind === 'section-heading' && nextBlock
        ? block.height + Math.min(nextBlock.height, 45)
        : block.height;

    if (currentBlocks.length > 0 && currentHeight + minPairHeight > CONTENT_HEIGHT_MM) {
      flushPage();
    }

    currentBlocks.push(block);
    currentHeight += block.height;
  }

  flushPage();

  if (pages.length === 0 && blocks.length > 0) {
    pages.push({ pageNumber: 1, blocks });
  }

  return { pages, omittedEmptySections, hiddenSections };
}

export function exportCVToPdf(cv: RenderCVSource, fileNameBase?: string): void {
  const { pages } = buildPaginatedCV(cv);
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const fontFamily = cv.layout === 'chronological' ? 'times' : 'helvetica';

  pages.forEach((page, pageIdx) => {
    if (pageIdx > 0) {
      doc.addPage('a4', 'portrait');
    }

    let y = MARGIN_TOP_MM;

    page.blocks.forEach((block) => {
      if (block.kind === 'header') {
        doc.setFont(fontFamily, 'bold');
        doc.setFontSize(20);
        doc.setTextColor(20, 20, 20);
        doc.text(block.fullName, MARGIN_X_MM, y + 6);
        y += 8.5;

        if (block.headline) {
          doc.setFont(fontFamily, 'normal');
          doc.setFontSize(10.5);
          doc.setTextColor(80, 80, 80);
          const headlineLines = safeSplitText(doc, block.headline, CONTENT_WIDTH_MM);
          headlineLines.forEach((line) => {
            doc.text(line, MARGIN_X_MM, y + 3.5);
            y += 5;
          });
          y += 1;
        }

        if (block.contactParts.length > 0) {
          doc.setFont(fontFamily, 'normal');
          doc.setFontSize(9);
          doc.setTextColor(95, 95, 95);
          const contactLines = safeSplitText(doc, block.contactParts.join('  |  '), CONTENT_WIDTH_MM);
          contactLines.forEach((line) => {
            doc.text(line, MARGIN_X_MM, y + 3);
            y += 4.2;
          });
        }

        y += 2;
        doc.setDrawColor(30, 30, 30);
        doc.setLineWidth(0.45);
        doc.line(MARGIN_X_MM, y, A4_WIDTH_MM - MARGIN_X_MM, y);
        y += 4;
      } else if (block.kind === 'section-heading') {
        y += 2;
        doc.setFont(fontFamily, 'bold');
        doc.setFontSize(10.5);
        doc.setTextColor(180, 28, 40);
        doc.text(block.title.toUpperCase(), MARGIN_X_MM, y + 3.5);
        y += 5;
        doc.setDrawColor(215, 215, 215);
        doc.setLineWidth(0.25);
        doc.line(MARGIN_X_MM, y, A4_WIDTH_MM - MARGIN_X_MM, y);
        y += 2.5;
      } else if (block.kind === 'paragraph') {
        doc.setFont(fontFamily, 'normal');
        doc.setFontSize(9.8);
        doc.setTextColor(40, 40, 40);
        block.lines.forEach((line) => {
          if (line) doc.text(line, MARGIN_X_MM, y + 3.5);
          y += LINE_HEIGHT_BODY;
        });
        y += 3;
      } else if (block.kind === 'experience-item') {
        doc.setFont(fontFamily, 'bold');
        doc.setFontSize(10.5);
        doc.setTextColor(22, 22, 22);
        doc.text(block.jobTitle, MARGIN_X_MM, y + 3.8);

        if (block.dateRange) {
          doc.setFont(fontFamily, 'normal');
          doc.setFontSize(9);
          doc.setTextColor(100, 100, 100);
          doc.text(block.dateRange, A4_WIDTH_MM - MARGIN_X_MM, y + 3.8, { align: 'right' });
        }
        y += 5;

        if (block.employer || block.location) {
          doc.setFont(fontFamily, 'italic');
          doc.setFontSize(9.5);
          doc.setTextColor(75, 75, 75);
          const sub = [block.employer, block.location].filter(Boolean).join(' · ');
          doc.text(sub, MARGIN_X_MM, y + 3.4);
          y += 4.6;
        }

        if (block.descriptionLines.length > 0) {
          doc.setFont(fontFamily, 'normal');
          doc.setFontSize(9.4);
          doc.setTextColor(50, 50, 50);
          block.descriptionLines.forEach((line) => {
            if (line) doc.text(line, MARGIN_X_MM, y + 3.4);
            y += LINE_HEIGHT_SUB;
          });
          y += 1.2;
        }

        block.bullets.forEach((bLines) => {
          doc.setFont(fontFamily, 'normal');
          doc.setFontSize(9.4);
          doc.setTextColor(40, 40, 40);
          doc.text('•', MARGIN_X_MM + 1.5, y + 3.4);
          bLines.forEach((line) => {
            if (line) doc.text(line, MARGIN_X_MM + 5.5, y + 3.4);
            y += LINE_HEIGHT_SUB;
          });
          y += 0.8;
        });

        y += 3;
      } else if (block.kind === 'education-item') {
        doc.setFont(fontFamily, 'bold');
        doc.setFontSize(10.2);
        doc.setTextColor(22, 22, 22);
        doc.text(block.degree, MARGIN_X_MM, y + 3.8);

        if (block.dateRange) {
          doc.setFont(fontFamily, 'normal');
          doc.setFontSize(9);
          doc.setTextColor(100, 100, 100);
          doc.text(block.dateRange, A4_WIDTH_MM - MARGIN_X_MM, y + 3.8, { align: 'right' });
        }
        y += 5;

        if (block.institution || block.location) {
          doc.setFont(fontFamily, 'italic');
          doc.setFontSize(9.5);
          doc.setTextColor(75, 75, 75);
          const sub = [block.institution, block.location].filter(Boolean).join(' · ');
          doc.text(sub, MARGIN_X_MM, y + 3.4);
          y += 4.6;
        }

        if (block.detailLines.length > 0) {
          doc.setFont(fontFamily, 'normal');
          doc.setFontSize(9.4);
          doc.setTextColor(50, 50, 50);
          block.detailLines.forEach((line) => {
            if (line) doc.text(line, MARGIN_X_MM, y + 3.4);
            y += LINE_HEIGHT_SUB;
          });
          y += 1;
        }

        y += 2.5;
      } else if (block.kind === 'highlight-achievement') {
        doc.setFont(fontFamily, 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(35, 35, 35);
        doc.text('•', MARGIN_X_MM + 1.5, y + 3.4);
        block.lines.forEach((line) => {
          if (line) doc.text(line, MARGIN_X_MM + 5.5, y + 3.4);
          y += LINE_HEIGHT_SUB;
        });
        y += 1.5;
      } else if (block.kind === 'skills-group') {
        doc.setFont(fontFamily, 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(40, 40, 40);
        block.lines.forEach((line) => {
          if (line) doc.text(line, MARGIN_X_MM, y + 3.4);
          y += LINE_HEIGHT_SUB;
        });
        y += 2;
      } else if (block.kind === 'project-item') {
        doc.setFont(fontFamily, 'bold');
        doc.setFontSize(10.2);
        doc.setTextColor(22, 22, 22);
        doc.text(block.name, MARGIN_X_MM, y + 3.8);

        if (block.dateRange) {
          doc.setFont(fontFamily, 'normal');
          doc.setFontSize(9);
          doc.setTextColor(100, 100, 100);
          doc.text(block.dateRange, A4_WIDTH_MM - MARGIN_X_MM, y + 3.8, { align: 'right' });
        }
        y += 5;

        if (block.roleLabel || block.link) {
          doc.setFont(fontFamily, 'italic');
          doc.setFontSize(9.2);
          doc.setTextColor(75, 75, 75);
          const sub = [block.roleLabel, block.link].filter(Boolean).join(' · ');
          doc.text(sub, MARGIN_X_MM, y + 3.4);
          y += 4.4;
        }

        if (block.relatedRolesText) {
          doc.setFont(fontFamily, 'bold');
          doc.setFontSize(8.8);
          doc.setTextColor(110, 110, 110);
          doc.text(block.relatedRolesText, MARGIN_X_MM, y + 3.2);
          y += 4.4;
        }

        if (block.descriptionLines.length > 0) {
          doc.setFont(fontFamily, 'normal');
          doc.setFontSize(9.4);
          doc.setTextColor(50, 50, 50);
          block.descriptionLines.forEach((line) => {
            if (line) doc.text(line, MARGIN_X_MM, y + 3.4);
            y += LINE_HEIGHT_SUB;
          });
          y += 1.2;
        }

        block.bullets.forEach((bLines) => {
          doc.setFont(fontFamily, 'normal');
          doc.setFontSize(9.4);
          doc.setTextColor(40, 40, 40);
          doc.text('•', MARGIN_X_MM + 1.5, y + 3.4);
          bLines.forEach((line) => {
            if (line) doc.text(line, MARGIN_X_MM + 5.5, y + 3.4);
            y += LINE_HEIGHT_SUB;
          });
          y += 0.8;
        });

        y += 3;
      } else if (block.kind === 'custom-item') {
        doc.setFont(fontFamily, 'bold');
        doc.setFontSize(10.2);
        doc.setTextColor(22, 22, 22);
        doc.text(block.title, MARGIN_X_MM, y + 3.8);

        if (block.date) {
          doc.setFont(fontFamily, 'normal');
          doc.setFontSize(9);
          doc.setTextColor(100, 100, 100);
          doc.text(block.date, A4_WIDTH_MM - MARGIN_X_MM, y + 3.8, { align: 'right' });
        }
        y += 5;

        if (block.subtitle) {
          doc.setFont(fontFamily, 'italic');
          doc.setFontSize(9.2);
          doc.setTextColor(75, 75, 75);
          doc.text(block.subtitle, MARGIN_X_MM, y + 3.4);
          y += 4.4;
        }

        if (block.descriptionLines.length > 0) {
          doc.setFont(fontFamily, 'normal');
          doc.setFontSize(9.4);
          doc.setTextColor(50, 50, 50);
          block.descriptionLines.forEach((line) => {
            if (line) doc.text(line, MARGIN_X_MM, y + 3.4);
            y += LINE_HEIGHT_SUB;
          });
          y += 1;
        }
        y += 2.5;
      }
    });
  });

  const safeName = (fileNameBase || cv.header?.fullName || 'CV')
    .replace(/[^a-zA-Z0-9_\-\s]/g, '')
    .trim()
    .replace(/\s+/g, '_');
  doc.save(`${safeName || 'CV'}.pdf`);
}
