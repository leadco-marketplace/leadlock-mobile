import { leadsApi } from '@/lib/api';

/** leadId → purchaseId for leads this buyer already owns. */
let ownedByLeadId = new Map<string, string>();
let loaded = false;

export function ownedLeadIds(): Set<string> {
  return new Set(ownedByLeadId.keys());
}

export function purchaseIdForOwnedLead(leadId: string): string | undefined {
  return ownedByLeadId.get(leadId);
}

export function rememberOwnedLead(leadId: string, purchaseId: string): void {
  if (!leadId || !purchaseId) return;
  ownedByLeadId.set(leadId, purchaseId);
  loaded = true;
}

export function hideOwnedLeads<T extends { id: string }>(leads: T[], owned?: Set<string>): T[] {
  const ids = owned ?? ownedLeadIds();
  if (ids.size === 0) return leads;
  return leads.filter((lead) => !ids.has(lead.id));
}

export function ownedLeadsLoaded(): boolean {
  return loaded;
}

/** Refresh from GET /api/my-leads. On failure, keep the last known set. */
export async function refreshOwnedLeads(): Promise<Set<string>> {
  try {
    const rows = await leadsApi.getPurchased();
    const next = new Map<string, string>();
    for (const row of rows) {
      if (row?.id && row?.purchase_id) next.set(row.id, row.purchase_id);
    }
    ownedByLeadId = next;
    loaded = true;
  } catch {
    /* keep the previous set so a transient error does not un-hide owned leads */
  }
  return ownedLeadIds();
}
