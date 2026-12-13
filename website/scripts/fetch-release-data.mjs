#!/usr/bin/env node
/**
 * Fetch release metadata at build time so the site never advertises stale
 * versions, sizes, filenames, or checksums.
 *
 * Writes src/data/release.generated.json. Local builds fall back to
 * src/data/release.fallback.json with a loud error; CI builds fail instead,
 * because publishing stale checksums is worse than not deploying.
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const websiteRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const generatedPath = join(websiteRoot, 'src/data/release.generated.json');
const fallbackPath = join(websiteRoot, 'src/data/release.fallback.json');

const REPO = 'rafliadipratama/sorafy';
const API = `https://api.github.com/repos/${REPO}`;
const DOWNLOAD_PREFIX = `https://github.com/${REPO}/releases/download/`;
const IOS_TAG = 'v2.0.0';
const TIMEOUT_MS = 15000;

const PACKAGE_ASSETS = [
  { id: 'win-setup', filename: (v) => `SoraFy.Setup.${v}.exe` },
  { id: 'linux-appimage', filename: (v) => `SoraFy-${v}.AppImage` },
  { id: 'linux-deb', filename: (v) => `sorafy_${v}_amd64.deb` },
  { id: 'linux-rpm', filename: (v) => `sorafy-${v}.x86_64.rpm` },
  { id: 'mac-arm', filename: (v) => `SoraFy-${v}-arm64.dmg` },
  { id: 'android-apk', filename: () => 'app-release.apk' },
  { id: 'android-universal', filename: () => 'app-universal-release.apk' },
];

const isCI =
  process.env.CI === 'true' ||
  process.env.CI === '1' ||
  process.env.GITHUB_ACTIONS === 'true';

function requestHeaders() {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'sorafy-website-build',
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return headers;
}

async function fetchResponse(url) {
  const response = await fetch(url, {
    headers: requestHeaders(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`${url} returned HTTP ${response.status} ${response.statusText}`);
  }
  return response;
}

async function fetchJson(url) {
  return (await fetchResponse(url)).json();
}

async function fetchText(url) {
  return (await fetchResponse(url)).text();
}

function toVersion(tag) {
  if (typeof tag !== 'string' || !/^v?[0-9][0-9A-Za-z.+-]*$/.test(tag)) {
    throw new Error(`unexpected release tag: ${JSON.stringify(tag)}`);
  }
  return tag.replace(/^v/, '');
}

function formatSize(bytes) {
  const KiB = 1024;
  const MiB = 1024 ** 2;
  const GiB = 1024 ** 3;
  if (bytes >= GiB) return `${(bytes / GiB).toFixed(1)} GB`;
  if (bytes >= MiB) {
    const value = bytes / MiB;
    return `${value >= 100 ? Math.round(value) : value.toFixed(1)} MB`;
  }
  if (bytes >= KiB) return `${Math.round(bytes / KiB)} KB`;
  return `${bytes} B`;
}

function parseChecksums(text) {
  const checksums = new Map();
  for (const line of text.split(/\r?\n/)) {
    const match = line.trim().match(/^([a-f0-9]{64})\s+\*?(.+)$/i);
    if (!match) continue;
    const filename = match[2].trim().replace(/^\\/, '');
    if (filename && !checksums.has(filename)) {
      checksums.set(filename, match[1].toLowerCase());
    }
  }
  return checksums;
}

function resolveAsset(release, filename, checksums, requireChecksum) {
  const asset = release.assets?.find((entry) => entry.name === filename);
  if (!asset) {
    throw new Error(`asset "${filename}" is missing from release ${release.tag_name}`);
  }
  if (
    typeof asset.browser_download_url !== 'string' ||
    !asset.browser_download_url.startsWith(DOWNLOAD_PREFIX)
  ) {
    throw new Error(`unexpected download URL for "${filename}": ${asset.browser_download_url}`);
  }
  if (!Number.isFinite(asset.size) || asset.size <= 0) {
    throw new Error(`unexpected size for "${filename}": ${asset.size}`);
  }

  const sha256 = checksums.get(filename);
  if (requireChecksum && !sha256) {
    throw new Error(`no SHA-256 entry for "${filename}" in sha256sums.txt`);
  }

  return {
    filename,
    downloadUrl: asset.browser_download_url,
    sizeBytes: asset.size,
    size: formatSize(asset.size),
    ...(sha256 ? { sha256 } : {}),
  };
}

async function buildReleaseData() {
  const release = await fetchJson(`${API}/releases/latest`);
  const version = toVersion(release.tag_name);

  const checksumAsset = release.assets?.find((asset) => asset.name === 'sha256sums.txt');
  if (!checksumAsset) {
    throw new Error('sha256sums.txt is missing from the latest release');
  }
  const checksumsUrl = checksumAsset.browser_download_url;
  if (typeof checksumsUrl !== 'string' || !checksumsUrl.startsWith(DOWNLOAD_PREFIX)) {
    throw new Error(`unexpected checksum URL: ${checksumsUrl}`);
  }
  const checksums = parseChecksums(await fetchText(checksumsUrl));

  const assets = {};
  for (const { id, filename } of PACKAGE_ASSETS) {
    assets[id] = resolveAsset(release, filename(version), checksums, true);
  }

  const iosRelease = await fetchJson(`${API}/releases/tags/${IOS_TAG}`);
  const iosVersion = toVersion(iosRelease.tag_name);
  const iosAssets = {
    'ios-ipa': resolveAsset(iosRelease, 'SoraFy-iOS.ipa', new Map(), false),
  };

  return {
    source: 'github',
    fetchedAt: new Date().toISOString(),
    version,
    releaseUrl: release.html_url ?? `https://github.com/${REPO}/releases/tag/${release.tag_name}`,
    checksumsUrl,
    assets,
    ios: {
      version: iosVersion,
      releaseUrl:
        iosRelease.html_url ?? `https://github.com/${REPO}/releases/tag/${iosRelease.tag_name}`,
      assets: iosAssets,
    },
  };
}

async function fallBack(error) {
  await rm(generatedPath, { force: true });

  let fallbackVersion = 'unknown';
  try {
    fallbackVersion = JSON.parse(await readFile(fallbackPath, 'utf8')).version;
  } catch {
    // The fallback file is imported by downloads.ts, so a missing file fails the build anyway.
  }

  console.error(`[release-data] ERROR: ${error instanceof Error ? error.message : String(error)}`);
  console.error(
    `[release-data] Using committed fallback (v${fallbackVersion}) from src/data/release.fallback.json.`,
  );

  if (isCI) {
    console.error('[release-data] CI build refused: stale release checksums must not be published.');
    process.exitCode = 1;
  }
}

try {
  const data = await buildReleaseData();
  await mkdir(dirname(generatedPath), { recursive: true });
  await writeFile(generatedPath, `${JSON.stringify(data, null, 2)}\n`);
  console.log(
    `[release-data] wrote ${generatedPath} (desktop v${data.version}, iOS v${data.ios.version})`,
  );
} catch (error) {
  await fallBack(error);
}
