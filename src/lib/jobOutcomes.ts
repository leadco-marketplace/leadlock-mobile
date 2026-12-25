import AsyncStorage from '@react-native-async-storage/async-storage';

export type JobOutcome = 'won' | 'lost';

export type StoredJobOutcome = {
  outcome: JobOutcome | null;
  revenueCents: number | null;
  ratingThumb?: 'up' | 'down' | null;
  reasonCode?: string | null;
  cleared?: boolean;
};

const PREFIX = 'job-outcome:';

export function outcomeLabel(outcome: JobOutcome | null | undefined): 'Closed' | 'Not closed' | 'Not marked' {
  if (outcome === 'won') return 'Closed';
  if (outcome === 'lost') return 'Not closed';
  return 'Not marked';
}

export async function readJobOutcome(purchaseId: string): Promise<StoredJobOutcome | null> {
  try {
    const raw = await AsyncStorage.getItem(PREFIX + purchaseId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredJobOutcome;
    if (parsed?.cleared) return { outcome: null, revenueCents: null, cleared: true };
    if (parsed?.outcome !== 'won' && parsed?.outcome !== 'lost') return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function writeJobOutcome(purchaseId: string, value: StoredJobOutcome): Promise<void> {
  await AsyncStorage.setItem(PREFIX + purchaseId, JSON.stringify(value));
}

export async function clearJobOutcome(purchaseId: string): Promise<void> {
  await AsyncStorage.setItem(PREFIX + purchaseId, JSON.stringify({
    outcome: null,
    revenueCents: null,
    cleared: true,
  }));
}

export async function readJobOutcomes(purchaseIds: string[]): Promise<Record<string, StoredJobOutcome>> {
  const out: Record<string, StoredJobOutcome> = {};
  await Promise.all(purchaseIds.map(async (id) => {
    const row = await readJobOutcome(id);
    if (row) out[id] = row;
  }));
  return out;
}
