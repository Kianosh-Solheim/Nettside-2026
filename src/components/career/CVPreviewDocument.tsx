import React, { useMemo } from 'react';
import { Download, FileText } from 'lucide-react';
import {
  buildPaginatedCV,
  exportCVToPdf,
  RenderCVSource,
  CVBlock,
} from '../../utils/cvPdfExport';

interface CVPreviewDocumentProps {
  cv: RenderCVSource;
  exportFileName?: string;
  compact?: boolean;
  showToolbar?: boolean;
  snapshotDateLabel?: string;
}

export const CVPreviewDocument: React.FC<CVPreviewDocumentProps> = ({
  cv,
  exportFileName,
  compact = false,
  showToolbar = true,
  snapshotDateLabel,
}) => {
  const paginated = useMemo(() => buildPaginatedCV(cv), [cv]);
  const isSerif = cv.layout === 'chronological';

  const renderBlock = (block: CVBlock, idx: number) => {
    switch (block.kind) {
      case 'header':
        return (
          <header key={idx} className="pb-3.5 mb-3 border-b-2 border-[#1e1e1e]">
            <h1
              className={`text-[21px] sm:text-[23px] font-bold tracking-tight text-[#141414] leading-tight ${
                isSerif ? 'font-serif' : 'font-sans'
              }`}
            >
              {block.fullName}
            </h1>
            {block.headline && (
              <p className="text-[11.5px] text-[#4b5563] mt-1 leading-snug">
                {block.headline}
              </p>
            )}
            {block.contactParts.length > 0 && (
              <p className="text-[10px] text-[#52525b] mt-1.5 leading-snug">
                {block.contactParts.join('  |  ')}
              </p>
            )}
          </header>
        );

      case 'section-heading':
        return (
          <div key={idx} className="mt-3 mb-2">
            <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#b41c28] pb-1 border-b border-[#d4d4d8]">
              {block.title}
            </h2>
          </div>
        );

      case 'paragraph':
        return (
          <div key={idx} className="mb-3 space-y-1">
            {block.lines.map((line, i) => (
              <p key={i} className="text-[10.5px] leading-[1.48] text-[#27272a]">
                {line || '\u00A0'}
              </p>
            ))}
          </div>
        );

      case 'experience-item':
        return (
          <div key={idx} className="mb-3.5">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-[11.5px] font-bold text-[#141414]">
                {block.jobTitle}
              </h3>
              {block.dateRange && (
                <span className="text-[9.8px] text-[#52525b] whitespace-nowrap shrink-0 tabular-nums">
                  {block.dateRange}
                </span>
              )}
            </div>
            {(block.employer || block.location) && (
              <p className="text-[10.2px] italic text-[#52525b] mt-0.5">
                {[block.employer, block.location].filter(Boolean).join(' · ')}
              </p>
            )}
            {block.descriptionLines.length > 0 && (
              <p className="text-[10px] leading-[1.45] text-[#3f3f46] mt-1">
                {block.descriptionLines.join(' ')}
              </p>
            )}
            {block.bullets.length > 0 && (
              <ul className="mt-1.5 space-y-1 pl-3.5">
                {block.bullets.map((bLines, bIdx) => (
                  <li
                    key={bIdx}
                    className="text-[10px] leading-[1.42] text-[#27272a] list-disc"
                  >
                    {bLines.join(' ')}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );

      case 'education-item':
        return (
          <div key={idx} className="mb-3">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-[11px] font-bold text-[#141414]">
                {block.degree}
              </h3>
              {block.dateRange && (
                <span className="text-[9.8px] text-[#52525b] whitespace-nowrap shrink-0 tabular-nums">
                  {block.dateRange}
                </span>
              )}
            </div>
            {(block.institution || block.location) && (
              <p className="text-[10.2px] italic text-[#52525b] mt-0.5">
                {[block.institution, block.location].filter(Boolean).join(' · ')}
              </p>
            )}
            {block.detailLines.length > 0 && (
              <p className="text-[10px] leading-[1.45] text-[#3f3f46] mt-1">
                {block.detailLines.join(' ')}
              </p>
            )}
          </div>
        );

      case 'highlight-achievement':
        return (
          <ul key={idx} className="pl-3.5 mb-1.5">
            <li className="text-[10px] leading-[1.44] text-[#27272a] list-disc">
              {block.lines.join(' ')}
            </li>
          </ul>
        );

      case 'skills-group':
        return (
          <p key={idx} className="text-[10px] leading-[1.46] text-[#27272a] mb-1.5">
            {block.category ? (
              <>
                <span className="font-bold text-[#141414]">{block.category}: </span>
                <span>
                  {block.lines
                    .join(' ')
                    .replace(new RegExp(`^${block.category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:\\s*`), '')}
                </span>
              </>
            ) : (
              block.lines.join(' ')
            )}
          </p>
        );

      case 'project-item':
        return (
          <div key={idx} className="mb-3.5">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-[11px] font-bold text-[#141414]">{block.name}</h3>
              {block.dateRange && (
                <span className="text-[9.8px] text-[#52525b] whitespace-nowrap shrink-0 tabular-nums">
                  {block.dateRange}
                </span>
              )}
            </div>
            {(block.roleLabel || block.link) && (
              <p className="text-[10px] italic text-[#52525b] mt-0.5">
                {[block.roleLabel, block.link].filter(Boolean).join(' · ')}
              </p>
            )}
            {block.relatedRolesText && (
              <p className="text-[9.5px] font-semibold text-[#52525b] mt-0.5">
                {block.relatedRolesText}
              </p>
            )}
            {block.descriptionLines.length > 0 && (
              <p className="text-[10px] leading-[1.45] text-[#3f3f46] mt-1">
                {block.descriptionLines.join(' ')}
              </p>
            )}
            {block.bullets.length > 0 && (
              <ul className="mt-1.5 space-y-1 pl-3.5">
                {block.bullets.map((bLines, bIdx) => (
                  <li
                    key={bIdx}
                    className="text-[10px] leading-[1.42] text-[#27272a] list-disc"
                  >
                    {bLines.join(' ')}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );

      case 'custom-item':
        return (
          <div key={idx} className="mb-3">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-[11px] font-bold text-[#141414]">{block.title}</h3>
              {block.date && (
                <span className="text-[9.8px] text-[#52525b] whitespace-nowrap shrink-0 tabular-nums">
                  {block.date}
                </span>
              )}
            </div>
            {block.subtitle && (
              <p className="text-[10px] italic text-[#52525b] mt-0.5">{block.subtitle}</p>
            )}
            {block.descriptionLines.length > 0 && (
              <p className="text-[10px] leading-[1.45] text-[#3f3f46] mt-1">
                {block.descriptionLines.join(' ')}
              </p>
            )}
          </div>
        );
    }
  };

  return (
    <div className="space-y-4">
      {showToolbar && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-paper border border-ink/10">
          <div className="flex flex-wrap items-center gap-3 text-xs text-ink/70">
            <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
              <FileText size={14} className="text-accent" />
              A4 Live Preview ({paginated.pages.length} {paginated.pages.length === 1 ? 'page' : 'pages'})
            </span>
            {snapshotDateLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-ink/60 tabular-nums">{snapshotDateLabel}</span>
              </>
            )}
            {paginated.omittedEmptySections.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-ink/50">
                  Empty omitted: {paginated.omittedEmptySections.join(', ')}
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => exportCVToPdf(cv, exportFileName)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-accent text-white text-xs font-semibold hover:bg-accent/90 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download size={14} />
            Export PDF (Selectable Text)
          </button>
        </div>
      )}

      <div className={`space-y-6 ${compact ? 'max-h-[65vh] overflow-y-auto pr-1 custom-scrollbar' : ''}`}>
        {paginated.pages.map((page, pageIdx) => (
          <div key={page.pageNumber} className="space-y-2">
            {pageIdx > 0 && (
              <div className="flex items-center gap-3 py-1">
                <div className="h-px flex-1 border-t border-dashed border-ink/20" />
                <span className="text-[11px] font-medium text-ink/50 tabular-nums">
                  Page Break · Page {page.pageNumber} of {paginated.pages.length}
                </span>
                <div className="h-px flex-1 border-t border-dashed border-ink/20" />
              </div>
            )}

            <div
              className="mx-auto w-full max-w-[794px] bg-white text-[#141414] shadow-lg border border-black/10 rounded-sm overflow-hidden"
              style={{
                aspectRatio: '210 / 297',
                padding: '6% 7.5%',
                fontFamily: isSerif
                  ? '"Cormorant Garamond", Georgia, serif'
                  : '"Montserrat", system-ui, sans-serif',
              }}
            >
              <div className="h-full flex flex-col">
                <div className="flex-1">
                  {page.blocks.map((block, bIdx) => renderBlock(block, bIdx))}
                </div>
                <div className="pt-2 text-right text-[9px] text-[#a1a1aa] tabular-nums">
                  Page {page.pageNumber} / {paginated.pages.length}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
