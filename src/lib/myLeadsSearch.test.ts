import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  filterPurchasedLeads,
  leadMatchesDateFilter,
  leadMatchesQuery,
  type SearchablePurchasedLead,
} from './myLeadsSearch.ts';

const NOW = new Date(2026, 11, 26, 15, 0, 0); // Dec 26, 2026 local

function lead(overrides: Partial<SearchablePurchasedLead> = {}): SearchablePurchasedLead {
  return {
    lead_code: 'L5Q6W',
    zip_code: '15213',
    city: 'Pittsburgh',
    state: 'PA',
    service_category: 'Locksmith',
    job_type: 'Car lockout',
    purchased_at: '2026-12-26T18:00:00.000Z',
    contact_phone: null,
    contact_phone_alt: null,
    phone_hidden: true,
    contact_hidden: true,
    is_old: false,
    ...overrides,
  };
}

describe('leadMatchesQuery', () => {
  it('matches a Job ID with or without #, spaces, or dashes', () => {
    const row = lead();
    assert.equal(leadMatchesQuery(row, 'L5Q6W'), true);
    assert.equal(leadMatchesQuery(row, '#L5Q6W'), true);
    assert.equal(leadMatchesQuery(row, '#l5q6w'), true);
    assert.equal(leadMatchesQuery(row, 'L5-Q6W'), true);
    assert.equal(leadMatchesQuery(row, 'L5 Q6W'), true);
    assert.equal(leadMatchesQuery(row, 'ZZZZZ'), false);
  });

  it('matches ZIP when the API includes zip_code', () => {
    const row = lead({ zip_code: '15213' });
    assert.equal(leadMatchesQuery(row, '15213'), true);
    assert.equal(leadMatchesQuery(row, '1521'), true);
    assert.equal(leadMatchesQuery(lead({ zip_code: null }), '15213'), false);
  });

  it('matches city, state, category, and job type', () => {
    const row = lead();
    assert.equal(leadMatchesQuery(row, 'pittsburgh'), true);
    assert.equal(leadMatchesQuery(row, 'PA'), true);
    assert.equal(leadMatchesQuery(row, 'locksmith'), true);
    assert.equal(leadMatchesQuery(row, 'car lockout'), true);
  });

  it('matches a partial customer phone only when the number is revealed', () => {
    const revealed = lead({
      phone_hidden: false,
      contact_hidden: false,
      contact_phone: '(412) 555-0199',
    });
    assert.equal(leadMatchesQuery(revealed, '555'), true);
    assert.equal(leadMatchesQuery(revealed, '412555'), true);
    assert.equal(leadMatchesQuery(revealed, '0199'), true);
    assert.equal(leadMatchesQuery(revealed, '55'), false);
  });

  it('does not match a hidden customer phone', () => {
    const hidden = lead({
      phone_hidden: true,
      contact_hidden: true,
      contact_phone: '(412) 555-0199',
    });
    assert.equal(leadMatchesQuery(hidden, '5550199'), false);
    assert.equal(leadMatchesQuery(hidden, '4125550199'), false);
  });

  it('does not match the Nabbit pool / masked call number', () => {
    const poolOnHiddenLead = lead({
      phone_hidden: true,
      contact_phone: '(412) 365-8242',
    });
    const poolMistakenlyRevealed = lead({
      phone_hidden: false,
      contact_hidden: false,
      contact_phone: '(412) 365-8242',
    });
    assert.equal(leadMatchesQuery(poolOnHiddenLead, '3658242'), false);
    assert.equal(leadMatchesQuery(poolOnHiddenLead, '(412) 365-8242'), false);
    assert.equal(leadMatchesQuery(poolMistakenlyRevealed, '3658242'), false);
    assert.equal(leadMatchesQuery(poolMistakenlyRevealed, '4123658242'), false);
  });
});

describe('leadMatchesDateFilter', () => {
  it('keeps every lead for Any time', () => {
    assert.equal(leadMatchesDateFilter('2026-01-01T12:00:00.000Z', { kind: 'any' }, NOW), true);
  });

  it('filters Today, Last 7 days, and Last 30 days by purchase date', () => {
    const today = new Date(2026, 11, 26, 9, 0, 0).toISOString();
    const sixDaysAgo = new Date(2026, 11, 20, 9, 0, 0).toISOString();
    const eightDaysAgo = new Date(2026, 11, 18, 9, 0, 0).toISOString();
    const twentyNineDaysAgo = new Date(2026, 10, 27, 9, 0, 0).toISOString();
    const thirtyOneDaysAgo = new Date(2026, 10, 25, 9, 0, 0).toISOString();

    assert.equal(leadMatchesDateFilter(today, { kind: 'today' }, NOW), true);
    assert.equal(leadMatchesDateFilter(sixDaysAgo, { kind: 'today' }, NOW), false);

    assert.equal(leadMatchesDateFilter(sixDaysAgo, { kind: '7d' }, NOW), true);
    assert.equal(leadMatchesDateFilter(eightDaysAgo, { kind: '7d' }, NOW), false);

    assert.equal(leadMatchesDateFilter(twentyNineDaysAgo, { kind: '30d' }, NOW), true);
    assert.equal(leadMatchesDateFilter(thirtyOneDaysAgo, { kind: '30d' }, NOW), false);
  });

  it('filters a custom date and a custom date range', () => {
    const dec20 = new Date(2026, 11, 20, 11, 0, 0).toISOString();
    const dec22 = new Date(2026, 11, 22, 11, 0, 0).toISOString();
    const dec24 = new Date(2026, 11, 24, 11, 0, 0).toISOString();

    assert.equal(
      leadMatchesDateFilter(dec22, { kind: 'custom', start: '2026-12-22', end: '2026-12-22' }, NOW),
      true,
    );
    assert.equal(
      leadMatchesDateFilter(dec20, { kind: 'custom', start: '2026-12-22', end: '2026-12-22' }, NOW),
      false,
    );
    assert.equal(
      leadMatchesDateFilter(dec22, { kind: 'custom', start: '2026-12-20', end: '2026-12-24' }, NOW),
      true,
    );
    assert.equal(
      leadMatchesDateFilter(dec24, { kind: 'custom', start: '2026-12-20', end: '2026-12-22' }, NOW),
      false,
    );
  });
});

describe('filterPurchasedLeads', () => {
  it('applies query and date together', () => {
    const rows = [
      lead({ lead_code: 'AAAAA', purchased_at: new Date(2026, 11, 26, 10).toISOString() }),
      lead({ lead_code: 'BBBBB', purchased_at: new Date(2026, 11, 1, 10).toISOString() }),
    ];
    const matched = filterPurchasedLeads(rows, 'AAAAA', { kind: 'today' }, NOW);
    assert.equal(matched.length, 1);
    assert.equal(matched[0]?.lead_code, 'AAAAA');
  });
});
