import path from 'node:path';
import os from 'node:os';
import { mkdirSync } from 'node:fs';

export const APP_VERSION = '0.1.0';
export const SERVER_HOST = '127.0.0.1';
export const SERVER_PORT = 8787;
export const MAX_XLSX_BYTES = 5 * 1024 * 1024;
export const MAX_CAMPAIGN_MESSAGES = 100;
export const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
export const SCHEDULER_RETRY_DELAYS_MS = [0, 30_000, 60_000, 120_000, 240_000];

function defaultDataDirectory() {
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    return path.join(process.env.LOCALAPPDATA, 'WilliamSMS');
  }
  return path.join(os.homedir(), '.williamsms');
}

export const DATA_DIRECTORY = process.env.WILLIAMSMS_DATA_DIR || defaultDataDirectory();
mkdirSync(DATA_DIRECTORY, { recursive: true });
export const DATABASE_PATH = path.join(DATA_DIRECTORY, 'williamsms.db');
export const SECRET_PATH = path.join(DATA_DIRECTORY, 'gateway-key.dpapi');

