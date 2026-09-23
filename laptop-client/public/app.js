const state = {
  app: null,
  workbook: null,
  preview: null,
  previewPage: 0
};
const PREVIEW_PAGE_SIZE = 20;

const byId = (id) => document.getElementById(id);

async function request(path, options = {}) {
  const response = await fetch(path, options);
  const payload = await response.json().catch(() => ({ error: { message: 'Respons server tidak dapat dibaca.' } }));
  if (!response.ok) {
    const error = new Error(payload.error?.message || 'Request gagal.');
    error.details = payload.error?.details;
    throw error;
  }
  return payload;
}

function showMessage(element, message, kind = 'normal') {
  element.textContent = message;
  element.hidden = false;
  element.className = `state-message${kind === 'error' ? ' state-error' : kind === 'warning' ? ' state-warning' : ''}`;
}

function hideMessage(element) {
  element.hidden = true;
  element.textContent = '';
}

function setPanel(name) {
  document.querySelectorAll('.panel').forEach((panel) => {
    const visible = panel.id === `panel-${name}`;
    panel.hidden = !visible;
    panel.classList.toggle('is-visible', visible);
  });
  document.querySelectorAll('.nav-button').forEach((button) => {
    const active = button.dataset.panel === name;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-current', active ? 'page' : 'false');
  });
  byId(`panel-${name}`).querySelector('h1')?.focus?.({ preventScroll: true });
  if (name === 'history') void loadHistory();
}

async function loadApp() {
  state.app = await request('/local/api/app');
  byId('gateway-url').value = state.app.gatewayUrl;
  byId('timezone-id').value = state.app.timezoneId;
  byId('schedule-timezone').textContent = state.app.timezoneId;
  if (!state.app.hasApiKey) {
    showMessage(byId('settings-result'), 'Masukkan API key dari aplikasi Android sebelum mengirim SMS.', 'warning');
  }
}

async function loadGatewayStatus() {
  const loading = byId('status-loading');
  const error = byId('status-error');
  const details = byId('status-details');
  loading.hidden = false;
  error.hidden = true;
  details.hidden = true;
  try {
    const status = await request('/local/api/gateway-status');
    byId('status-gateway').textContent = status.gatewayStatus || status.status || 'Berjalan';
    byId('status-address').textContent = `${status.ipAddress || '-'}:${status.port || 8080}`;
    byId('status-queue').textContent = String(status.queueCount ?? 0);
    byId('status-sims').textContent = (status.sims || []).map((sim) => `SIM ${sim.slot}: ${sim.carrierName || 'Aktif'}`).join(', ') || 'Tidak ada SIM aktif';
    byId('status-version').textContent = status.version || '-';
    details.hidden = false;
    byId('gateway-indicator').textContent = 'Gateway terhubung';
    byId('gateway-indicator').className = 'status-block status-online';
  } catch (requestError) {
    showMessage(error, `${requestError.message} Periksa alamat, API key, Wi-Fi, dan status gateway Android.`, 'error');
    byId('gateway-indicator').textContent = 'Gateway offline';
    byId('gateway-indicator').className = 'status-block status-offline';
  } finally {
    loading.hidden = true;
  }
}

async function submitSingle(event) {
  event.preventDefault();
  const result = byId('single-result');
  showMessage(result, 'Mengirim request ke gateway...');
  try {
    const payload = await request('/local/api/send-single', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to: byId('single-phone').value,
        message: byId('single-message').value,
        simSlot: Number(byId('single-sim').value)
      })
    });
    showMessage(result, `Pesan diterima antrean dengan ID ${payload.id}. Status saat ini: ${payload.status}.`);
  } catch (error) {
    showMessage(result, error.message, 'error');
  }
}

function currentSheet() {
  return state.workbook?.sheets.find((sheet) => sheet.name === byId('sheet-select').value) || null;
}

