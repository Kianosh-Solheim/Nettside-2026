export type AllocationMethod =
  | 'dhondt'
  | 'sainte-lague'
  | 'modified-sainte-lague'
  | 'hare'
  | 'droop';

export interface PartyInput {
  id: string;
  name: string;
  shortName: string;
  votes: number;
  ideology: number; // 0 (Far Left) to 10 (Far Right)
  color: string;
  excludedFromCoalitions?: boolean;
}

export interface PartyAllocationResult extends PartyInput {
  voteShare: number; // 0..100 of all valid votes
  meetsThreshold: boolean;
  seats: number;
  seatShare: number; // 0..100 of allocated seats
  advantageRatio: number; // seatShare / voteShare (or 0)
  differencePp: number; // seatShare - voteShare
}

export interface ElectoralIndices {
  totalVotes: number;
  totalSeats: number;
  gallagher: number; // LSq
  loosemoreHanby: number; // LH
  enpVotes: number; // Laakso-Taagepera votes
  enpSeats: number; // Laakso-Taagepera seats
  wastedVotesPct: number; // % of votes going to 0-seat parties
  largestSeatSharePct: number;
}

export interface MethodSummary {
  method: AllocationMethod;
  label: string;
  shortLabel: string;
  allocations: PartyAllocationResult[];
  indices: ElectoralIndices;
}

export interface CoalitionCandidate {
  idKey: string;
  partyIds: string[];
  parties: PartyAllocationResult[];
  seats: number;
  seatPct: number;
  margin: number;
  isWinning: boolean;
  isMinimal: boolean;
  isConnected: boolean;
  ideologyMin: number;
  ideologyMax: number;
  ideologicalRange: number;
  weightedIdeology: number;
  criticalPartyIds: string[];
}

export interface ElectoralPreset {
  id: string;
  name: string;
  subtitle: string;
  districtMagnitude: number;
  thresholdPct: number;
  method: AllocationMethod;
  parties: PartyInput[];
}

export const ALLOCATION_METHODS: Array<{
  id: AllocationMethod;
  label: string;
  shortLabel: string;
  formulaNote: string;
}> = [
  {
    id: 'dhondt',
    label: "D'Hondt",
    shortLabel: "D'Hondt",
    formulaNote: 'Divisors 1, 2, 3, 4… — tends to mildly favor larger parties.',
  },
  {
    id: 'sainte-lague',
    label: 'Sainte-Laguë',
    shortLabel: 'Sainte-Laguë',
    formulaNote: 'Odd divisors 1, 3, 5, 7… — minimizes seat-to-vote bias.',
  },
  {
    id: 'modified-sainte-lague',
    label: 'Modified Sainte-Laguë (1.4)',
    shortLabel: 'Mod. Sainte-Laguë',
    formulaNote: 'Divisors 1.4, 3, 5, 7… — raises entry hurdle slightly (used in Norway/Sweden).',
  },
  {
    id: 'hare',
    label: 'Largest Remainder (Hare)',
    shortLabel: 'LR Hare',
    formulaNote: 'Quota = Eligible Votes / Seats — neutral toward small and large parties.',
  },
  {
    id: 'droop',
    label: 'Largest Remainder (Droop)',
    shortLabel: 'LR Droop',
    formulaNote: 'Quota = Votes / (Seats + 1) — slightly lower quota than Hare.',
  },
];

export const PARTY_COLOR_PALETTE = [
  '#D93829',
  '#2563EB',
  '#15803D',
  '#0E7490',
  '#CA8A04',
  '#9333EA',
  '#EA580C',
  '#BE185D',
  '#4F46E5',
  '#475569',
];

