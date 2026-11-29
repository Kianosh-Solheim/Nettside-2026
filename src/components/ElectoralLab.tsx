import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Plus,
  Trash2,
  Copy,
  Check,
  Download,
  RotateCcw,
  Scale,
  Users,
  GitMerge,
  BarChart3,
  ShieldAlert,
  ArrowLeftRight,
  Info,
} from 'lucide-react';
import {
  ALLOCATION_METHODS,
  AllocationMethod,
  ELECTORAL_PRESETS,
  PARTY_COLOR_PALETTE,
  PartyAllocationResult,
  PartyInput,
  allocateSeats,
  compareAllMethods,
  evaluateCoalition,
  findMinimalWinningCoalitions,
} from '../utils/electoralMath';

const STORAGE_KEY_ELECTORAL_LAB = 'kfs_electoral_lab_v1';

type LabTab = 'allocation' | 'compare' | 'coalitions';
type MajorityMode = 'simple' | 'three-fifths' | 'two-thirds' | 'custom';
type CoalitionFilter = 'all' | 'connected' | 'narrowest';

interface SavedLabState {
  parties: PartyInput[];
  districtMagnitude: number;
  thresholdPct: number;
  method: AllocationMethod;
  directSeatMode: boolean;
  directSeats: Record<string, number>;
  selectedCoalitionIds: string[];
  majorityMode: MajorityMode;
  customMajoritySeats: number;
}

function loadSavedState(): SavedLabState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ELECTORAL_LAB);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed?.parties) || parsed.parties.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

interface HemicycleProps {
  parties: PartyAllocationResult[];
  totalSeats: number;
  coalitionIds: Set<string>;
  thresholdSeats: number;
  hasActiveCoalition: boolean;
}

