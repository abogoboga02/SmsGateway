import { DatabaseSync } from 'node:sqlite';
import { DATABASE_PATH, RETENTION_MS } from './config.js';

export class AppDatabase {
  constructor(databasePath = DATABASE_PATH) {
    this.db = new DatabaseSync(databasePath);
    this.db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
    this.migrate();
  }

  migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS campaigns (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        status TEXT NOT NULL,
        template TEXT NOT NULL,
        phone_column TEXT NOT NULL,
        sim_slot INTEGER NOT NULL,
        scheduled_at_utc TEXT,
        timezone_id TEXT NOT NULL,
        client_request_id TEXT NOT NULL UNIQUE,
        gateway_batch_id TEXT,
        submit_attempts INTEGER NOT NULL DEFAULT 0,
        next_attempt_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        terminal_at TEXT,
        error_code TEXT,
        error_message TEXT
      );
      CREATE TABLE IF NOT EXISTS campaign_messages (
        id TEXT PRIMARY KEY,
        campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
        source_row INTEGER NOT NULL,
        phone TEXT NOT NULL,
        rendered_message TEXT NOT NULL,
        status TEXT NOT NULL,
        gateway_message_id TEXT,
        segment_estimate INTEGER NOT NULL,
        variables_json TEXT NOT NULL,
        error_code TEXT,
        error_message TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_campaign_status ON campaigns(status, scheduled_at_utc, next_attempt_at);
      CREATE INDEX IF NOT EXISTS idx_message_campaign ON campaign_messages(campaign_id);
    `);
  }

  close() {
    this.db.close();
  }

  getSetting(key, fallback = null) {
    return this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value ?? fallback;
  }

  setSetting(key, value) {
    this.db.prepare(`
      INSERT INTO settings (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(key, String(value));
  }

  createCampaign(campaign, messages) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare(`
        INSERT INTO campaigns (
          id, name, status, template, phone_column, sim_slot, scheduled_at_utc,
          timezone_id, client_request_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        campaign.id,
        campaign.name,
        campaign.status,
        campaign.template,
        campaign.phoneColumn,
        campaign.simSlot,
        campaign.scheduledAtUtc,
        campaign.timezoneId,
        campaign.clientRequestId,
        campaign.createdAt,
        campaign.createdAt
      );
      const insertMessage = this.db.prepare(`
        INSERT INTO campaign_messages (
          id, campaign_id, source_row, phone, rendered_message, status,
          segment_estimate, variables_json
        ) VALUES (?, ?, ?, ?, ?, 'draft', ?, ?)
      `);
      for (const message of messages) {
        insertMessage.run(
          message.id,
          campaign.id,
          message.sourceRow,
          message.phone,
          message.renderedMessage,
          message.segmentEstimate,
          JSON.stringify(message.variables)
        );
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    return this.getCampaign(campaign.id);
  }

  getCampaign(id) {
    const campaign = this.db.prepare('SELECT * FROM campaigns WHERE id = ?').get(id);
    if (!campaign) return null;
    const messages = this.db.prepare('SELECT * FROM campaign_messages WHERE campaign_id = ? ORDER BY source_row').all(id);
    return { ...campaign, messages };
  }

  listCampaigns() {
    return this.db.prepare(`
      SELECT c.*,
        COUNT(m.id) AS message_count,
        SUM(CASE WHEN m.status IN ('sent', 'delivered') THEN 1 ELSE 0 END) AS sent_count,
        SUM(CASE WHEN m.status IN ('failed', 'unknown') THEN 1 ELSE 0 END) AS failed_count
      FROM campaigns c
      LEFT JOIN campaign_messages m ON m.campaign_id = c.id
      GROUP BY c.id
      ORDER BY c.created_at DESC
    `).all();
  }

  listDueCampaigns(nowIso) {
    return this.db.prepare(`
      SELECT * FROM campaigns
      WHERE (
        status = 'scheduled' AND scheduled_at_utc <= ?
      ) OR (
        status = 'submitting' AND next_attempt_at IS NOT NULL AND next_attempt_at <= ?
      )
      ORDER BY COALESCE(next_attempt_at, scheduled_at_utc)
    `).all(nowIso, nowIso);
  }

  listActiveGatewayCampaigns() {
    return this.db.prepare(`
      SELECT * FROM campaigns
      WHERE gateway_batch_id IS NOT NULL AND status IN ('accepted', 'running')
    `).all();
  }

  markOverdueScheduledMissed(nowIso) {
    this.db.prepare(`
      UPDATE campaigns
      SET status = 'missed', updated_at = ?, error_code = 'SCHEDULE_MISSED',
          error_message = 'Laptop atau proses scheduler tidak aktif pada waktu kirim.'
      WHERE status = 'scheduled' AND scheduled_at_utc < ?
    `).run(nowIso, nowIso);
  }

  updateCampaign(id, fields) {
    const allowed = new Set([
      'status', 'gateway_batch_id', 'submit_attempts', 'next_attempt_at', 'updated_at',
      'terminal_at', 'error_code', 'error_message'
    ]);
    const entries = Object.entries(fields).filter(([key]) => allowed.has(key));
    if (entries.length === 0) return;
    const assignments = entries.map(([key]) => `${key} = ?`).join(', ');
    this.db.prepare(`UPDATE campaigns SET ${assignments} WHERE id = ?`).run(...entries.map(([, value]) => value), id);
  }

  syncGatewayMessages(campaignId, messages) {
    const update = this.db.prepare(`
      UPDATE campaign_messages
      SET status = ?, gateway_message_id = ?, error_code = ?, error_message = ?
      WHERE campaign_id = ? AND id = ?
    `);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const message of messages) {
        update.run(
          message.status,
          message.id ?? null,
          message.error?.code ?? null,
          message.error?.message ?? null,
          campaignId,
          message.clientMessageId
        );
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  cancelCampaign(id, nowIso) {
    const campaign = this.getCampaign(id);
    if (!campaign) return null;
    if (['completed', 'partial_failed', 'failed', 'cancelled'].includes(campaign.status)) {
      return campaign;
    }
    this.db.prepare(`
      UPDATE campaigns SET status = 'cancelled', updated_at = ?, terminal_at = ? WHERE id = ?
    `).run(nowIso, nowIso, id);
    this.db.prepare(`
      UPDATE campaign_messages SET status = 'cancelled'
      WHERE campaign_id = ? AND status IN ('draft', 'queued')
    `).run(id);
    return this.getCampaign(id);
  }

  cleanup(now = Date.now()) {
    const cutoff = new Date(now - RETENTION_MS).toISOString();
    return this.db.prepare(`
      DELETE FROM campaigns
      WHERE terminal_at IS NOT NULL AND terminal_at < ?
        AND status IN ('completed', 'partial_failed', 'failed', 'cancelled')
    `).run(cutoff).changes;
  }
}

