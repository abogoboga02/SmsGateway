import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { SECRET_PATH } from './config.js';

const PROTECT_COMMAND = `
Add-Type -AssemblyName System.Security
$bytes = [Convert]::FromBase64String($env:WILLIAMSMS_SECRET_INPUT)
$protected = [Security.Cryptography.ProtectedData]::Protect($bytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
[Convert]::ToBase64String($protected)
`;

const UNPROTECT_COMMAND = `
Add-Type -AssemblyName System.Security
$bytes = [Convert]::FromBase64String($env:WILLIAMSMS_SECRET_INPUT)
$plain = [Security.Cryptography.ProtectedData]::Unprotect($bytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
[Convert]::ToBase64String($plain)
`;

function runPowerShell(command, encodedInput) {
  if (process.platform !== 'win32') {
    throw new Error('Penyimpanan API key hanya didukung pada Windows.');
  }
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
    encoding: 'utf8',
    windowsHide: true,
    env: { ...process.env, WILLIAMSMS_SECRET_INPUT: encodedInput }
  });
  if (result.status !== 0) {
    throw new Error('Windows DPAPI gagal memproses API key.');
  }
  return result.stdout.trim();
}

export function storeGatewayKey(key) {
  if (!key || key.length < 20) {
    throw new Error('API key terlalu pendek.');
  }
  const encodedKey = Buffer.from(key, 'utf8').toString('base64');
  writeFileSync(SECRET_PATH, runPowerShell(PROTECT_COMMAND, encodedKey), { encoding: 'utf8', mode: 0o600 });
}

export function readGatewayKey() {
  if (!existsSync(SECRET_PATH)) {
    return null;
  }
  const encodedPlaintext = runPowerShell(UNPROTECT_COMMAND, readFileSync(SECRET_PATH, 'utf8').trim());
  return Buffer.from(encodedPlaintext, 'base64').toString('utf8');
}

export function hasGatewayKey() {
  return existsSync(SECRET_PATH);
}