function selectSheet() {
  const sheet = currentSheet();
  const headerRow = byId('header-row');
  headerRow.replaceChildren();
  if (!sheet || sheet.rawRows.length === 0) {
    headerRow.disabled = true;
    headerRow.append(new Option('Sheet tidak memiliki data', ''));
    populateSheet();
    return;
  }
  for (const row of sheet.rawRows) {
    const summary = row.values.filter((value) => value !== null && value !== undefined && String(value).trim() !== '').slice(0, 3).join(' | ');
    headerRow.append(new Option(`Baris ${row.rowNumber}: ${summary}`, String(row.rowNumber)));
  }
  headerRow.disabled = false;
  headerRow.value = String(sheet.headerRowNumber);
  populateSheet();
}

function applySelectedHeader(sheet) {
  const selectedRow = Number(byId('header-row').value);
  const header = sheet.rawRows.find((row) => row.rowNumber === selectedRow);
  if (!header) return;
  sheet.headerRowNumber = selectedRow;
  sheet.headers = header.values.map((value) => String(value ?? '').trim());
  sheet.rows = sheet.rawRows
    .filter((row) => row.rowNumber > selectedRow)
    .map((row) => {
      const record = { __rowNumber: row.rowNumber };
      let hasValue = false;
      sheet.headers.forEach((name, index) => {
        const value = row.values[index] ?? null;
        record[name] = value;
        if (value !== null && value !== undefined && String(value).trim() !== '') hasValue = true;
      });
      return hasValue ? record : null;
    })
    .filter(Boolean)
    .slice(0, 101);
}

function invalidatePreview() {
  state.preview = null;
  state.previewPage = 0;
  byId('preview-section').hidden = true;
  byId('submit-campaign').disabled = true;
  hideMessage(byId('preview-state'));
}

function renderPreviewPage() {
  const messages = state.preview?.messages || [];
  const pageCount = Math.max(1, Math.ceil(messages.length / PREVIEW_PAGE_SIZE));
  state.previewPage = Math.min(Math.max(0, state.previewPage), pageCount - 1);
  const start = state.previewPage * PREVIEW_PAGE_SIZE;
  const body = byId('preview-rows');
  body.replaceChildren();
  for (const row of messages.slice(start, start + PREVIEW_PAGE_SIZE)) {
    const tableRow = document.createElement('tr');
    for (const value of [row.sourceRow, row.phone, row.renderedMessage, `${row.segmentEstimate} (${row.encoding})`]) {
      const cell = document.createElement('td');
      cell.textContent = String(value);
      tableRow.append(cell);
    }
    body.append(tableRow);
  }
  byId('preview-page-status').textContent = `Halaman ${state.previewPage + 1} dari ${pageCount}`;
  byId('preview-previous').disabled = state.previewPage === 0;
  byId('preview-next').disabled = state.previewPage >= pageCount - 1;
}

function populateSheet() {
  const sheet = currentSheet();
  const phoneColumn = byId('phone-column');
  const tokenList = byId('token-buttons');
  phoneColumn.replaceChildren();
  tokenList.replaceChildren();
  if (sheet) applySelectedHeader(sheet);
  if (!sheet || sheet.headers.length === 0) {
    phoneColumn.disabled = true;
    phoneColumn.append(new Option('Sheet tidak memiliki header', ''));
    const message = document.createElement('p');
    message.className = 'muted-text';
    message.textContent = 'Pilih sheet yang memiliki data.';
    tokenList.append(message);
    return;
  }
  phoneColumn.disabled = false;
  phoneColumn.append(new Option('Pilih kolom nomor', ''));
  for (const header of sheet.headers) {
    phoneColumn.append(new Option(header, header));
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'token-button';
    button.textContent = header;
    button.addEventListener('click', () => insertToken(header));
    tokenList.append(button);
  }
  byId('preview-button').disabled = false;
  invalidatePreview();
}

function insertToken(header) {
  const textarea = byId('campaign-template');
  const token = `{${header}}`;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  textarea.setRangeText(token, start, end, 'end');
  textarea.focus();
  invalidatePreview();
}

