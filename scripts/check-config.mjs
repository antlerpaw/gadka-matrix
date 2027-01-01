#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fail = (message) => { throw new Error(message); };

function parseJson(text, label) {
  try { return JSON.parse(text); }
  catch (error) { fail(`${label} is malformed JSON: ${error.message}`); }
}

function validateHomeserverUrl(url, label) {
  if (url.protocol !== 'https:') fail(`${label} must use https, got ${url.protocol}//`);
  if (url.username || url.password) fail(`${label} must not contain credentials`);
  if (url.search) fail(`${label} must not contain a query string`);
  if (url.hash) fail(`${label} must not contain a fragment`);
}

function homeserver(config, label) {
  const hs = config?.default_server_config?.['m.homeserver'];
  if (!hs || typeof hs !== 'object') fail(`${label} is missing default_server_config["m.homeserver"]`);
  if (typeof hs.server_name !== 'string' || !hs.server_name.trim()) fail(`${label} has no homeserver server_name`);
  if (typeof hs.base_url !== 'string' || !hs.base_url.trim()) fail(`${label} has no homeserver base_url`);
  let url;
  try { url = new URL(hs.base_url); }
  catch { fail(`${label} has invalid base_url: ${hs.base_url}`); }
  validateHomeserverUrl(url, `${label} base_url`);
  if (url.hostname !== hs.server_name) fail(`${label} base_url host ${url.hostname} does not match server_name ${hs.server_name}`);
  return hs.server_name;
}

function extractNginxJson(source, pathSuffix, label) {
  const marker = `/.well-known/matrix/${pathSuffix}`;
  const start = source.indexOf(marker);
  if (start < 0) fail(`${label} endpoint is missing`);
  const block = source.slice(start, source.indexOf("'';", start) < 0 ? undefined : source.indexOf("'';", start));
  const match = block.match(/return\s+200\s+'((?:[^'\\]|\\.)*)'\s*;/s);
  if (!match) fail(`${label} is present but has no parseable JSON return 200 response`);
  return parseJson(match[1], label);
}

function collectExampleHosts(text) {
  return [...text.matchAll(/(?:https?:\/\/)?((?:[a-z0-9-]+\.)+example\.org)/gi)].map((match) => match[1].toLowerCase());
}

export async function validate(rootDir = root) {
  const actualRoot = path.resolve(rootDir);
  const load = async (relative) => {
    try { return await readFile(path.join(actualRoot, relative), 'utf8'); }
    catch (error) { fail(`Cannot read ${relative}: ${error.message}`); }
  };
  const webText = await load('web/config.json');
  const docsText = await load('docs/config.json');
  const web = parseJson(webText, 'web/config.json');
  const docs = parseJson(docsText, 'docs/config.json');
  const webServer = homeserver(web, 'web/config.json');
  const docsServer = homeserver(docs, 'docs/config.json');
  const configuredDomain = webServer.toLowerCase();
  const configuredExamples = [...collectExampleHosts(webText), ...collectExampleHosts(docsText)];
  const staleConfiguredExample = configuredExamples.find((host) => host !== configuredDomain);
  if (staleConfiguredExample) fail(`example.org placeholder ${staleConfiguredExample} remains in web/docs production config while configured server is ${webServer}`);
  if (webServer !== docsServer) fail(`web/config.json server_name ${webServer} does not match docs/config.json server_name ${docsServer}`);
  if (web.default_server_config['m.homeserver'].base_url !== docs.default_server_config['m.homeserver'].base_url) fail('web/config.json and docs/config.json have different homeserver base_url values');

  const moduleText = await load('nixos/module.nix');
  for (const suffix of ['client', 'server']) {
    const discovery = extractNginxJson(moduleText, suffix, `nixos/module.nix ${suffix} discovery`);
    if (suffix === 'client') {
      const base = discovery?.['m.homeserver']?.base_url;
      if (typeof base !== 'string') fail('nixos/module.nix client discovery has no m.homeserver.base_url');
      let url;
      try { url = new URL(base); } catch { fail(`nixos/module.nix client discovery has invalid base_url: ${base}`); }
      validateHomeserverUrl(url, 'nixos/module.nix client discovery base_url');
      if (url.hostname !== webServer && url.hostname !== '${cfg.servername}') fail(`nixos/module.nix client discovery host ${url.hostname} does not match web server_name ${webServer}`);
    } else {
      const server = discovery?.['m.server'];
      if (typeof server !== 'string') fail('nixos/module.nix server discovery has no m.server');
      if (server !== `${webServer}:443` && server !== '${cfg.serverName}:443') fail(`nixos/module.nix server discovery ${server} does not match web server_name ${webServer}:443`);
    }
  }

  const webHtml = await load('web/index.html');
  const docsHtml = await load('docs/index.html');
  const hosts = [...collectExampleHosts(webText), ...collectExampleHosts(docsText), ...collectExampleHosts(webHtml), ...collectExampleHosts(docsHtml)];
  const productionExample = hosts.find((host) => host.endsWith('example.org') && host !== configuredDomain);
  if (productionExample) fail(`example.org placeholder ${productionExample} remains in web/docs production config or pages while configured server is ${webServer}`);
  const htmlHosts = [...collectExampleHosts(webHtml), ...collectExampleHosts(docsHtml)];
  if (htmlHosts.some((host) => host !== configuredDomain)) fail(`web/ and docs/ contain mismatched server domains (configured ${webServer})`);
  return `Configuration valid: web/docs and Matrix discovery agree on ${webServer} (example configuration).`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { console.log(await validate()); }
  catch (error) { console.error(`Config check failed: ${error.message}`); process.exitCode = 1; }
}
