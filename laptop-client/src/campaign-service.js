import { randomUUID } from 'node:crypto';
import { SCHEDULER_RETRY_DELAYS_MS } from './config.js';
import { prepareCampaign } from './template.js';
import { zonedDateTimeToUtc } from './time.js';

const TERMINAL = new Set(['completed', 'partial_failed', 'failed', 'cancelled']);

function nowIso() {
  return new Date().toISOString();
}

export class CampaignService {
  constructor({ database, gatewayClient }) {
    this.database = database;
    this.gatewayClient = gatewayClient;
  }

  preview(input) {
    return prepareCampaign(input);
  }

  create(input) {
    const name = String(input.name ?? '').trim();
    if (!name) throw new Error('Nama campaign wajib diisi.');
    if (![1, 2].includes(Number(input.simSlot))) throw new Error('Pilih SIM 1 atau SIM 2.');
    if (!['send', 'schedule'].includes(input.mode)) throw new Error('Mode campaign tidak valid.');

    const prepared = prepareCampaign(input);
    if (prepared.errors.length > 0) {
      const error = new Error('Campaign memiliki data yang belum valid.');
      error.details = prepared.errors;
      throw error;
    }
    if (prepared.messages.length === 0) throw new Error('Tidak ada penerima valid.');

    let scheduledAtUtc = null;
    let status = 'submitting';
    if (input.mode === 'schedule') {
      scheduledAtUtc = zonedDateTimeToUtc(input.scheduledLocal, input.timezoneId || 'Asia/Jakarta');
      if (Date.parse(scheduledAtUtc) <= Date.now()) throw new Error('Waktu jadwal harus berada di masa depan.');
      status = 'scheduled';
    }
    const id = `campaign_${randomUUID()}`;
    const createdAt = nowIso();
    return this.database.createCampaign(
      {
        id,
        name,
        status,
        template: input.template,
        phoneColumn: input.phoneColumn,
        simSlot: Number(input.simSlot),
        scheduledAtUtc,
        timezoneId: input.timezoneId || 'Asia/Jakarta',
        clientRequestId: randomUUID(),
        createdAt
      },
      prepared.messages.map((message) => ({ ...message, id: `row_${randomUUID()}` }))
    );
  }

  async submit(campaignId) {
    const campaign = this.database.getCampaign(campaignId);
    if (!campaign) throw new Error('Campaign tidak ditemukan.');
    if (campaign.gateway_batch_id) return campaign;
    if (TERMINAL.has(campaign.status)) throw new Error('Campaign sudah selesai dan tidak dapat dikirim ulang otomatis.');

    const timestamp = nowIso();
    this.database.updateCampaign(campaign.id, {
      status: 'submitting',
      updated_at: timestamp,
      error_code: null,
      error_message: null
    });
    try {
      const response = await this.gatewayClient.sendBatch({
        clientRequestId: campaign.client_request_id,
        campaignId: campaign.id,
        simSlot: campaign.sim_slot,
        messages: campaign.messages.map((message) => ({
          clientMessageId: message.id,
          to: message.phone,
          message: message.rendered_message
        }))
      });
      this.database.updateCampaign(campaign.id, {
        status: 'accepted',
        gateway_batch_id: response.id,
        updated_at: nowIso(),
        next_attempt_at: null,
        error_code: null,
        error_message: null
      });
      return this.database.getCampaign(campaign.id);
    } catch (error) {
      const attempts = campaign.submit_attempts + 1;
      const delay = SCHEDULER_RETRY_DELAYS_MS[attempts];
      if (delay === undefined) {
        const terminalAt = nowIso();
        this.database.updateCampaign(campaign.id, {
          status: 'failed',
          submit_attempts: attempts,
          updated_at: terminalAt,
          terminal_at: terminalAt,
          next_attempt_at: null,
          error_code: error.code || 'SUBMISSION_FAILED',
          error_message: error.message
        });
      } else {
        this.database.updateCampaign(campaign.id, {
          status: 'submitting',
          submit_attempts: attempts,
          updated_at: nowIso(),
          next_attempt_at: new Date(Date.now() + delay).toISOString(),
          error_code: error.code || 'SUBMISSION_RETRY',
          error_message: error.message
        });
      }
      throw error;
    }
  }

  async retry(campaignId) {
    const campaign = this.database.getCampaign(campaignId);
    if (!campaign) throw new Error('Campaign tidak ditemukan.');
    if (campaign.gateway_batch_id) return this.sync(campaignId);
    if (!['missed', 'failed'].includes(campaign.status)) return this.submit(campaignId);
    this.database.updateCampaign(campaignId, {
      status: 'submitting',
      submit_attempts: 0,
      next_attempt_at: null,
      terminal_at: null,
      updated_at: nowIso(),
      error_code: null,
      error_message: null
    });
    return this.submit(campaignId);
  }

  async sync(campaignId) {
    const campaign = this.database.getCampaign(campaignId);
    if (!campaign?.gateway_batch_id) return campaign;
    const gateway = await this.gatewayClient.batchStatus(campaign.gateway_batch_id);
    this.database.syncGatewayMessages(campaign.id, gateway.messages || []);
    const terminalAt = TERMINAL.has(gateway.status) ? nowIso() : null;
    this.database.updateCampaign(campaign.id, {
      status: gateway.status,
      updated_at: nowIso(),
      terminal_at: terminalAt
    });
    return this.database.getCampaign(campaign.id);
  }

  async cancel(campaignId) {
    const campaign = this.database.getCampaign(campaignId);
    if (!campaign) throw new Error('Campaign tidak ditemukan.');
    if (campaign.gateway_batch_id && !TERMINAL.has(campaign.status)) {
      await this.gatewayClient.cancelBatch(campaign.gateway_batch_id);
    }
    return this.database.cancelCampaign(campaignId, nowIso());
  }

  async resolveUnknown(campaignId, localMessageId, action) {
    const campaign = this.database.getCampaign(campaignId);
    if (!campaign?.gateway_batch_id) throw new Error('Campaign belum diterima gateway.');
    const message = campaign.messages.find((item) => item.id === localMessageId);
    if (!message?.gateway_message_id || message.status !== 'unknown') {
      throw new Error('Pesan unknown tidak ditemukan.');
    }
    await this.gatewayClient.resolveUnknown(message.gateway_message_id, action);
    return this.sync(campaignId);
  }
}