async function importXlsx(event) {
  const file = event.target.files[0];
  if (!file) return;
  invalidatePreview();
  showMessage(byId('preview-state'), 'Membaca workbook...');
  try {
    state.workbook = await request('/local/api/import-xlsx', {
      method: 'POST',
      headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      body: await file.arrayBuffer()
    });
    const select = byId('sheet-select');
    select.replaceChildren(new Option('Pilih sheet', ''));
    for (const sheet of state.workbook.sheets) select.append(new Option(sheet.name, sheet.name));
    select.disabled = false;
    hideMessage(byId('preview-state'));
  } catch (error) {
    showMessage(byId('preview-state'), error.message, 'error');
  }
}

function campaignInput(mode = null) {
  const sheet = currentSheet();
  return {
    name: byId('campaign-name').value,
    headers: sheet?.headers || [],
    rows: sheet?.rows || [],
    phoneColumn: byId('phone-column').value,
    template: byId('campaign-template').value,
    simSlot: Number(byId('campaign-sim').value),
    mode: mode || document.querySelector('input[name="send-mode"]:checked').value,
    scheduledLocal: byId('schedule-time').value,
    timezoneId: state.app?.timezoneId || 'Asia/Jakarta'
  };
}

async function previewCampaign() {
  const message = byId('preview-state');
  showMessage(message, 'Memeriksa semua baris...');
  try {
    const preview = await request('/local/api/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(campaignInput('send'))
    });
    state.preview = preview;
    state.previewPage = 0;
    renderPreviewPage();
    byId('preview-summary-text').textContent = `${preview.messages.length} penerima, estimasi ${preview.totalSegments} segmen SMS.`;
    const duplicates = byId('duplicate-list');
    if (preview.duplicates.length > 0) {
      showMessage(duplicates, `${preview.duplicates.length} nomor duplikat dilewati: baris ${preview.duplicates.map((item) => item.sourceRow).join(', ')}.`, 'warning');
    } else {
      hideMessage(duplicates);
    }
    byId('preview-section').hidden = false;
    if (preview.errors.length > 0) {
      showMessage(message, preview.errors.map((item) => `Baris ${item.sourceRow ?? '-'}: ${item.message}`).join(' '), 'error');
      byId('submit-campaign').disabled = true;
    } else if (preview.messages.length === 0) {
      showMessage(message, 'Tidak ada penerima valid untuk dikirim.', 'error');
      byId('submit-campaign').disabled = true;
    } else {
      showMessage(message, 'Semua baris valid. Periksa preview sebelum melanjutkan.');
      byId('submit-campaign').disabled = false;
    }
  } catch (error) {
    state.preview = null;
    showMessage(message, error.message, 'error');
    byId('submit-campaign').disabled = true;
  }
}

async function submitCampaign(event) {
  event.preventDefault();
  if (!state.preview || state.preview.errors.length > 0) {
    showMessage(byId('preview-state'), 'Periksa preview kembali sebelum mengirim.', 'error');
    return;
  }
  const mode = document.querySelector('input[name="send-mode"]:checked').value;
  const action = mode === 'schedule' ? 'menjadwalkan' : 'mengirim';
  const confirmed = window.confirm(`Anda akan ${action} ${state.preview.messages.length} SMS dengan estimasi ${state.preview.totalSegments} segmen. Lanjutkan?`);
  if (!confirmed) return;
  showMessage(byId('preview-state'), mode === 'schedule' ? 'Menyimpan jadwal...' : 'Mengirim batch ke gateway...');
  try {
    const campaign = await request('/local/api/campaigns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(campaignInput(mode))
    });
    showMessage(byId('preview-state'), `Campaign ${campaign.name} disimpan dengan status ${campaign.status}.`);
    setPanel('history');
  } catch (error) {
    const details = Array.isArray(error.details) ? ` ${error.details.map((item) => `Baris ${item.sourceRow}: ${item.message}`).join(' ')}` : '';
    showMessage(byId('preview-state'), `${error.message}${details}`, 'error');
  }
}

function statusLabel(status) {
  const labels = {
    draft: 'Draft', scheduled: 'Terjadwal', missed: 'Jadwal terlewat', submitting: 'Menghubungi gateway',
    accepted: 'Diterima gateway', running: 'Sedang dikirim', completed: 'Selesai',
    partial_failed: 'Selesai dengan kegagalan', failed: 'Gagal', cancelled: 'Dibatalkan'
  };
  return labels[status] || status;
}