const ParliamentHemicycle: React.FC<HemicycleProps> = ({
  parties,
  totalSeats,
  coalitionIds,
  thresholdSeats,
  hasActiveCoalition,
}) => {
  const [hoveredPartyId, setHoveredPartyId] = useState<string | null>(null);

  const seatedSorted = useMemo(
    () =>
      [...parties]
        .filter((p) => p.seats > 0)
        .sort((a, b) => a.ideology - b.ideology || b.seats - a.seats),
    [parties]
  );

  // Order visual seats: active coalition grouped cleanly on the left if inspecting a coalition?
  // Comparative politics convention: arrange parties strictly Left -> Right on the hemicycle,
  // and highlight the selected coalition members (dimming opposition) so both ideology and gap show!
  const seatDots = useMemo(() => {
    const M = Math.max(1, totalSeats);
    const visualCap = M > 750 ? 750 : M;
    const scaleFactor = visualCap / M;

    // Allocate visual dots proportionally if M > 750 so SVG stays crisp
    const visualCounts = seatedSorted.map((p) => Math.round(p.seats * scaleFactor));
    let countDiff = visualCap - visualCounts.reduce((a, b) => a + b, 0);
    let idx = 0;
    while (countDiff !== 0 && visualCounts.length > 0) {
      const target = idx % visualCounts.length;
      if (countDiff > 0) {
        visualCounts[target] += 1;
        countDiff--;
      } else if (visualCounts[target] > 1) {
        visualCounts[target] -= 1;
        countDiff++;
      }
      idx++;
      if (idx > 5000) break;
    }

    const totalDots = visualCounts.reduce((a, b) => a + b, 0);
    if (totalDots === 0) return { dots: [], dotRadius: 5 };

    const rows = Math.max(2, Math.min(9, Math.round(Math.sqrt(totalDots) * 0.48)));
    const innerR = 72;
    const outerR = 166;
    const rowRadii: number[] = [];
    for (let r = 0; r < rows; r++) {
      rowRadii.push(rows === 1 ? (innerR + outerR) / 2 : innerR + (r / (rows - 1)) * (outerR - innerR));
    }

    const radiusSum = rowRadii.reduce((a, b) => a + b, 0);
    const seatsPerRow = rowRadii.map((r) => Math.max(1, Math.round((r / radiusSum) * totalDots)));
    let rowDiff = totalDots - seatsPerRow.reduce((a, b) => a + b, 0);
    let ri = rows - 1;
    while (rowDiff !== 0) {
      const rIdx = ((ri % rows) + rows) % rows;
      if (rowDiff > 0) {
        seatsPerRow[rIdx]++;
        rowDiff--;
      } else if (seatsPerRow[rIdx] > 1) {
        seatsPerRow[rIdx]--;
        rowDiff++;
      }
      ri--;
    }

    const coords: Array<{ x: number; y: number; angle: number }> = [];
    const cx = 210;
    const cy = 190;

    for (let r = 0; r < rows; r++) {
      const count = seatsPerRow[r];
      const rad = rowRadii[r];
      for (let k = 0; k < count; k++) {
        // Angle sweeps from PI (left) to 0 (right)
        const angle = count === 1 ? Math.PI / 2 : Math.PI - (k / (count - 1)) * Math.PI;
        coords.push({
          x: cx + rad * Math.cos(angle),
          y: cy - rad * Math.sin(angle),
          angle,
        });
      }
    }

    // Sort dots left-to-right by angle descending (PI -> 0), tie-broken inner-to-outer
    coords.sort((a, b) => b.angle - a.angle);

    const flatPartyList: PartyAllocationResult[] = [];
    seatedSorted.forEach((p, i) => {
      for (let c = 0; c < visualCounts[i]; c++) {
        flatPartyList.push(p);
      }
    });

    const dotRadius =
      totalDots <= 20 ? 8.5 : totalDots <= 60 ? 6.2 : totalDots <= 180 ? 4.4 : totalDots <= 360 ? 3.2 : 2.3;

    const dots = coords.map((pt, i) => ({
      ...pt,
      party: flatPartyList[i] || seatedSorted[seatedSorted.length - 1],
    }));

    return { dots, dotRadius };
  }, [seatedSorted, totalSeats]);

  const hoveredParty = useMemo(
    () => seatedSorted.find((p) => p.id === hoveredPartyId) || null,
    [seatedSorted, hoveredPartyId]
  );

  // Threshold arc line
  const thresholdAngle =
    totalSeats > 0 ? Math.PI * (1 - Math.min(1, thresholdSeats / totalSeats)) : Math.PI / 2;
  const cx = 210;
  const cy = 190;
  const tx1 = cx + 62 * Math.cos(thresholdAngle);
  const ty1 = cy - 62 * Math.sin(thresholdAngle);
  const tx2 = cx + 178 * Math.cos(thresholdAngle);
  const ty2 = cy - 178 * Math.sin(thresholdAngle);

  const coalitionSeats = useMemo(
    () => seatedSorted.filter((p) => coalitionIds.has(p.id)).reduce((s, p) => s + p.seats, 0),
    [seatedSorted, coalitionIds]
  );

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-full max-w-[460px]">
        <svg viewBox="0 0 420 212" className="w-full h-auto overflow-visible" role="img" aria-label="Parliament seat distribution hemicycle">
          {/* Subtle inner chamber guide arc */}
          <path
            d="M 148 190 A 62 62 0 0 1 272 190"
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.1"
            strokeWidth="1"
          />

          {/* Threshold reference line */}
          <line
            x1={tx1}
            y1={ty1}
            x2={tx2}
            y2={ty2}
            stroke="currentColor"
            strokeOpacity="0.35"
            strokeWidth="1.25"
            strokeDasharray="3 3"
          />
          <text
            x={tx2}
            y={Math.max(12, ty2 - 5)}
            textAnchor={thresholdAngle > Math.PI * 0.65 ? 'end' : thresholdAngle < Math.PI * 0.35 ? 'start' : 'middle'}
            className="fill-ink/55 text-[9px] font-mono tabular-nums"
          >
            {thresholdSeats} target
          </text>

          {/* Seat dots */}
          {seatDots.dots.map((dot, idx) => {
            const inCoalition = coalitionIds.has(dot.party.id);
            const isHovered = hoveredPartyId === dot.party.id;
            const dimmed =
              (hoveredPartyId !== null && !isHovered) ||
              (hoveredPartyId === null && hasActiveCoalition && !inCoalition);

            return (
              <circle
                key={idx}
                cx={dot.x}
                cy={dot.y}
                r={isHovered ? seatDots.dotRadius * 1.28 : seatDots.dotRadius}
                fill={dot.party.color}
                fillOpacity={dimmed ? 0.2 : 0.96}
                stroke={inCoalition && hasActiveCoalition ? 'rgb(var(--ink-rgb))' : 'transparent'}
                strokeOpacity={inCoalition && hasActiveCoalition ? 0.45 : 0}
                strokeWidth={seatDots.dotRadius > 4 ? 1 : 0.6}
                className="transition-opacity duration-150 cursor-pointer"
                onMouseEnter={() => setHoveredPartyId(dot.party.id)}
                onMouseLeave={() => setHoveredPartyId(null)}
              />
            );
          })}

          {/* Center Chamber Readout */}
          <text
            x={cx}
            y={158}
            textAnchor="middle"
            className="fill-ink font-serif text-[28px] font-semibold tabular-nums"
          >
            {hoveredParty ? hoveredParty.seats : hasActiveCoalition ? coalitionSeats : totalSeats}
          </text>
          <text
            x={cx}
            y={175}
            textAnchor="middle"
            className="fill-ink/60 text-[10px] font-mono tabular-nums"
          >
            {hoveredParty
              ? `${hoveredParty.shortName} · ${hoveredParty.seatShare.toFixed(1)}% seats · LR ${hoveredParty.ideology.toFixed(1)}`
              : hasActiveCoalition
              ? `of ${totalSeats} seats (${((coalitionSeats / Math.max(1, totalSeats)) * 100).toFixed(1)}%)`
              : `total seats · Left to Right`}
          </text>
        </svg>
      </div>

      {/* Interactive Left-to-Right Party Legend */}
      {seatedSorted.length > 0 && (
        <div className="w-full flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 pt-2 border-t border-ink/10 text-xs">
          {seatedSorted.map((p) => {
            const inCoalition = coalitionIds.has(p.id);
            return (
              <button
                key={p.id}
                type="button"
                onMouseEnter={() => setHoveredPartyId(p.id)}
                onMouseLeave={() => setHoveredPartyId(null)}
                className={`inline-flex items-center gap-1.5 py-1 transition-opacity cursor-pointer whitespace-nowrap shrink-0 ${
                  hasActiveCoalition && !inCoalition ? 'opacity-40 hover:opacity-85' : 'opacity-100'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: p.color }}
                />
                <span className="font-semibold text-ink">{p.shortName}</span>
                <span className="font-mono tabular-nums text-ink/65">{p.seats}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default function ElectoralLab() {
  const initialSaved = useMemo(() => loadSavedState(), []);
  const defaultPreset = ELECTORAL_PRESETS[0];

  const [parties, setParties] = useState<PartyInput[]>(
    initialSaved?.parties ?? defaultPreset.parties
  );
  const [districtMagnitude, setDistrictMagnitude] = useState<number>(
    initialSaved?.districtMagnitude ?? defaultPreset.districtMagnitude
  );
  const [thresholdPct, setThresholdPct] = useState<number>(
    initialSaved?.thresholdPct ?? defaultPreset.thresholdPct
  );
  const [method, setMethod] = useState<AllocationMethod>(
    initialSaved?.method ?? defaultPreset.method
  );
  const [directSeatMode, setDirectSeatMode] = useState<boolean>(
    initialSaved?.directSeatMode ?? false
  );
  const [directSeats, setDirectSeats] = useState<Record<string, number>>(
    initialSaved?.directSeats ?? {}
  );
  const [selectedCoalitionIds, setSelectedCoalitionIds] = useState<string[]>(
    initialSaved?.selectedCoalitionIds ?? ['ap', 'sp', 'sv']
  );
  const [majorityMode, setMajorityMode] = useState<MajorityMode>(
    initialSaved?.majorityMode ?? 'simple'
  );
  const [customMajoritySeats, setCustomMajoritySeats] = useState<number>(
    initialSaved?.customMajoritySeats ?? 85
  );

  const [activeTab, setActiveTab] = useState<LabTab>('allocation');
  const [coalitionFilter, setCoalitionFilter] = useState<CoalitionFilter>('all');
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);

  // Persist locally
  useEffect(() => {
    try {
      const payload: SavedLabState = {
        parties,
        districtMagnitude,
        thresholdPct,
        method,
        directSeatMode,
        directSeats,
        selectedCoalitionIds,
        majorityMode,
        customMajoritySeats,
      };
      localStorage.setItem(STORAGE_KEY_ELECTORAL_LAB, JSON.stringify(payload));
    } catch {
      // ignore storage quota failures
    }
  }, [
    parties,
    districtMagnitude,
    thresholdPct,
    method,
    directSeatMode,
    directSeats,
    selectedCoalitionIds,
    majorityMode,
    customMajoritySeats,
  ]);

  // Core electoral computation
  const computedResult = useMemo(
    () => allocateSeats(parties, districtMagnitude, method, thresholdPct),
    [parties, districtMagnitude, method, thresholdPct]
  );

  // Active parliament (either computed by formula or direct seat entry)
  const activeParliament = useMemo(() => {
    if (!directSeatMode) return computedResult;

    const directAllocations: PartyAllocationResult[] = computedResult.allocations.map((a) => ({
      ...a,
      seats: Math.max(0, Math.round(directSeats[a.id] ?? a.seats)),
    }));
    const totalSeatsDirect = Math.max(
      1,
      directAllocations.reduce((sum, a) => sum + a.seats, 0)
    );

    let sumSqDiff = 0;
    let sumAbsDiff = 0;
    let sumVotePropSq = 0;
    let sumSeatPropSq = 0;
    let wastedVotesPct = 0;
    let largestSeatSharePct = 0;

    const finalAllocations = directAllocations.map((a) => {
      const seatShare = (a.seats / totalSeatsDirect) * 100;
      const diff = a.voteShare - seatShare;
      sumSqDiff += diff * diff;
      sumAbsDiff += Math.abs(diff);
      sumVotePropSq += Math.pow(a.voteShare / 100, 2);
      sumSeatPropSq += Math.pow(seatShare / 100, 2);
      if (a.seats === 0) wastedVotesPct += a.voteShare;
      if (seatShare > largestSeatSharePct) largestSeatSharePct = seatShare;

      return {
        ...a,
        seatShare,
        advantageRatio: a.voteShare > 0 ? seatShare / a.voteShare : 0,
        differencePp: seatShare - a.voteShare,
      };
    });

    return {
      allocations: finalAllocations,
      indices: {
        totalVotes: computedResult.indices.totalVotes,
        totalSeats: totalSeatsDirect,
        gallagher: Math.sqrt(0.5 * sumSqDiff),
        loosemoreHanby: 0.5 * sumAbsDiff,
        enpVotes: sumVotePropSq > 0 ? 1 / sumVotePropSq : 0,
        enpSeats: sumSeatPropSq > 0 ? 1 / sumSeatPropSq : 0,
        wastedVotesPct,
        largestSeatSharePct,
      },
    };
  }, [directSeatMode, directSeats, computedResult]);

  const effectiveTotalSeats = activeParliament.indices.totalSeats;

  const thresholdSeats = useMemo(() => {
    if (majorityMode === 'simple') return Math.floor(effectiveTotalSeats / 2) + 1;
    if (majorityMode === 'three-fifths') return Math.ceil((effectiveTotalSeats * 3) / 5);
    if (majorityMode === 'two-thirds') return Math.ceil((effectiveTotalSeats * 2) / 3);
    return Math.max(1, Math.min(effectiveTotalSeats, Math.round(customMajoritySeats || 1)));
  }, [majorityMode, effectiveTotalSeats, customMajoritySeats]);

  const allMethodsSummary = useMemo(
    () => compareAllMethods(parties, districtMagnitude, thresholdPct),
    [parties, districtMagnitude, thresholdPct]
  );

  // Coalition evaluation for current selection
  const selectedCoalitionSet = useMemo(() => new Set(selectedCoalitionIds), [selectedCoalitionIds]);

  const activeCoalitionEval = useMemo(
    () =>
      evaluateCoalition(
        selectedCoalitionIds,
        activeParliament.allocations,
        effectiveTotalSeats,
        thresholdSeats
      ),
    [selectedCoalitionIds, activeParliament.allocations, effectiveTotalSeats, thresholdSeats]
  );

  // Enumerate minimal winning coalitions
  const mwcResult = useMemo(
    () =>
      findMinimalWinningCoalitions(
        activeParliament.allocations,
        effectiveTotalSeats,
        thresholdSeats
      ),
    [activeParliament.allocations, effectiveTotalSeats, thresholdSeats]
  );

  const filteredCoalitions = useMemo(() => {
    const list = mwcResult.coalitions;
    if (coalitionFilter === 'connected') {
      return list.filter((c) => c.isConnected);
    }
    if (coalitionFilter === 'narrowest') {
      return [...list].sort((a, b) => a.ideologicalRange - b.ideologicalRange || a.parties.length - b.parties.length);
    }
    return list;
  }, [mwcResult.coalitions, coalitionFilter]);

  const connectedCount = useMemo(
    () => mwcResult.coalitions.filter((c) => c.isConnected).length,
    [mwcResult.coalitions]
  );

  const activeMethodMeta = useMemo(
    () => ALLOCATION_METHODS.find((m) => m.id === method) ?? ALLOCATION_METHODS[0],
    [method]
  );

  // Handlers
  const applyPreset = useCallback((presetId: string) => {
    const found = ELECTORAL_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setParties(found.parties.map((p) => ({ ...p })));
    setDistrictMagnitude(found.districtMagnitude);
    setThresholdPct(found.thresholdPct);
    setMethod(found.method);
    setDirectSeatMode(false);
    setDirectSeats({});
    // Pick top 2-3 left or center-right coalition or top parties for immediate visual preview
    const topIds = [...found.parties]
      .sort((a, b) => b.votes - a.votes)
      .slice(0, 2)
      .map((p) => p.id);
    setSelectedCoalitionIds(topIds);
  }, []);

  const handleUpdateParty = useCallback(
    (id: string, patch: Partial<PartyInput>) => {
      setParties((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
    },
    []
  );

  const handleAddParty = useCallback(() => {
    const idx = parties.length;
    const letter = String.fromCharCode(65 + (idx % 26));
    const newId = `party_${Date.now()}_${idx}`;
    const newParty: PartyInput = {
      id: newId,
      name: `New Party ${letter}`,
      shortName: `P${idx + 1}`,
      votes: 5.0,
      ideology: 5.0,
      color: PARTY_COLOR_PALETTE[idx % PARTY_COLOR_PALETTE.length],
    };
    setParties((prev) => [...prev, newParty]);
  }, [parties.length]);

  const handleRemoveParty = useCallback((id: string) => {
    setParties((prev) => (prev.length <= 1 ? prev : prev.filter((p) => p.id !== id)));
    setSelectedCoalitionIds((prev) => prev.filter((pid) => pid !== id));
  }, []);

  const handleNormalizeVotes = useCallback(() => {
    const sum = parties.reduce((acc, p) => acc + Math.max(0, p.votes), 0);
    if (sum <= 0) return;
    setParties((prev) =>
      prev.map((p) => ({
        ...p,
        votes: Number(((Math.max(0, p.votes) / sum) * 100).toFixed(2)),
      }))
    );
  }, [parties]);

  const handleSwitchDirectSeatMode = useCallback(
    (enableDirect: boolean) => {
      if (enableDirect) {
        const snapshot: Record<string, number> = {};
        computedResult.allocations.forEach((a) => {
          snapshot[a.id] = a.seats;
        });
        setDirectSeats(snapshot);
      }
      setDirectSeatMode(enableDirect);
    },
    [computedResult.allocations]
  );

  const handleToggleCoalitionParty = useCallback((id: string) => {
    setSelectedCoalitionIds((prev) =>
      prev.includes(id) ? prev.filter((pid) => pid !== id) : [...prev, id]
    );
  }, []);

  const handleCopyMarkdown = useCallback(() => {
    const lines = [
      `### Electoral Allocation (${directSeatMode ? 'Direct Seats' : activeMethodMeta.label}, M = ${effectiveTotalSeats}, Threshold = ${thresholdPct}%)`,
      '',
      '| Party | Votes (%) | Seats | Seat Share (%) | Diff (pp) | LR (0–10) |',
      '| :--- | ---: | ---: | ---: | ---: | ---: |',
      ...activeParliament.allocations.map(
        (a) =>
          `| ${a.name} (${a.shortName}) | ${a.voteShare.toFixed(1)}% | ${a.seats} | ${a.seatShare.toFixed(1)}% | ${
            a.differencePp >= 0 ? '+' : ''
          }${a.differencePp.toFixed(1)} | ${a.ideology.toFixed(1)} |`
      ),
      '',
      `- **Gallagher Disproportionality ($LSq$):** ${activeParliament.indices.gallagher.toFixed(2)}`,
      `- **Loosemore-Hanby ($LH$):** ${activeParliament.indices.loosemoreHanby.toFixed(2)}%`,
      `- **Effective Number of Electoral Parties ($ENP_v$):** ${activeParliament.indices.enpVotes.toFixed(2)}`,
      `- **Effective Number of Parliamentary Parties ($ENP_s$):** ${activeParliament.indices.enpSeats.toFixed(2)}`,
    ];

    if (activeCoalitionEval.parties.length > 0) {
      lines.push(
        `- **Selected Coalition (${activeCoalitionEval.parties
          .map((p) => p.shortName)
          .join(' + ')}):** ${activeCoalitionEval.seats}/${effectiveTotalSeats} seats (${activeCoalitionEval.seatPct.toFixed(
          1
        )}%), Ideological Range = ${activeCoalitionEval.ideologicalRange.toFixed(1)}, ${
          activeCoalitionEval.isConnected ? 'Connected' : 'Disconnected'
        }`
      );
    }

    navigator.clipboard?.writeText(lines.join('\n')).then(() => {
      setCopiedMarkdown(true);
      setTimeout(() => setCopiedMarkdown(false), 2000);
    });
  }, [
    directSeatMode,
    activeMethodMeta.label,
    effectiveTotalSeats,
    thresholdPct,
    activeParliament,
    activeCoalitionEval,
  ]);

  const handleDownloadCsv = useCallback(() => {
    const header = [
      'Party',
      'Abbreviation',
      'VotesInput',
      'VoteSharePct',
      'IdeologyLR',
      'ActiveSeats',
      'ActiveSeatPct',
      ...allMethodsSummary.map((m) => `${m.shortLabel} Seats`),
    ];
    const rows = activeParliament.allocations.map((a, idx) => [
      `"${a.name.replace(/"/g, '""')}"`,
      `"${a.shortName.replace(/"/g, '""')}"`,
      a.votes,
      a.voteShare.toFixed(2),
      a.ideology.toFixed(1),
      a.seats,
      a.seatShare.toFixed(2),
      ...allMethodsSummary.map((m) => m.allocations[idx]?.seats ?? 0),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'electoral-allocation-coalitions.csv';
    link.click();
    URL.revokeObjectURL(url);
  }, [activeParliament.allocations, allMethodsSummary]);

  const gallagherRating = useMemo(() => {
    const g = activeParliament.indices.gallagher;
    if (g < 3) return 'Highly proportional';
    if (g < 6) return 'Moderately proportional';
    if (g < 10) return 'Noticeable disproportionality';
    return 'High disproportionality';
  }, [activeParliament.indices.gallagher]);

  const seatedSortedByIdeology = useMemo(
    () =>
      [...activeParliament.allocations]
        .filter((p) => p.seats > 0)
        .sort((a, b) => a.ideology - b.ideology || b.seats - a.seats),
    [activeParliament.allocations]
  );

  return (
    <div className="min-h-screen bg-paper text-ink py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Editorial Header */}
        <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-ink/10">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink/55">
              <span>Comparative Politics Lab</span>
              <span aria-hidden="true">·</span>
              <span>Electoral Systems &amp; Coalition Theory</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-serif font-semibold tracking-tight text-ink text-balance">
              Seat Allocation &amp; Coalition Majority Builder
            </h1>
            <p className="text-sm text-ink/65 leading-relaxed">
              Model vote-to-seat mechanics across highest-average and largest-remainder formulas, inspect disproportionality and party fragmentation, and test minimal winning or ideologically connected coalitions.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-surface border border-ink/10 text-xs font-semibold text-ink hover:border-accent/50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {copiedMarkdown ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
              <span>{copiedMarkdown ? 'Copied Markdown' : 'Copy Markdown'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-surface border border-ink/10 text-xs font-semibold text-ink hover:border-accent/50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download size={14} />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => applyPreset('norway-2021')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-surface border border-ink/10 text-xs font-semibold text-ink/75 hover:text-ink hover:border-ink/25 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw size={14} />
              <span>Reset</span>
            </button>
          </div>
        </header>

        {/* Presets & Formula Control Deck */}
        <section className="bg-surface border border-ink/10 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Presets */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-ink/55 mr-1 whitespace-nowrap">Presets:</span>
              {ELECTORAL_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  title={preset.subtitle}
                  className="px-3 py-1.5 rounded-lg border border-ink/10 bg-paper/70 hover:border-accent/50 text-xs font-medium text-ink transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {preset.name}
                </button>
              ))}
            </div>

            {/* Mode Switch: Formula vs Direct Seat Entry */}
            <div className="flex items-center gap-1 p-1 rounded-xl bg-paper border border-ink/10 self-start lg:self-auto shrink-0">
              <button
                type="button"
                onClick={() => handleSwitchDirectSeatMode(false)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  !directSeatMode ? 'bg-surface text-ink shadow-sm' : 'text-ink/60 hover:text-ink'
                }`}
              >
                Allocate from Votes
              </button>
              <button
                type="button"
                onClick={() => handleSwitchDirectSeatMode(true)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  directSeatMode ? 'bg-surface text-ink shadow-sm' : 'text-ink/60 hover:text-ink'
                }`}
              >
                Enter Seats Directly
              </button>
            </div>
          </div>

          {!directSeatMode && (
            <div className="pt-4 border-t border-ink/10 grid grid-cols-1 xl:grid-cols-12 gap-4 items-center">
              {/* Allocation Formula Segmented Selector */}
              <div className="xl:col-span-8 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-paper border border-ink/10">
                  {ALLOCATION_METHODS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMethod(m.id)}
                      className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        method === m.id
                          ? 'bg-accent text-white'
                          : 'text-ink/70 hover:text-ink hover:bg-surface/60'
                      }`}
                    >
                      {m.shortLabel}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-ink/55 flex items-center gap-1.5 pl-1">
                  <Info size={13} className="shrink-0 text-ink/45" />
                  <span>{activeMethodMeta.formulaNote}</span>
                </p>
              </div>

              {/* District Magnitude & Threshold */}
              <div className="xl:col-span-4 grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="block text-[11px] font-semibold text-ink/60">
                    District Size (Seats M)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={2000}
                    value={districtMagnitude}
                    onChange={(e) =>
                      setDistrictMagnitude(Math.max(1, Math.min(2000, Number(e.target.value) || 1)))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-paper border border-ink/15 text-sm font-mono tabular-nums text-ink focus:outline-none focus:border-accent"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="block text-[11px] font-semibold text-ink/60">
                    Threshold (%)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step={0.5}
                    value={thresholdPct}
                    onChange={(e) =>
                      setThresholdPct(Math.max(0, Math.min(50, Number(e.target.value) || 0)))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-paper border border-ink/15 text-sm font-mono tabular-nums text-ink focus:outline-none focus:border-accent"
                  />
                </label>
              </div>
            </div>
          )}
        </section>

        {/* 4-Card Analytical KPI Strip */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-surface border border-ink/10 rounded-2xl p-4 space-y-1">
            <div className="text-xs font-medium text-ink/55">Gallagher Disproportionality (LSq)</div>
            <div className="text-2xl font-serif font-semibold tabular-nums text-ink">
              {activeParliament.indices.gallagher.toFixed(2)}
            </div>
            <div className="text-xs text-ink/60 flex items-center gap-1.5 tabular-nums">
              <span>{gallagherRating}</span>
              <span aria-hidden="true">·</span>
              <span>LH {activeParliament.indices.loosemoreHanby.toFixed(1)}%</span>
            </div>
          </div>

          <div className="bg-surface border border-ink/10 rounded-2xl p-4 space-y-1">
            <div className="text-xs font-medium text-ink/55">Effective Number of Parties (ENP)</div>
            <div className="text-2xl font-serif font-semibold tabular-nums text-ink">
              {activeParliament.indices.enpVotes.toFixed(2)}{' '}
              <span className="text-ink/40 text-lg">→</span>{' '}
              {activeParliament.indices.enpSeats.toFixed(2)}
            </div>
            <div className="text-xs text-ink/60 tabular-nums">
              Electoral (ENPv) to Parliamentary (ENPs)
            </div>
          </div>

          <div className="bg-surface border border-ink/10 rounded-2xl p-4 space-y-1">
            <div className="text-xs font-medium text-ink/55">
              Active Coalition ({thresholdSeats} needed)
            </div>
            <div className="text-2xl font-serif font-semibold tabular-nums text-ink">
              {activeCoalitionEval.seats}{' '}
              <span className="text-base font-sans text-ink/50">/ {effectiveTotalSeats} seats</span>
            </div>
            <div
              className={`text-xs font-medium tabular-nums ${
                activeCoalitionEval.isWinning
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {activeCoalitionEval.parties.length === 0
                ? 'Select parties to test a coalition'
                : activeCoalitionEval.isWinning
                ? `Majority reached (${activeCoalitionEval.margin >= 0 ? '+' : ''}${
                    activeCoalitionEval.margin
                  } margin)`
                : `Short by ${Math.abs(activeCoalitionEval.margin)} seats`}
            </div>
          </div>

          <div className="bg-surface border border-ink/10 rounded-2xl p-4 space-y-1">
            <div className="text-xs font-medium text-ink/55">Coalition Ideology &amp; Minimal Status</div>
            <div className="text-2xl font-serif font-semibold tabular-nums text-ink">
              {activeCoalitionEval.parties.length > 0
                ? `${activeCoalitionEval.ideologicalRange.toFixed(1)} span`
                : '—'}
            </div>
            <div className="text-xs text-ink/60 tabular-nums">
              {activeCoalitionEval.parties.length === 0
                ? '0–10 Left–Right range'
                : `${activeCoalitionEval.isConnected ? 'Connected' : 'Disconnected'} · ${
                    activeCoalitionEval.isMinimal
                      ? 'Minimal winning'
                      : activeCoalitionEval.isWinning
                      ? 'Oversized / surplus'
                      : 'Minority'
                  }`}
            </div>
          </div>
        </section>

        {/* Main Split Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Panel: Party Ledger */}
          <section className="lg:col-span-5 bg-surface border border-ink/10 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-ink">Party Inputs</h2>
                <p className="text-xs text-ink/55 tabular-nums">
                  {parties.length} parties · Total input:{' '}
                  {computedResult.indices.totalVotes.toLocaleString(undefined, {
                    maximumFractionDigits: 1,
                  })}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!directSeatMode && (
                  <button
                    type="button"
                    onClick={handleNormalizeVotes}
                    className="px-3 py-1.5 rounded-lg border border-ink/10 bg-paper text-xs font-medium text-ink/75 hover:text-ink hover:border-ink/25 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Normalize to 100%
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleAddParty}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus size={14} />
                  <span>Add Party</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto -mx-2 px-2">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-ink/10 text-[11px] font-semibold text-ink/55">
                    <th className="py-2 pr-2">Party</th>
                    <th className="py-2 px-2 text-right">
                      {directSeatMode ? 'Seats' : 'Votes / %'}
                    </th>
                    <th className="py-2 px-2 text-right">LR (0–10)</th>
                    <th className="py-2 px-1 text-center" title="Exclude from coalition generator">
                      Skip
                    </th>
                    <th className="py-2 pl-1 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink/5 text-xs">
                  {activeParliament.allocations.map((p) => (
                    <tr key={p.id} className="hover:bg-paper/45 transition-colors">
                      <td className="py-2 pr-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={p.color}
                            aria-label={`Color for ${p.name}`}
                            onChange={(e) => handleUpdateParty(p.id, { color: e.target.value })}
                            className="w-5 h-5 rounded border border-ink/15 bg-transparent cursor-pointer shrink-0 p-0"
                          />
                          <div className="min-w-0 flex-1 grid grid-cols-12 gap-1.5">
                            <input
                              type="text"
                              value={p.shortName}
                              maxLength={10}
                              aria-label="Party abbreviation"
                              onChange={(e) =>
                                handleUpdateParty(p.id, { shortName: e.target.value })
                              }
                              className="col-span-4 px-2 py-1.5 rounded-lg bg-paper border border-ink/10 font-semibold text-ink focus:outline-none focus:border-accent"
                            />
                            <input
                              type="text"
                              value={p.name}
                              aria-label="Party full name"
                              onChange={(e) => handleUpdateParty(p.id, { name: e.target.value })}
                              className="col-span-8 px-2 py-1.5 rounded-lg bg-paper border border-ink/10 text-ink/85 focus:outline-none focus:border-accent"
                            />
                          </div>
                        </div>
                      </td>

                      <td className="py-2 px-2 text-right">
                        {directSeatMode ? (
                          <input
                            type="number"
                            min={0}
                            step={1}
                            value={p.seats}
                            aria-label={`Direct seats for ${p.name}`}
                            onChange={(e) =>
                              setDirectSeats((prev) => ({
                                ...prev,
                                [p.id]: Math.max(0, Math.round(Number(e.target.value) || 0)),
                              }))
                            }
                            className="w-20 px-2 py-1.5 rounded-lg bg-paper border border-ink/10 text-right font-mono tabular-nums text-ink focus:outline-none focus:border-accent"
                          />
                        ) : (
                          <div className="inline-flex flex-col items-end">
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={p.votes}
                              aria-label={`Votes for ${p.name}`}
                              onChange={(e) =>
                                handleUpdateParty(p.id, {
                                  votes: Math.max(0, parseFloat(e.target.value) || 0),
                                })
                              }
                              className="w-20 px-2 py-1.5 rounded-lg bg-paper border border-ink/10 text-right font-mono tabular-nums text-ink focus:outline-none focus:border-accent"
                            />
                            <span className="text-[10px] font-mono tabular-nums text-ink/45 mt-0.5">
                              {p.voteShare.toFixed(1)}%
                              {!p.meetsThreshold && thresholdPct > 0 ? ' · below' : ''}
                            </span>
                          </div>
                        )}
                      </td>

                      <td className="py-2 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          max={10}
                          step={0.1}
                          value={p.ideology}
                          aria-label={`Left-right ideology for ${p.name}`}
                          onChange={(e) =>
                            handleUpdateParty(p.id, {
                              ideology: Math.max(0, Math.min(10, parseFloat(e.target.value) || 0)),
                            })
                          }
                          className="w-16 px-2 py-1.5 rounded-lg bg-paper border border-ink/10 text-right font-mono tabular-nums text-ink focus:outline-none focus:border-accent"
                        />
                      </td>

                      <td className="py-2 px-1 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(p.excludedFromCoalitions)}
                          title="Exclude party from Minimal Winning Coalition search"
                          onChange={(e) =>
                            handleUpdateParty(p.id, { excludedFromCoalitions: e.target.checked })
                          }
                          className="w-4 h-4 accent-accent cursor-pointer"
                        />
                      </td>

                      <td className="py-2 pl-1 text-right">
                        <button
                          type="button"
                          disabled={parties.length <= 1}
                          onClick={() => handleRemoveParty(p.id)}
                          aria-label={`Remove ${p.name}`}
                          className="p-1.5 rounded-lg text-ink/40 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pt-2 border-t border-ink/10 text-[11px] text-ink/50 leading-relaxed">
              Votes can be entered either as percentage shares (e.g. 26.3) or raw ballot counts (e.g. 42,000). Use <strong>Skip</strong> to exclude a party from automatic coalition suggestions (cordon sanitaire).
            </div>
          </section>

          {/* Right Panel: Interactive Analytical & Coalition Stage */}
          <section className="lg:col-span-7 space-y-6">
            {/* Stage Navigation + Persistent Parliament Hemicycle */}
            <div className="bg-surface border border-ink/10 rounded-2xl p-4 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-paper border border-ink/10 overflow-x-auto max-w-full">
                  <button
                    type="button"
                    onClick={() => setActiveTab('allocation')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      activeTab === 'allocation'
                        ? 'bg-surface text-ink shadow-sm'
                        : 'text-ink/60 hover:text-ink'
                    }`}
                  >
                    <Scale size={14} />
                    <span>Seats &amp; Disproportionality</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('compare')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      activeTab === 'compare'
                        ? 'bg-surface text-ink shadow-sm'
                        : 'text-ink/60 hover:text-ink'
                    }`}
                  >
                    <ArrowLeftRight size={14} />
                    <span>Compare Formulas</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('coalitions')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      activeTab === 'coalitions'
                        ? 'bg-surface text-ink shadow-sm'
                        : 'text-ink/60 hover:text-ink'
                    }`}
                  >
                    <GitMerge size={14} />
                    <span>Coalition Builder ({mwcResult.coalitions.length})</span>
                  </button>
                </div>

                <div className="text-xs text-ink/55 font-mono tabular-nums">
                  {directSeatMode
                    ? `Direct entry · ${effectiveTotalSeats} seats`
                    : `${activeMethodMeta.shortLabel} · M = ${effectiveTotalSeats}`}
                </div>
              </div>

              {/* Parliament Hemicycle Visualization */}
              <ParliamentHemicycle
                parties={activeParliament.allocations}
                totalSeats={effectiveTotalSeats}
                coalitionIds={selectedCoalitionSet}
                thresholdSeats={thresholdSeats}
                hasActiveCoalition={selectedCoalitionIds.length > 0}
              />
            </div>

            {/* TAB 1: Seat Allocation & Vote-vs-Seat Breakdown */}
            {activeTab === 'allocation' && (
              <div className="bg-surface border border-ink/10 rounded-2xl p-4 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-ink">Vote Share vs. Seat Share</h3>
                    <p className="text-xs text-ink/55">
                      Ordered by seats awarded · Advantage ratio &gt; 1.00× indicates a seat bonus
                    </p>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-ink/60">
                    Wasted votes: {activeParliament.indices.wastedVotesPct.toFixed(1)}%
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-ink/10 text-[11px] font-semibold text-ink/55">
                        <th className="py-2.5 pr-3">Party</th>
                        <th className="py-2.5 px-2 text-right">Vote %</th>
                        <th className="py-2.5 px-2 text-right">Seats</th>
                        <th className="py-2.5 px-2 text-right">Seat %</th>
                        <th className="py-2.5 px-2 text-right">Diff (pp)</th>
                        <th className="py-2.5 pl-2 text-right">Ratio</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ink/5 text-xs">
                      {[...activeParliament.allocations]
                        .sort((a, b) => b.seats - a.seats || b.voteShare - a.voteShare)
                        .map((a) => (
                          <tr key={a.id} className="hover:bg-paper/45 transition-colors">
                            <td className="py-2.5 pr-3">
                              <div className="flex items-center gap-2">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: a.color }}
                                />
                                <span className="font-semibold text-ink">{a.name}</span>
                                <span className="text-ink/45">({a.shortName})</span>
                              </div>
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono tabular-nums text-ink/80">
                              {a.voteShare.toFixed(1)}%
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold text-ink">
                              {a.seats}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono tabular-nums text-ink">
                              {a.seatShare.toFixed(1)}%
                            </td>
                            <td
                              className={`py-2.5 px-2 text-right font-mono tabular-nums font-medium ${
                                a.differencePp > 0.4
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : a.differencePp < -0.4
                                  ? 'text-red-700 dark:text-red-400'
                                  : 'text-ink/60'
                              }`}
                            >
                              {a.differencePp >= 0 ? '+' : ''}
                              {a.differencePp.toFixed(1)}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-ink/70">
                              {a.advantageRatio.toFixed(2)}×
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>

                {/* Proportional Visual Comparison Bars */}
                <div className="pt-3 border-t border-ink/10 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] text-ink/55">
                    <span>Dual Share Bars (Solid = Seat %, Faded = Vote %)</span>
                    <span className="font-mono tabular-nums">
                      LSq = {activeParliament.indices.gallagher.toFixed(2)}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {[...activeParliament.allocations]
                      .sort((a, b) => b.seats - a.seats || b.voteShare - a.voteShare)
                      .map((a) => {
                        const maxVal = Math.max(
                          10,
                          ...activeParliament.allocations.map((x) => Math.max(x.voteShare, x.seatShare))
                        );
                        return (
                          <div key={a.id} className="grid grid-cols-12 items-center gap-2 text-xs">
                            <div className="col-span-3 sm:col-span-2 font-semibold text-ink truncate">
                              {a.shortName}
                            </div>
                            <div className="col-span-7 sm:col-span-8 space-y-1">
                              <div className="h-2 rounded-full bg-paper overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-all duration-200"
                                  style={{
                                    width: `${(a.seatShare / maxVal) * 100}%`,
                                    backgroundColor: a.color,
                                  }}
                                />
                              </div>
                              <div className="h-1.5 rounded-full bg-paper overflow-hidden">
                                <div
                                  className="h-full rounded-full opacity-40 transition-all duration-200"
                                  style={{
                                    width: `${(a.voteShare / maxVal) * 100}%`,
                                    backgroundColor: a.color,
                                  }}
                                />
                              </div>
                            </div>
                            <div className="col-span-2 text-right font-mono tabular-nums text-[11px] text-ink/75">
                              {a.seats}s / {a.voteShare.toFixed(0)}%
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: Side-by-Side Comparison Across All 5 Methods */}
            {activeTab === 'compare' && (
              <div className="bg-surface border border-ink/10 rounded-2xl p-4 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-ink">
                      Cross-Formula Comparison (M = {districtMagnitude}, Threshold = {thresholdPct}%)
                    </h3>
                    <p className="text-xs text-ink/55">
                      Click any formula header to activate it across the hemicycle and coalition builder
                    </p>
                  </div>
                  <BarChart3 size={16} className="text-ink/40" />
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-ink/10 text-[11px] font-semibold text-ink/60">
                        <th className="py-2.5 pr-3">Party (Vote %)</th>
                        {allMethodsSummary.map((ms) => (
                          <th key={ms.method} className="py-2.5 px-2 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setDirectSeatMode(false);
                                setMethod(ms.method);
                              }}
                              className={`px-2 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                                !directSeatMode && method === ms.method
                                  ? 'bg-accent text-white'
                                  : 'hover:bg-paper text-ink/75'
                              }`}
                            >
                              {ms.shortLabel}
                            </button>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ink/5 text-xs">
                      {parties.map((party, pIdx) => {
                        const votePct = computedResult.allocations[pIdx]?.voteShare ?? 0;
                        return (
                          <tr key={party.id} className="hover:bg-paper/45">
                            <td className="py-2.5 pr-3">
                              <div className="flex items-center gap-2">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: party.color }}
                                />
                                <span className="font-semibold text-ink">{party.shortName}</span>
                                <span className="font-mono tabular-nums text-ink/50">
                                  ({votePct.toFixed(1)}%)
                                </span>
                              </div>
                            </td>
                            {allMethodsSummary.map((ms) => {
                              const seats = ms.allocations[pIdx]?.seats ?? 0;
                              const isCurrent = !directSeatMode && method === ms.method;
                              return (
                                <td
                                  key={ms.method}
                                  className={`py-2.5 px-2 text-right font-mono tabular-nums ${
                                    isCurrent ? 'font-bold text-ink bg-paper/50' : 'text-ink/80'
                                  }`}
                                >
                                  {seats}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                      {/* Summary Index Rows */}
                      <tr className="border-t border-ink/15 bg-paper/35 text-xs font-medium">
                        <td className="py-2.5 pr-3 text-ink">Gallagher Index (LSq)</td>
                        {allMethodsSummary.map((ms) => (
                          <td
                            key={ms.method}
                            className="py-2.5 px-2 text-right font-mono tabular-nums text-ink"
                          >
                            {ms.indices.gallagher.toFixed(2)}
                          </td>
                        ))}
                      </tr>
                      <tr className="bg-paper/35 text-xs">
                        <td className="py-2 pr-3 text-ink/75">Loosemore-Hanby (LH %)</td>
                        {allMethodsSummary.map((ms) => (
                          <td
                            key={ms.method}
                            className="py-2 px-2 text-right font-mono tabular-nums text-ink/80"
                          >
                            {ms.indices.loosemoreHanby.toFixed(1)}%
                          </td>
                        ))}
                      </tr>
                      <tr className="bg-paper/35 text-xs">
                        <td className="py-2 pr-3 text-ink/75">Effective Parties (ENPs)</td>
                        {allMethodsSummary.map((ms) => (
                          <td
                            key={ms.method}
                            className="py-2 px-2 text-right font-mono tabular-nums text-ink/80"
                          >
                            {ms.indices.enpSeats.toFixed(2)}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 3: Coalition & Majority Builder */}
            {activeTab === 'coalitions' && (
              <div className="space-y-6">
                {/* Interactive Sandbox + Ideological Ruler */}
                <div className="bg-surface border border-ink/10 rounded-2xl p-4 sm:p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold text-ink">Interactive Coalition Sandbox</h3>
                      <p className="text-xs text-ink/55">
                        Click seated parties below to assemble a government and inspect pivotal members
                      </p>
                    </div>

                    {/* Majority Target Selector */}
                    <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-paper border border-ink/10">
                      {(
                        [
                          { id: 'simple', label: 'Simple (50%+1)' },
                          { id: 'three-fifths', label: '3/5 (60%)' },
                          { id: 'two-thirds', label: '2/3 Super' },
                          { id: 'custom', label: 'Custom' },
                        ] as Array<{ id: MajorityMode; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setMajorityMode(opt.id)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            majorityMode === opt.id
                              ? 'bg-surface text-ink shadow-sm'
                              : 'text-ink/60 hover:text-ink'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                      {majorityMode === 'custom' && (
                        <input
                          type="number"
                          min={1}
                          max={effectiveTotalSeats}
                          value={customMajoritySeats}
                          onChange={(e) =>
                            setCustomMajoritySeats(
                              Math.max(1, Math.min(effectiveTotalSeats, Number(e.target.value) || 1))
                            )
                          }
                          aria-label="Custom majority seat target"
                          className="w-16 px-2 py-1 ml-1 rounded-lg bg-surface border border-ink/15 text-xs font-mono tabular-nums text-ink"
                        />
                      )}
                    </div>
                  </div>

                  {/* Clickable Seated Party Selector (Left -> Right order) */}
                  <div className="flex flex-wrap gap-2">
                    {seatedSortedByIdeology.map((p) => {
                      const selected = selectedCoalitionSet.has(p.id);
                      const isCritical = activeCoalitionEval.criticalPartyIds.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => handleToggleCoalitionParty(p.id)}
                          className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            selected
                              ? 'border-accent bg-paper text-ink font-semibold'
                              : 'border-ink/10 bg-paper/40 text-ink/70 hover:border-ink/25'
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: p.color }}
                          />
                          <span>{p.shortName}</span>
                          <span className="font-mono tabular-nums text-ink/55">{p.seats}</span>
                          {selected && isCritical && (
                            <span className="text-[10px] font-semibold text-accent">Pivotal</span>
                          )}
                        </button>
                      );
                    })}
                    {selectedCoalitionIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedCoalitionIds([])}
                        className="px-3 py-2 rounded-xl border border-ink/10 text-xs font-medium text-ink/55 hover:text-ink cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Clear Selection
                      </button>
                    )}
                  </div>

                  {/* Majority Progress Bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="font-medium text-ink">
                        Coalition Total: <strong>{activeCoalitionEval.seats}</strong> /{' '}
                        {effectiveTotalSeats} seats ({activeCoalitionEval.seatPct.toFixed(1)}%)
                      </span>
                      <span className="text-ink/60 font-mono">
                        Target: {thresholdSeats} ({((thresholdSeats / Math.max(1, effectiveTotalSeats)) * 100).toFixed(1)}%)
                      </span>
                    </div>
                    <div className="relative h-3.5 rounded-full bg-paper border border-ink/10 overflow-hidden">
                      <div className="h-full flex">
                        {activeCoalitionEval.parties.map((p) => (
                          <div
                            key={p.id}
                            style={{
                              width: `${(p.seats / Math.max(1, effectiveTotalSeats)) * 100}%`,
                              backgroundColor: p.color,
                            }}
                            title={`${p.name}: ${p.seats} seats`}
                          />
                        ))}
                      </div>
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-ink"
                        style={{
                          left: `${Math.min(100, (thresholdSeats / Math.max(1, effectiveTotalSeats)) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>

                  {/* Ideological Span & Left-Right Ruler (0-10) */}
                  <div className="pt-3 border-t border-ink/10 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-ink/75">
                        Left–Right Ideological Spectrum (0 = Left, 10 = Right)
                      </span>
                      {activeCoalitionEval.parties.length > 0 && (
                        <span className="font-mono tabular-nums text-ink/65">
                          Span: {activeCoalitionEval.ideologyMin.toFixed(1)}–
                          {activeCoalitionEval.ideologyMax.toFixed(1)} (Δ{' '}
                          {activeCoalitionEval.ideologicalRange.toFixed(1)}) · Seat-weighted center:{' '}
                          {activeCoalitionEval.weightedIdeology.toFixed(1)}
                        </span>
                      )}
                    </div>

                    <div className="relative h-14 bg-paper border border-ink/10 rounded-xl px-4">
                      {/* Axis line */}
                      <div className="absolute left-4 right-4 top-7 h-0.5 bg-ink/15" />

                      {/* Active Coalition Span Band */}
                      {activeCoalitionEval.parties.length > 0 && (
                        <div
                          className={`absolute top-5 h-4 rounded transition-all ${
                            activeCoalitionEval.isConnected
                              ? 'bg-emerald-500/20 border border-emerald-600/40'
                              : 'bg-amber-500/20 border border-amber-600/40'
                          }`}
                          style={{
                            left: `${4 + (activeCoalitionEval.ideologyMin / 10) * 92}%`,
                            width: `max(10px, ${(activeCoalitionEval.ideologicalRange / 10) * 92}%)`,
                          }}
                        />
                      )}

                      {/* Party Nodes on Axis */}
                      {seatedSortedByIdeology.map((p) => {
                        const selected = selectedCoalitionSet.has(p.id);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => handleToggleCoalitionParty(p.id)}
                            title={`${p.name}: ${p.seats} seats · LR ${p.ideology.toFixed(1)}`}
                            style={{ left: `${4 + (p.ideology / 10) * 92}%` }}
                            className="absolute top-3 -translate-x-1/2 flex flex-col items-center cursor-pointer group"
                          >
                            <span
                              className={`text-[10px] font-semibold leading-none mb-1 ${
                                selected ? 'text-ink' : 'text-ink/45 group-hover:text-ink/80'
                              }`}
                            >
                              {p.shortName}
                            </span>
                            <span
                              className={`w-3 h-3 rounded-full border-2 transition-transform ${
                                selected
                                  ? 'scale-125 border-ink'
                                  : 'border-paper opacity-45 group-hover:opacity-90'
                              }`}
                              style={{ backgroundColor: p.color }}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Minimal Winning & Connected Coalitions Explorer */}
                <div className="bg-surface border border-ink/10 rounded-2xl p-4 sm:p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold text-ink flex items-center gap-2">
                        <Users size={16} className="text-ink/55" />
                        <span>Minimal Winning Coalitions</span>
                      </h3>
                      <p className="text-xs text-ink/55 tabular-nums">
                        {mwcResult.coalitions.length} minimal winning · {connectedCount} ideologically connected (MCW)
                      </p>
                    </div>

                    <div className="flex items-center gap-1 p-1 rounded-xl bg-paper border border-ink/10">
                      {(
                        [
                          { id: 'all', label: 'All Minimal' },
                          { id: 'connected', label: 'Connected Only' },
                          { id: 'narrowest', label: 'Tightest Range' },
                        ] as Array<{ id: CoalitionFilter; label: string }>
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setCoalitionFilter(tab.id)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            coalitionFilter === tab.id
                              ? 'bg-surface text-ink shadow-sm'
                              : 'text-ink/60 hover:text-ink'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {mwcResult.truncated && (
                    <div className="flex items-center gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-300">
                      <ShieldAlert size={15} className="shrink-0" />
                      <span>
                        More than 16 active seated parties detected; enumerating combinations across the 16 largest parliamentary parties.
                      </span>
                    </div>
                  )}

                  {filteredCoalitions.length === 0 ? (
                    <div className="py-8 text-center text-sm text-ink/55">
                      No minimal winning coalitions match this threshold and filter. Try lowering the majority target or unchecking excluded parties.
                    </div>
                  ) : (
                    <div className="divide-y divide-ink/10 max-h-[420px] overflow-y-auto pr-1 custom-scrollbar">
                      {filteredCoalitions.slice(0, 60).map((coal) => {
                        const isActive =
                          coal.partyIds.length === selectedCoalitionIds.length &&
                          coal.partyIds.every((id) => selectedCoalitionSet.has(id));
                        return (
                          <button
                            key={coal.idKey}
                            type="button"
                            onClick={() => setSelectedCoalitionIds(coal.partyIds)}
                            className={`w-full py-3 px-3 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors cursor-pointer rounded-xl ${
                              isActive ? 'bg-paper border border-accent/40' : 'hover:bg-paper/60'
                            }`}
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              {coal.parties.map((p, idx) => (
                                <React.Fragment key={p.id}>
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                                    <span
                                      className="w-2 h-2 rounded-full"
                                      style={{ backgroundColor: p.color }}
                                    />
                                    <span>{p.shortName}</span>
                                    <span className="font-mono tabular-nums text-ink/45 font-normal">
                                      {p.seats}
                                    </span>
                                  </span>
                                  {idx < coal.parties.length - 1 && (
                                    <span className="text-ink/30 text-xs" aria-hidden="true">
                                      +
                                    </span>
                                  )}
                                </React.Fragment>
                              ))}
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-ink/65 shrink-0">
                              <span className="font-semibold text-ink">
                                {coal.seats}/{effectiveTotalSeats}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>+{coal.margin}</span>
                              <span aria-hidden="true">·</span>
                              <span>Δ {coal.ideologicalRange.toFixed(1)}</span>
                              <span aria-hidden="true">·</span>
                              <span
                                className={
                                  coal.isConnected
                                    ? 'text-emerald-700 dark:text-emerald-400 font-sans font-medium'
                                    : 'text-ink/50 font-sans'
                                }
                              >
                                {coal.isConnected ? 'Connected' : 'Disconnected'}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
