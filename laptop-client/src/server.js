import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { APP_VERSION, MAX_XLSX_BYTES, SERVER_HOST, SERVER_PORT } from './config.js';
import { AppDatabase } from './database.js';
import { GatewayClient, GatewayError } from './gateway-client.js';
import { readGatewayKey, hasGatewayKey, storeGatewayKey } from './secrets.js';
import { inspectWorkbook } from './excel.js';
import { CampaignService } from './campaign-service.js';
import { CampaignScheduler } from './scheduler.js';
import { readBody, readJson, sendJson, serveStatic } from './http.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDirectory = path.resolve(__dirname, '..', 'public');
const database = new AppDatabase();
const gatewayClient = new GatewayClient({
  getBaseUrl: () => database.getSetting('gateway_url', ''),
  getApiKey: () => readGatewayKey()
});
const campaignService = new CampaignService({ database, gatewayClient });
const scheduler = new CampaignScheduler({
  database,
  campaignService,
  onError(error, campaignId) {
    process.stderr.write(`[${new Date().toISOString()}] ${campaignId} ${error.code || 'ERROR'}\n`);
  }
});
const SUPPORTED_TIMEZONES = new Set(['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura', 'UTC']);

function publicCampaign(campaign) {
  if (!campaign) return null;
  return {
    id: campaign.id,
    name: campaign.name,
    status: campaign.status,
    template: campaign.template,
    phoneColumn: campaign.phone_column,
    simSlot: campaign.sim_slot,
    scheduledAtUtc: campaign.scheduled_at_utc,
    timezoneId: campaign.timezone_id,
    gatewayBatchId: campaign.gateway_batch_id,
    createdAt: campaign.created_at,
    updatedAt: campaign.updated_at,
    terminalAt: campaign.terminal_at,
    error: campaign.error_code ? { code: campaign.error_code, message: campaign.error_message } : null,
    messageCount: campaign.message_count ?? campaign.messages?.length ?? 0,
    sentCount: campaign.sent_count ?? 0,
    failedCount: campaign.failed_count ?? 0,
    messages: campaign.messages?.map((message) => ({
      id: message.id,
      sourceRow: message.source_row,
      phoneMasked: `••••${message.phone.slice(-4)}`,
      renderedMessage: message.rendered_message,
      status: message.status,
      segmentEstimate: message.segment_estimate,
      error: message.error_code ? { code: message.error_code, message: message.error_message } : null
    }))
  };
}

function routeMatch(pathname, pattern) {
  const match = pattern.exec(pathname);
  return match ? match.slice(1).map(decodeURIComponent) : null;
}

