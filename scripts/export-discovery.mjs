#!/usr/bin/env node
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function fail(message) {
  throw new Error(message);
}

function validateServerName(serverName) {
  if (typeof serverName !== 'string' || !serverName.trim() || serverName !== serverName.trim()) {
    fail('homeserver server_name must be a non-empty string without surrounding whitespace');
  }
  const match = serverName.match(/^(\[[0-9a-f:.]+\]|[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?)(?::([1-9][0-9]{0,4}))?$/i);
  if (!match || (match[2] && Number(match[2]) > 65535)) {
    fail(`invalid homeserver server_name: ${serverName}`);
  }
  return { host: match[1], port: match[2] ? Number(match[2]) : 443 };
}

export function buildDiscovery(config) {
  const homeserver = config?.default_server_config?.['m.homeserver'];
  if (!homeserver || typeof homeserver !== 'object') fail('config is missing default_server_config["m.homeserver"]');
  const { host, port } = validateServerName(homeserver.server_name);
  let base;
  try { base = new URL(homeserver.base_url); }
  catch { fail('homeserver base_url must be a valid HTTPS URL'); }
  if (base.protocol !== 'https:' || !base.hostname || base.username || base.password || base.search || base.hash) {
    fail('homeserver base_url must use HTTPS without credentials, a query, or a fragment');
  }
  if (base.hostname.toLowerCase() !== host.replace(/^\[|\]$/g, '').toLowerCase()) {
    fail(`homeserver base_url host ${base.hostname} does not match server_name ${homeserver.server_name}`);
  }
  if (base.port && Number(base.port) !== port) {
    fail(`homeserver base_url port ${base.port} does not match server_name port ${port}`);
  }
  const server = `${host}:${port}`;
  return {
    client: { 'm.homeserver': { base_url: base.origin + base.pathname.replace(/\/+$/, '') } },
    server: { 'm.server': server },
  };
}

export async function exportDiscovery(configPath = path.join(root, 'web/config.json')) {
  let config;
  try { config = JSON.parse(await readFile(configPath, 'utf8')); }
  catch (error) { fail(`cannot read valid JSON from ${configPath}: ${error.message}`); }
  return buildDiscovery(config);
}

/** Write ready-to-serve Matrix well-known files below outputDir. */
export async function writeDiscovery(discovery, outputDir) {
  if (typeof outputDir !== 'string' || !outputDir.trim()) fail('katalog wyjściowy musi być podany');
  if (!discovery || typeof discovery !== 'object' || !discovery.client || !discovery.server) {
    fail('brak poprawnych danych discovery; użyj buildDiscovery lub exportDiscovery');
  }
  const targets = [
    ['client', path.join(outputDir, '.well-known', 'matrix', 'client')],
    ['server', path.join(outputDir, '.well-known', 'matrix', 'server')],
  ];
  const staged = [];
  try {
    await mkdir(path.join(outputDir, '.well-known', 'matrix'), { recursive: true });
    for (const [key, target] of targets) {
      const temporary = `${target}.tmp-${process.pid}-${staged.length}`;
      await writeFile(temporary, `${JSON.stringify(discovery[key], null, 2)}\n`, { flag: 'wx' });
      staged.push({ temporary, target });
    }
    for (const file of staged) await rename(file.temporary, file.target);
  } catch (error) {
    await Promise.all(staged.map(({ temporary }) => rm(temporary, { force: true }).catch(() => {})));
    fail(`nie udało się zapisać plików discovery: ${error.message}`);
  }
  return targets.map(([, target]) => target);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv[2] === '--write') {
      if (!process.argv[3]) fail('użycie: node scripts/export-discovery.mjs --write KATALOG [CONFIG.json]');
      const outputDir = path.resolve(process.argv[3]);
      const configPath = process.argv[4] ? path.resolve(process.argv[4]) : undefined;
      const files = await writeDiscovery(await exportDiscovery(configPath), outputDir);
      console.log(`Zapisano pliki Matrix discovery:\n${files.join('\n')}`);
    } else {
      const discovery = await exportDiscovery(process.argv[2] ? path.resolve(process.argv[2]) : undefined);
      console.log(JSON.stringify(discovery, null, 2));
    }
  } catch (error) {
    console.error(`Eksport discovery nie powiódł się: ${error.message}`);
    process.exitCode = 1;
  }
}