export const ELECTORAL_PRESETS: ElectoralPreset[] = [
  {
    id: 'norway-2021',
    name: 'Norway National Parliament',
    subtitle: 'Stortinget scale (M = 169, 4% threshold, Mod. Sainte-Laguë)',
    districtMagnitude: 169,
    thresholdPct: 4,
    method: 'modified-sainte-lague',
    parties: [
      { id: 'ap', name: 'Labour Party', shortName: 'Ap', votes: 26.3, ideology: 3.6, color: '#D93829' },
      { id: 'h', name: 'Conservative Party', shortName: 'H', votes: 20.4, ideology: 7.4, color: '#2563EB' },
      { id: 'sp', name: 'Centre Party', shortName: 'Sp', votes: 13.5, ideology: 4.5, color: '#15803D' },
      { id: 'frp', name: 'Progress Party', shortName: 'FrP', votes: 11.6, ideology: 8.8, color: '#1E3A8A' },
      { id: 'sv', name: 'Socialist Left', shortName: 'SV', votes: 7.6, ideology: 2.1, color: '#BE185D' },
      { id: 'r', name: 'Red Party', shortName: 'R', votes: 4.7, ideology: 1.1, color: '#991B1B' },
      { id: 'v', name: 'Liberal Party', shortName: 'V', votes: 4.6, ideology: 6.4, color: '#0E7490' },
      { id: 'mdg', name: 'Green Party', shortName: 'MDG', votes: 3.9, ideology: 3.9, color: '#4D7C0F' },
      { id: 'krf', name: 'Christian Democratic', shortName: 'KrF', votes: 3.8, ideology: 6.0, color: '#CA8A04' },
    ],
  },
  {
    id: 'germany-example',
    name: 'Germany Multi-Party System',
    subtitle: 'Federal distribution (M = 630, 5% threshold, Sainte-Laguë)',
    districtMagnitude: 630,
    thresholdPct: 5,
    method: 'sainte-lague',
    parties: [
      { id: 'cdu', name: 'CDU / CSU', shortName: 'Union', votes: 28.5, ideology: 6.8, color: '#1F2937' },
      { id: 'afd', name: 'Alternative for Germany', shortName: 'AfD', votes: 20.8, ideology: 9.2, color: '#0284C7' },
      { id: 'spd', name: 'Social Democrats', shortName: 'SPD', votes: 16.4, ideology: 3.8, color: '#DC2626' },
      { id: 'grune', name: 'Alliance 90 / Greens', shortName: 'Grüne', votes: 11.6, ideology: 3.3, color: '#16A34A' },
      { id: 'linke', name: 'The Left', shortName: 'Linke', votes: 8.8, ideology: 1.5, color: '#BE185D' },
      { id: 'bsw', name: 'Sahra Wagenknecht Alliance', shortName: 'BSW', votes: 4.9, ideology: 4.2, color: '#7C3AED' },
      { id: 'fdp', name: 'Free Democrats', shortName: 'FDP', votes: 4.3, ideology: 7.2, color: '#CA8A04' },
    ],
  },
  {
    id: 'district-small',
    name: 'Small District Magnitude Test',
    subtitle: '5-seat district showing D’Hondt vs Hare mechanical effect',
    districtMagnitude: 5,
    thresholdPct: 0,
    method: 'dhondt',
    parties: [
      { id: 'p1', name: 'Social Reform', shortName: 'SR', votes: 38, ideology: 3.2, color: '#D93829' },
      { id: 'p2', name: 'Civic Union', shortName: 'CU', votes: 29, ideology: 7.0, color: '#2563EB' },
      { id: 'p3', name: 'Green Alliance', shortName: 'GA', votes: 14, ideology: 2.5, color: '#15803D' },
      { id: 'p4', name: 'Market Liberals', shortName: 'ML', votes: 11, ideology: 7.8, color: '#CA8A04' },
      { id: 'p5', name: 'Regional List', shortName: 'RL', votes: 8, ideology: 5.0, color: '#9333EA' },
    ],
  },
  {
    id: 'textbook-classic',
    name: 'Textbook 4-Party Example',
    subtitle: 'Clean 100k votes across 10 seats for hand verification',
    districtMagnitude: 10,
    thresholdPct: 0,
    method: 'dhondt',
    parties: [
      { id: 'a', name: 'Party A', shortName: 'A', votes: 42000, ideology: 2.5, color: '#D93829' },
      { id: 'b', name: 'Party B', shortName: 'B', votes: 29000, ideology: 5.0, color: '#2563EB' },
      { id: 'c', name: 'Party C', shortName: 'C', votes: 18000, ideology: 7.2, color: '#15803D' },
      { id: 'd', name: 'Party D', shortName: 'D', votes: 11000, ideology: 8.6, color: '#CA8A04' },
    ],
  },
];

