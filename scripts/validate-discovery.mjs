#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Validate parsed Matrix discovery data without making network requests. */
export function validateDiscovery(type, data) {
  const errors = [];
  const warnings = [];
  const result = () => ({ valid: errors.length === 0, errors, warnings });
  if (!['client', 'server'].includes(type)) {
    errors.push('Nieznany typ pliku: wybierz client albo server.');
    return result();
  }
  if (!object(data)) {
    errors.push('Dokument JSON musi być obiektem.');
    return result();
  }
  const known = type === 'client' ? ['m.homeserver', 'm.identity_server', 'org.matrix.msc3575.proxy'] : ['m.server'];
  for (const key of Object.keys(data)) {
    if (!known.includes(key)) warnings.push(`Dodatkowe pole: ${key}.`);
  }
  if (type === 'server') {
    const value = data['m.server'];
    const match = typeof value === 'string' && value.match(/^(\[[^\]]+\]|[^:]+):([0-9]+)$/);
    const host = match?.[1];
    const validHost = host && (host.startsWith('[')
      ? isIP(host.slice(1, -1)) === 6
      : isIP(host) === 4 || (host.length <= 253 && host.split('.').every((label) => /^(?!-)[a-z0-9-]{1,63}(?<!-)$/i.test(label))));
    if (!match || !validHost || Number(match[2]) < 1 || Number(match[2]) > 65535) {
      errors.push('Pole m.server musi zawierać poprawny host:port (port 1–65535).');
    }
    return result();
  }
  for (const key of known) {
    if (key !== 'm.homeserver' && !(key in data)) continue;
    const entry = data[key];
    if (!object(entry) || typeof entry.base_url !== 'string' || !entry.base_url) {
      errors.push(`Pole ${key}.base_url musi być niepustym adresem HTTPS.`);
      continue;
    }
    let url;
    try { url = new URL(entry.base_url); } catch { /* reported below */ }
    if (!url || url.protocol !== 'https:' || !url.hostname || url.username || url.password || url.search || url.hash || entry.base_url !== entry.base_url.trim() || !/^https:\/\//i.test(entry.base_url)) {
      errors.push(`Pole ${key}.base_url musi być poprawnym adresem HTTPS bez danych logowania, zapytania i fragmentu.`);
      continue;
    }
    // Check the original path too: URL normalizes dot segments before exposing pathname.
    const authorityAndPath = entry.base_url.slice(entry.base_url.indexOf('//') + 2);
    const rawPath = authorityAndPath.slice(authorityAndPath.indexOf('/') < 0 ? authorityAndPath.length : authorityAndPath.indexOf('/'));
    if (key === 'm.homeserver' && rawPath && rawPath !== '/') {
      errors.push('Pole m.homeserver.base_url nie może zawierać ścieżki.');
    } else if (rawPath === '/') {
      warnings.push(`Pole ${key}.base_url ma końcowy ukośnik.`);
    }
    for (const field of Object.keys(entry)) {
      if (field !== 'base_url') warnings.push(`Dodatkowe pole: ${key}.${field}.`);
    }
  }
  return result();
}

export function validateDiscoveryText(type, text) {
  try { return validateDiscovery(type, JSON.parse(text)); }
  catch { return { valid: false, errors: ['Plik nie zawiera poprawnego JSON.'], warnings: [] }; }
}

async function main(args) {
  const json = args.includes('--json');
  const positional = args.filter((arg) => arg !== '--json');
  let result;
  if (positional.length !== 2 || !['client', 'server'].includes(positional[0]) || args.filter((arg) => arg === '--json').length > 1) {
    result = { valid: false, errors: ['Użycie: node scripts/validate-discovery.mjs [--json] client|server PLIK'], warnings: [] };
  } else {
    try { result = validateDiscoveryText(positional[0], await readFile(positional[1], 'utf8')); }
    catch { result = { valid: false, errors: [`Nie można odczytać pliku: ${positional[1]}.`], warnings: [] }; }
  }
  if (json) console.log(JSON.stringify(result, null, 2));
  else {
    for (const error of result.errors) console.error(`Błąd: ${error}`);
    for (const warning of result.warnings) console.warn(`Ostrzeżenie: ${warning}`);
    if (result.valid) console.log('Plik Matrix discovery jest poprawny.');
  }
  if (!result.valid) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