async function campaignAction(id, action) {
  try {
    await request(`/local/api/campaigns/${encodeURIComponent(id)}/${action}`, { method: 'POST' });
    await loadHistory();
  } catch (error) {
    showMessage(byId('history-error'), error.message, 'error');
  }
}

async function campaignMessageAction(campaignId, messageId, action) {
  if (action === 'requeue' && !window.confirm('SMS mungkin sudah terkirim. Masukkan ulang dengan risiko duplikat?')) return;
  try {
    await request(`/local/api/campaigns/${encodeURIComponent(campaignId)}/messages/${encodeURIComponent(messageId)}/${action}`, { method: 'POST' });
    await loadHistory();
  } catch (error) {
    showMessage(byId('history-error'), error.message, 'error');
  }
}

async function loadCampaignDetails(campaignId, container) {
  container.textContent = 'Memuat pesan...';
  try {
    const campaign = await request(`/local/api/campaigns/${encodeURIComponent(campaignId)}`);
    container.replaceChildren();
    container.className = 'message-list';
    for (const message of campaign.messages) {
      const item = document.createElement('div');
      item.className = 'message-item';
      const meta = document.createElement('p');
      meta.textContent = `Baris ${message.sourceRow}, ${message.phoneMasked}, status ${message.status}, estimasi ${message.segmentEstimate} segmen`;
      const body = document.createElement('p');
      body.textContent = message.renderedMessage;
      item.append(meta, body);
      if (message.status === 'unknown') {
        const actions = document.createElement('div');
        actions.className = 'campaign-actions';
        const markSent = document.createElement('button');
        markSent.type = 'button';
        markSent.className = 'campaign-action';
        markSent.textContent = 'Tandai selesai';
        markSent.addEventListener('click', () => void campaignMessageAction(campaign.id, message.id, 'mark-sent'));
        const requeue = document.createElement('button');
        requeue.type = 'button';
        requeue.className = 'campaign-action';
        requeue.textContent = 'Masukkan ulang';
        requeue.addEventListener('click', () => void campaignMessageAction(campaign.id, message.id, 'requeue'));
        actions.append(markSent, requeue);
        item.append(actions);
      }
      container.append(item);
    }
  } catch (error) {
    container.textContent = error.message;
    container.className = 'state-message state-error';
  }
}

async function loadHistory() {
  byId('history-loading').hidden = false;
  byId('history-empty').hidden = true;
  byId('history-error').hidden = true;
  const list = byId('campaign-list');
  list.replaceChildren();
  try {
    const payload = await request('/local/api/campaigns');
    if (payload.campaigns.length === 0) {
      byId('history-empty').hidden = false;
      return;
    }
    for (const campaign of payload.campaigns) {
      const article = document.createElement('article');
      article.className = 'campaign-item';
      const header = document.createElement('div');
      header.className = 'campaign-header';
      const title = document.createElement('h2');
      title.textContent = campaign.name;
      const status = document.createElement('span');
      status.className = `status-block ${['failed', 'partial_failed', 'missed'].includes(campaign.status) ? 'status-offline' : 'status-online'}`;
      status.textContent = statusLabel(campaign.status);
      header.append(title, status);
      const meta = document.createElement('p');
      meta.className = 'campaign-meta';
      const schedule = campaign.scheduledAtUtc ? `, jadwal ${new Date(campaign.scheduledAtUtc).toLocaleString('id-ID', { timeZone: campaign.timezoneId })}` : '';
      meta.textContent = `${campaign.messageCount} penerima, SIM ${campaign.simSlot}${schedule}`;
      article.append(header, meta);
      if (campaign.error) {
        const error = document.createElement('p');
        error.className = 'state-message state-error';
        error.textContent = `${campaign.error.code}: ${campaign.error.message}`;
        article.append(error);
      }
      const actions = document.createElement('div');
      actions.className = 'campaign-actions';
      const details = document.createElement('button');
      details.type = 'button';
      details.className = 'campaign-action';
      details.textContent = 'Lihat pesan';
      const detailContainer = document.createElement('div');
      detailContainer.hidden = true;
      details.addEventListener('click', () => {
        detailContainer.hidden = !detailContainer.hidden;
        details.textContent = detailContainer.hidden ? 'Lihat pesan' : 'Tutup pesan';
        if (!detailContainer.hidden && detailContainer.childElementCount === 0) {
          void loadCampaignDetails(campaign.id, detailContainer);
        }
      });
      actions.append(details);
      if (['missed', 'failed'].includes(campaign.status) && !campaign.gatewayBatchId) {
        const send = document.createElement('button');
        send.type = 'button';
        send.className = 'campaign-action';
        send.textContent = 'Kirim sekarang';
        send.addEventListener('click', () => void campaignAction(campaign.id, 'send'));
        actions.append(send);
      }
      if (!['completed', 'partial_failed', 'failed', 'cancelled'].includes(campaign.status)) {
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = 'campaign-action';
        cancel.textContent = 'Batalkan sisa antrean';
        cancel.addEventListener('click', () => void campaignAction(campaign.id, 'cancel'));
        actions.append(cancel);
      }
      if (actions.childElementCount > 0) article.append(actions);
      article.append(detailContainer);
      list.append(article);
    }
  } catch (error) {
    showMessage(byId('history-error'), `${error.message} Coba muat ulang.`, 'error');
  } finally {
    byId('history-loading').hidden = true;
  }
}