async function apiHandler(request, response, url) {
  if (request.method === 'GET' && url.pathname === '/local/api/app') {
    sendJson(response, 200, {
      version: APP_VERSION,
      gatewayUrl: database.getSetting('gateway_url', ''),
      hasApiKey: hasGatewayKey(),
      timezoneId: database.getSetting('timezone_id', 'Asia/Jakarta')
    });
    return true;
  }

  if (request.method === 'PUT' && url.pathname === '/local/api/settings') {
    const body = await readJson(request);
    const gatewayUrl = String(body.gatewayUrl ?? '').trim().replace(/\/$/, '');
    const timezoneId = String(body.timezoneId || 'Asia/Jakarta');
    if (!/^http:\/\/(?:\d{1,3}\.){3}\d{1,3}:\d{1,5}$/.test(gatewayUrl)) {
      throw Object.assign(new Error('Alamat gateway harus berupa HTTP IPv4 dan port.'), { status: 400 });
    }
    if (!SUPPORTED_TIMEZONES.has(timezoneId)) {
      throw Object.assign(new Error('Zona waktu tidak didukung.'), { status: 400 });
    }
    database.setSetting('gateway_url', gatewayUrl);
    database.setSetting('timezone_id', timezoneId);
    if (body.apiKey) storeGatewayKey(String(body.apiKey));
    sendJson(response, 200, { saved: true, hasApiKey: hasGatewayKey() });
    return true;
  }

  if (request.method === 'GET' && url.pathname === '/local/api/gateway-status') {
    sendJson(response, 200, await gatewayClient.status());
    return true;
  }

  if (request.method === 'POST' && url.pathname === '/local/api/send-single') {
    const body = await readJson(request);
    const payload = {
      clientRequestId: randomUUID(),
      to: String(body.to ?? ''),
      message: String(body.message ?? ''),
      simSlot: Number(body.simSlot)
    };
    sendJson(response, 202, await gatewayClient.sendMessage(payload));
    return true;
  }

  if (request.method === 'POST' && url.pathname === '/local/api/import-xlsx') {
    if (request.headers['content-type'] !== 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
      throw Object.assign(new Error('Pilih file XLSX.'), { status: 415 });
    }
    const body = await readBody(request, MAX_XLSX_BYTES);
    sendJson(response, 200, await inspectWorkbook(body));
    return true;
  }

  if (request.method === 'POST' && url.pathname === '/local/api/preview') {
    const body = await readJson(request, 2 * 1024 * 1024);
    sendJson(response, 200, campaignService.preview(body));
    return true;
  }

  if (request.method === 'POST' && url.pathname === '/local/api/campaigns') {
    const body = await readJson(request, 2 * 1024 * 1024);
    const campaign = campaignService.create(body);
    if (body.mode === 'send') {
      try {
        await campaignService.submit(campaign.id);
      } catch {
      }
    }
    sendJson(response, 201, publicCampaign(database.getCampaign(campaign.id)));
    return true;
  }

  if (request.method === 'GET' && url.pathname === '/local/api/campaigns') {
    sendJson(response, 200, { campaigns: database.listCampaigns().map(publicCampaign) });
    return true;
  }

  const campaignRoute = routeMatch(url.pathname, /^\/local\/api\/campaigns\/([^/]+)$/);
  if (request.method === 'GET' && campaignRoute) {
    const campaign = database.getCampaign(campaignRoute[0]);
    if (!campaign) throw Object.assign(new Error('Campaign tidak ditemukan.'), { status: 404 });
    sendJson(response, 200, publicCampaign(campaign));
    return true;
  }

  const actionRoute = routeMatch(url.pathname, /^\/local\/api\/campaigns\/([^/]+)\/(send|cancel)$/);
  if (request.method === 'POST' && actionRoute) {
    const [id, action] = actionRoute;
    const campaign = action === 'cancel' ? await campaignService.cancel(id) : await campaignService.retry(id);
    sendJson(response, 200, publicCampaign(campaign));
    return true;
  }
  const resolveRoute = routeMatch(url.pathname, /^\/local\/api\/campaigns\/([^/]+)\/messages\/([^/]+)\/(mark-sent|requeue)$/);
  if (request.method === 'POST' && resolveRoute) {
    const [campaignId, messageId, action] = resolveRoute;
    const campaign = await campaignService.resolveUnknown(
      campaignId,
      messageId,
      action === 'mark-sent' ? 'mark_sent' : 'requeue'
    );
    sendJson(response, 200, publicCampaign(campaign));
    return true;
  }
  return false;
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || `${SERVER_HOST}:${SERVER_PORT}`}`);
  try {
    if (url.pathname.startsWith('/local/api/')) {
      if (!(await apiHandler(request, response, url))) {
        sendJson(response, 404, { error: { code: 'NOT_FOUND', message: 'Endpoint tidak ditemukan.' } });
      }
      return;
    }
    if (!(await serveStatic(response, publicDirectory, url.pathname))) {
      sendJson(response, 404, { error: { code: 'NOT_FOUND', message: 'Halaman tidak ditemukan.' } });
    }
  } catch (error) {
    const status = error.status && error.status >= 400 && error.status < 600 ? error.status : 400;
    sendJson(response, status, {
      error: {
        code: error instanceof GatewayError ? error.code : error.code || 'REQUEST_FAILED',
        message: error.message || 'Request gagal.',
        details: error.details || null
      }
    });
  }
});

scheduler.start();
server.listen(SERVER_PORT, SERVER_HOST, () => {
  process.stdout.write(`WilliamSMS Control berjalan di http://${SERVER_HOST}:${SERVER_PORT}\n`);
});

function shutdown() {
  scheduler.stop();
  server.close(() => {
    database.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
