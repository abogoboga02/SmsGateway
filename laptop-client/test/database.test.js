import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AppDatabase } from '../src/database.js';

function withDatabase(run) {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'williamsms-test-'));
  const database = new AppDatabase(path.join(directory, 'test.db'));
  try {
    return run(database);
  } finally {
    database.close();
    rmSync(directory, { recursive: true, force: true });
  }
}

test('persists a campaign and its messages atomically', () => withDatabase((database) => {
  const campaign = database.createCampaign({
    id: 'campaign_1', name: 'Uji', status: 'scheduled', template: 'Halo {Nama}',
    phoneColumn: 'Nomor', simSlot: 1, scheduledAtUtc: '2026-09-22T07:30:00.000Z',
    timezoneId: 'Asia/Jakarta', clientRequestId: 'request_1', createdAt: '2026-09-22T06:00:00.000Z'
  }, [{
    id: 'row_1', sourceRow: 2, phone: '+6281234567890', renderedMessage: 'Halo Ridwan',
    segmentEstimate: 1, variables: { Nama: 'Ridwan', Nomor: '081234567890' }
  }]);
  assert.equal(campaign.messages.length, 1);
  assert.equal(campaign.messages[0].phone, '+6281234567890');
}));

test('marks an overdue schedule missed without submitting it', () => withDatabase((database) => {
  database.createCampaign({
    id: 'campaign_2', name: 'Lewat', status: 'scheduled', template: 'Halo', phoneColumn: 'Nomor',
    simSlot: 1, scheduledAtUtc: '2026-09-22T06:00:00.000Z', timezoneId: 'Asia/Jakarta',
    clientRequestId: 'request_2', createdAt: '2026-09-22T05:00:00.000Z'
  }, [{
    id: 'row_2', sourceRow: 2, phone: '+6281234567890', renderedMessage: 'Halo',
    segmentEstimate: 1, variables: { Nomor: '081234567890' }
  }]);
  database.markOverdueScheduledMissed('2026-09-22T07:00:00.000Z');
  assert.equal(database.getCampaign('campaign_2').status, 'missed');
}));