async function saveSettings(event) {
  event.preventDefault();
  const result = byId('settings-result');
  showMessage(result, 'Menyimpan pengaturan...');
  try {
    const payload = await request('/local/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gatewayUrl: byId('gateway-url').value,
        apiKey: byId('api-key').value,
        timezoneId: byId('timezone-id').value
      })
    });
    byId('api-key').value = '';
    showMessage(result, payload.hasApiKey ? 'Pengaturan tersimpan. API key tersedia.' : 'Alamat tersimpan. API key belum tersedia.', payload.hasApiKey ? 'normal' : 'warning');
    await loadApp();
    await loadGatewayStatus();
  } catch (error) {
    showMessage(result, error.message, 'error');
  }
}

function bindEvents() {
  document.querySelectorAll('.nav-button').forEach((button) => button.addEventListener('click', () => setPanel(button.dataset.panel)));
  byId('refresh-status').addEventListener('click', () => void loadGatewayStatus());
  byId('single-form').addEventListener('submit', submitSingle);
  byId('xlsx-file').addEventListener('change', importXlsx);
  byId('sheet-select').addEventListener('change', selectSheet);
  byId('header-row').addEventListener('change', populateSheet);
  byId('phone-column').addEventListener('change', invalidatePreview);
  byId('campaign-template').addEventListener('input', invalidatePreview);
  byId('campaign-sim').addEventListener('change', invalidatePreview);
  byId('preview-button').addEventListener('click', () => void previewCampaign());
  byId('preview-previous').addEventListener('click', () => { state.previewPage -= 1; renderPreviewPage(); });
  byId('preview-next').addEventListener('click', () => { state.previewPage += 1; renderPreviewPage(); });
  byId('campaign-form').addEventListener('submit', submitCampaign);
  byId('refresh-history').addEventListener('click', () => void loadHistory());
  byId('settings-form').addEventListener('submit', saveSettings);
  document.querySelectorAll('input[name="send-mode"]').forEach((radio) => radio.addEventListener('change', () => {
    const scheduled = radio.checked && radio.value === 'schedule';
    if (scheduled) {
      byId('schedule-time-label').hidden = false;
      byId('schedule-time').required = true;
      byId('submit-campaign').textContent = 'Simpan jadwal campaign';
    } else if (radio.checked) {
      byId('schedule-time-label').hidden = true;
      byId('schedule-time').required = false;
      byId('submit-campaign').textContent = 'Simpan dan kirim campaign';
    }
  }));
}

bindEvents();
try {
  await loadApp();
  await loadGatewayStatus();
} catch (error) {
  showMessage(byId('status-error'), error.message, 'error');
}
