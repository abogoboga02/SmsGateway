export class GatewayError extends Error {
  constructor(message, { code = 'GATEWAY_ERROR', status = 502, details = null } = {}) {
    super(message);
    this.name = 'GatewayError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export class GatewayClient {
  constructor({ getBaseUrl, getApiKey, timeoutMs = 10_000 }) {
    this.getBaseUrl = getBaseUrl;
    this.getApiKey = getApiKey;
    this.timeoutMs = timeoutMs;
  }

  async request(path, { method = 'GET', body = null, idempotencyKey = null } = {}) {
    const baseUrl = this.getBaseUrl();
    const apiKey = this.getApiKey();
    if (!baseUrl || !apiKey) {
      throw new GatewayError('Alamat gateway dan API key belum dikonfigurasi.', { code: 'NOT_CONFIGURED', status: 400 });
    }
    const headers = { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' };
    if (body !== null) headers['Content-Type'] = 'application/json';
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

    let response;
    try {
      response = await fetch(new URL(path, baseUrl), {
        method,
        headers,
        body: body === null ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs)
      });
    } catch (error) {
      throw new GatewayError('Gateway Android tidak dapat dihubungi.', {
        code: error.name === 'TimeoutError' ? 'GATEWAY_TIMEOUT' : 'GATEWAY_OFFLINE'
      });
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new GatewayError('Gateway mengembalikan respons yang tidak valid.', {
        code: 'INVALID_GATEWAY_RESPONSE',
        status: 502
      });
    }
    if (!response.ok) {
      throw new GatewayError(payload.error?.message || `Gateway menolak request dengan status ${response.status}.`, {
        code: payload.error?.code || 'GATEWAY_REJECTED',
        status: response.status,
        details: payload.error?.details ?? null
      });
    }
    return payload;
  }

  status() {
    return this.request('/api/v1/status');
  }

  sendMessage(payload) {
    return this.request('/api/v1/messages', {
      method: 'POST',
      body: payload,
      idempotencyKey: payload.clientRequestId
    });
  }

  sendBatch(payload) {
    return this.request('/api/v1/batches', {
      method: 'POST',
      body: payload,
      idempotencyKey: payload.clientRequestId
    });
  }

  batchStatus(batchId) {
    return this.request(`/api/v1/batches/${encodeURIComponent(batchId)}`);
  }

  cancelBatch(batchId) {
    return this.request(`/api/v1/batches/${encodeURIComponent(batchId)}/cancel`, { method: 'POST' });
  }

  resolveUnknown(messageId, action) {
    return this.request(`/api/v1/messages/${encodeURIComponent(messageId)}/resolve`, {
      method: 'POST',
      body: { action }
    });
  }
}