export function allocateSeats(
  parties: PartyInput[],
  totalSeatsInput: number,
  method: AllocationMethod,
  thresholdPctInput = 0
): { allocations: PartyAllocationResult[]; indices: ElectoralIndices } {
  const totalSeats = Math.max(1, Math.min(2000, Math.round(totalSeatsInput || 1)));
  const thresholdPct = Math.max(0, Math.min(50, thresholdPctInput || 0));

  const cleanParties = parties.map((p) => ({
    ...p,
    votes: Math.max(0, Number.isFinite(p.votes) ? p.votes : 0),
    ideology: Math.max(0, Math.min(10, Number.isFinite(p.ideology) ? p.ideology : 5)),
  }));

  const totalVotes = cleanParties.reduce((sum, p) => sum + p.votes, 0);

  if (totalVotes <= 0 || cleanParties.length === 0) {
    const emptyAllocations: PartyAllocationResult[] = cleanParties.map((p) => ({
      ...p,
      voteShare: 0,
      meetsThreshold: false,
      seats: 0,
      seatShare: 0,
      advantageRatio: 0,
      differencePp: 0,
    }));
    return {
      allocations: emptyAllocations,
      indices: {
        totalVotes: 0,
        totalSeats,
        gallagher: 0,
        loosemoreHanby: 0,
        enpVotes: 0,
        enpSeats: 0,
        wastedVotesPct: 0,
        largestSeatSharePct: 0,
      },
    };
  }

  const voteShares = cleanParties.map((p) => (p.votes / totalVotes) * 100);
  let eligibleFlags = cleanParties.map(
    (p, idx) => p.votes > 0 && voteShares[idx] + 1e-9 >= thresholdPct
  );

  // If threshold knocks everyone out, fall back to positive-vote parties so seats don't vanish arbitrarily
  if (!eligibleFlags.some(Boolean)) {
    eligibleFlags = cleanParties.map((p) => p.votes > 0);
  }

  const seats = new Array<number>(cleanParties.length).fill(0);

  if (method === 'dhondt' || method === 'sainte-lague' || method === 'modified-sainte-lague') {
    const divisorFor = (currentSeats: number) => {
      if (method === 'dhondt') return currentSeats + 1;
      if (method === 'sainte-lague') return 2 * currentSeats + 1;
      // Modified Sainte-Laguë: first divisor is 1.4, then 3, 5, 7...
      return currentSeats === 0 ? 1.4 : 2 * currentSeats + 1;
    };

    for (let s = 0; s < totalSeats; s++) {
      let bestIdx = -1;
      let bestQuotient = -1;
      for (let i = 0; i < cleanParties.length; i++) {
        if (!eligibleFlags[i]) continue;
        const quotient = cleanParties[i].votes / divisorFor(seats[i]);
        if (
          quotient > bestQuotient + 1e-12 ||
          (Math.abs(quotient - bestQuotient) <= 1e-12 &&
            bestIdx !== -1 &&
            cleanParties[i].votes > cleanParties[bestIdx].votes)
        ) {
          bestQuotient = quotient;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0) {
        seats[bestIdx] += 1;
      }
    }
  } else {
    // Largest Remainder: Hare or Droop
    const eligibleVotes = cleanParties.reduce(
      (sum, p, i) => (eligibleFlags[i] ? sum + p.votes : sum),
      0
    );

    const allIntegers = cleanParties.every((p) => Math.abs(p.votes - Math.round(p.votes)) < 1e-6);
    let quota: number;
    if (method === 'hare') {
      quota = eligibleVotes / totalSeats;
    } else {
      // Standard integer Droop quota when operating on raw ballot counts; continuous Droop quota for percentage shares
      if (allIntegers && eligibleVotes >= totalSeats * 10) {
        quota = Math.floor(eligibleVotes / (totalSeats + 1)) + 1;
      } else {
        quota = eligibleVotes / (totalSeats + 1) + 1e-9;
      }
    }

    const remainders = new Array<number>(cleanParties.length).fill(-1);
    let assignedSeats = 0;

    for (let i = 0; i < cleanParties.length; i++) {
      if (!eligibleFlags[i]) continue;
      const exactQuotas = quota > 0 ? cleanParties[i].votes / quota : 0;
      const whole = Math.floor(exactQuotas + 1e-12);
      seats[i] = whole;
      remainders[i] = exactQuotas - whole;
      assignedSeats += whole;
    }

    // Safety guard if rounding causes over-allocation in pathological edge cases
    while (assignedSeats > totalSeats) {
      let minRemIdx = -1;
      let minRem = Infinity;
      for (let i = 0; i < cleanParties.length; i++) {
        if (seats[i] > 0 && remainders[i] < minRem) {
          minRem = remainders[i];
          minRemIdx = i;
        }
      }
      if (minRemIdx === -1) break;
      seats[minRemIdx] -= 1;
      assignedSeats -= 1;
    }

    const remainingToAward = totalSeats - assignedSeats;
    const rankedRemainders = cleanParties
      .map((p, i) => ({ idx: i, rem: remainders[i], votes: p.votes }))
      .filter((item) => eligibleFlags[item.idx])
      .sort((a, b) => {
        if (Math.abs(b.rem - a.rem) > 1e-12) return b.rem - a.rem;
        return b.votes - a.votes;
      });

    for (let r = 0; r < remainingToAward; r++) {
      const target = rankedRemainders[r % rankedRemainders.length];
      if (target) {
        seats[target.idx] += 1;
      }
    }
  }

  const allocations: PartyAllocationResult[] = cleanParties.map((p, i) => {
    const vPct = voteShares[i];
    const sPct = (seats[i] / totalSeats) * 100;
    return {
      ...p,
      voteShare: vPct,
      meetsThreshold: eligibleFlags[i],
      seats: seats[i],
      seatShare: sPct,
      advantageRatio: vPct > 0 ? sPct / vPct : 0,
      differencePp: sPct - vPct,
    };
  });

  // Proportionality and fragmentation metrics
  let sumSqDiff = 0;
  let sumAbsDiff = 0;
  let sumVotePropSq = 0;
  let sumSeatPropSq = 0;
  let wastedVotesPct = 0;
  let largestSeatSharePct = 0;

  for (const a of allocations) {
    const diff = a.voteShare - a.seatShare;
    sumSqDiff += diff * diff;
    sumAbsDiff += Math.abs(diff);
    const vp = a.voteShare / 100;
    const sp = a.seatShare / 100;
    sumVotePropSq += vp * vp;
    sumSeatPropSq += sp * sp;
    if (a.seats === 0) {
      wastedVotesPct += a.voteShare;
    }
    if (a.seatShare > largestSeatSharePct) {
      largestSeatSharePct = a.seatShare;
    }
  }

  const indices: ElectoralIndices = {
    totalVotes,
    totalSeats,
    gallagher: Math.sqrt(0.5 * sumSqDiff),
    loosemoreHanby: 0.5 * sumAbsDiff,
    enpVotes: sumVotePropSq > 0 ? 1 / sumVotePropSq : 0,
    enpSeats: sumSeatPropSq > 0 ? 1 / sumSeatPropSq : 0,
    wastedVotesPct,
    largestSeatSharePct,
  };

  return { allocations, indices };
}

export function compareAllMethods(
  parties: PartyInput[],
  totalSeats: number,
  thresholdPct: number
): MethodSummary[] {
  return ALLOCATION_METHODS.map((m) => {
    const res = allocateSeats(parties, totalSeats, m.id, thresholdPct);
    return {
      method: m.id,
      label: m.label,
      shortLabel: m.shortLabel,
      allocations: res.allocations,
      indices: res.indices,
    };
  });
}

function checkIsConnected(
  coalitionParties: PartyAllocationResult[],
  allSeatedSortedByIdeology: PartyAllocationResult[]
): boolean {
  if (coalitionParties.length <= 1) return true;
  const coalitionIds = new Set(coalitionParties.map((p) => p.id));
  const minIdeo = Math.min(...coalitionParties.map((p) => p.ideology));
  const maxIdeo = Math.max(...coalitionParties.map((p) => p.ideology));

  // A coalition is connected (Axelrod 1970) if no non-member parliamentary party sits strictly between
  // the coalition's leftmost and rightmost ideological positions.
  for (const p of allSeatedSortedByIdeology) {
    if (!coalitionIds.has(p.id) && p.ideology > minIdeo + 1e-9 && p.ideology < maxIdeo - 1e-9) {
      return false;
    }
  }
  return true;
}

export function evaluateCoalition(
  coalitionPartyIds: string[],
  seatedParties: PartyAllocationResult[],
  totalSeats: number,
  thresholdSeats: number
): CoalitionCandidate {
  const sortedParliament = [...seatedParties]
    .filter((p) => p.seats > 0)
    .sort((a, b) => a.ideology - b.ideology);

  const selectedSet = new Set(coalitionPartyIds);
  const members = sortedParliament.filter((p) => selectedSet.has(p.id));
  const seats = members.reduce((sum, p) => sum + p.seats, 0);
  const seatPct = totalSeats > 0 ? (seats / totalSeats) * 100 : 0;
  const margin = seats - thresholdSeats;
  const isWinning = seats >= thresholdSeats;
  const criticalPartyIds = isWinning
    ? members.filter((p) => seats - p.seats < thresholdSeats).map((p) => p.id)
    : [];
  const isMinimal = isWinning && members.length > 0 && criticalPartyIds.length === members.length;

  const ideologyMin = members.length > 0 ? Math.min(...members.map((p) => p.ideology)) : 0;
  const ideologyMax = members.length > 0 ? Math.max(...members.map((p) => p.ideology)) : 0;
  const ideologicalRange = members.length > 0 ? ideologyMax - ideologyMin : 0;
  const weightedIdeology =
    seats > 0
      ? members.reduce((sum, p) => sum + p.ideology * p.seats, 0) / seats
      : 0;
  const isConnected = checkIsConnected(members, sortedParliament);

  return {
    idKey: members.map((p) => p.id).join('+'),
    partyIds: members.map((p) => p.id),
    parties: members,
    seats,
    seatPct,
    margin,
    isWinning,
    isMinimal,
    isConnected,
    ideologyMin,
    ideologyMax,
    ideologicalRange,
    weightedIdeology,
    criticalPartyIds,
  };
}

export function findMinimalWinningCoalitions(
  seatedParties: PartyAllocationResult[],
  totalSeats: number,
  thresholdSeats: number
): { coalitions: CoalitionCandidate[]; truncated: boolean } {
  const active = [...seatedParties]
    .filter((p) => p.seats > 0 && !p.excludedFromCoalitions)
    .sort((a, b) => a.ideology - b.ideology);

  const allParliament = [...seatedParties]
    .filter((p) => p.seats > 0)
    .sort((a, b) => a.ideology - b.ideology);

  // Safety cap for exact 2^n enumeration (up to 16 seated non-excluded parties -> 65,536 subsets)
  const truncated = active.length > 16;
  const consider = truncated ? [...active].sort((a, b) => b.seats - a.seats).slice(0, 16) : active;
  consider.sort((a, b) => a.ideology - b.ideology);

  const n = consider.length;
  if (n === 0) return { coalitions: [], truncated: false };

  const results: CoalitionCandidate[] = [];
  const maxMask = 1 << n;

  for (let mask = 1; mask < maxMask; mask++) {
    let seats = 0;
    let minSeatsInSubset = Infinity;
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i)) {
        seats += consider[i].seats;
        if (consider[i].seats < minSeatsInSubset) {
          minSeatsInSubset = consider[i].seats;
        }
      }
    }

    if (seats < thresholdSeats) continue;
    // Minimal winning check: removing the smallest party still drops seats below threshold
    if (seats - minSeatsInSubset >= thresholdSeats) continue;

    const members: PartyAllocationResult[] = [];
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i)) members.push(consider[i]);
    }

    const ideologyMin = members[0].ideology;
    const ideologyMax = members[members.length - 1].ideology;
    const ideologicalRange = ideologyMax - ideologyMin;
    const weightedIdeology =
      seats > 0 ? members.reduce((sum, p) => sum + p.ideology * p.seats, 0) / seats : 0;
    const isConnected = checkIsConnected(members, allParliament);

    results.push({
      idKey: members.map((p) => p.id).join('+'),
      partyIds: members.map((p) => p.id),
      parties: members,
      seats,
      seatPct: totalSeats > 0 ? (seats / totalSeats) * 100 : 0,
      margin: seats - thresholdSeats,
      isWinning: true,
      isMinimal: true,
      isConnected,
      ideologyMin,
      ideologyMax,
      ideologicalRange,
      weightedIdeology,
      criticalPartyIds: members.map((p) => p.id),
    });
  }

  // Sort: Connected first, then narrowest ideological range, then fewest parties, then largest surplus
  results.sort((a, b) => {
    if (a.isConnected !== b.isConnected) return a.isConnected ? -1 : 1;
    if (Math.abs(a.ideologicalRange - b.ideologicalRange) > 1e-6) {
      return a.ideologicalRange - b.ideologicalRange;
    }
    if (a.parties.length !== b.parties.length) return a.parties.length - b.parties.length;
    return b.seats - a.seats;
  });

  return { coalitions: results, truncated };
}
