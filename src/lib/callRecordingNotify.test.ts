import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isCallReminderNotification,
  parseCallReminderTarget,
} from './callReminderMatch.ts';

describe('call_recording push', () => {
  it('opens the purchased lead from a call_recording payload', () => {
    const data = {
      type: 'call_recording',
      purchaseId: 'purch-1',
      leadId: 'lead-1',
      leadCode: '4IV12',
      callId: 'call-1',
      url: 'leadco://purchases/purch-1',
      screen: 'LeadDetail',
    };
    assert.equal(isCallReminderNotification(data, 'Call recorded'), true);
    assert.deepEqual(parseCallReminderTarget(data), {
      purchaseId: 'purch-1',
      leadId: 'lead-1',
      leadCode: '4IV12',
    });
  });

  it('still recognizes a call_reminder payload', () => {
    assert.equal(
      isCallReminderNotification({ type: 'call_reminder', purchaseId: 'p', leadId: 'l' }, 'Call your new lead'),
      true,
    );
  });
});
