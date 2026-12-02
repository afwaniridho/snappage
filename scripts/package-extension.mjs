import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const target = process.argv[2] === 'firefox' ? 'firefox' : 'chrome';
const rootDir = process.cwd();
const buildDir = path.join(rootDir, target === 'firefox' ? 'dist-firefox' : 'dist');
const outDir = path.join(rootDir, 'dist-packages');

if (!fs.existsSync(buildDir)) {
  console.error(`Build directory not found: ${buildDir}`);
  process.exit(1);
}

const manifestPath = path.join(buildDir, 'manifest.json');
if (!fs.existsSync(manifestPath)) {
  console.error(`Missing manifest.json in ${buildDir}`);
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
if (manifest.manifest_version !== 3) {
  console.error(`Expected manifest_version 3, got ${manifest.manifest_version}`);
  process.exit(1);
}

function resolveLocaleMessage(rawValue, messages) {
  if (typeof rawValue !== 'string') return '';
  const match = rawValue.match(/^__MSG_([A-Za-z0-9_@]+)__$/);
  if (!match) return rawValue;
  return messages?.[match[1]]?.message ?? '';
}

const localesDir = path.join(buildDir, '_locales');
let localeCount = 0;
let defaultName = manifest.name ?? '';
let defaultDesc = manifest.description ?? '';

if (manifest.default_locale) {
  if (!fs.existsSync(localesDir)) {
    console.error(`Manifest declares default_locale="${manifest.default_locale}" but _locales/ is missing`);
    process.exit(1);
  }
  const localeDirs = fs
    .readdirSync(localesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  if (!localeDirs.includes(manifest.default_locale)) {
    console.error(`Missing default locale directory: _locales/${manifest.default_locale}`);
    process.exit(1);
  }

  for (const locale of localeDirs) {
    const msgPath = path.join(localesDir, locale, 'messages.json');
    if (!fs.existsSync(msgPath)) {
      console.error(`Missing messages.json for locale "${locale}"`);
      process.exit(1);
    }
    const messages = JSON.parse(fs.readFileSync(msgPath, 'utf8'));
    const resolvedName = resolveLocaleMessage(manifest.name, messages);
    const resolvedShortName = resolveLocaleMessage(manifest.short_name, messages);
    const resolvedDesc = resolveLocaleMessage(manifest.description, messages);

    if (!resolvedName || resolvedName.length > 75) {
      console.error(`Locale "${locale}" name invalid or exceeds 75 chars (${resolvedName.length})`);
      process.exit(1);
    }
    if (manifest.short_name && (!resolvedShortName || resolvedShortName.length > 12)) {
      console.error(`Locale "${locale}" short_name invalid or exceeds 12 chars (${resolvedShortName.length})`);
      process.exit(1);
    }
    if (!resolvedDesc || resolvedDesc.length > 132) {
      console.error(
        `Locale "${locale}" description exceeds Chrome Web Store 132-char limit (${resolvedDesc.length} chars)`,
      );
      process.exit(1);
    }

    if (locale === manifest.default_locale) {
      defaultName = resolvedName;
      defaultDesc = resolvedDesc;
    }
    localeCount++;
  }
} else {
  if (!defaultName || defaultName.length > 75) {
    console.error(`Manifest name invalid or exceeds 75 chars (${defaultName.length})`);
    process.exit(1);
  }
  if (!defaultDesc || defaultDesc.length > 132) {
    console.error(
      `Manifest description exceeds Chrome Web Store 132-char limit (${defaultDesc.length} chars)`,
    );
    process.exit(1);
  }
}

const iconEntries = Object.values(manifest.icons ?? {});
for (const relPath of iconEntries) {
  const fullPath = path.join(buildDir, String(relPath));
  if (!fs.existsSync(fullPath)) {
    console.error(`Declared icon missing in build output: ${fullPath}`);
    process.exit(1);
  }
}

fs.mkdirSync(outDir, { recursive: true });
const archiveName = `snappage-${manifest.version}-${target}.zip`;
const archivePath = path.join(outDir, archiveName);
if (fs.existsSync(archivePath)) {
  fs.rmSync(archivePath);
}

execFileSync(
  'zip',
  ['-r', '-q', archivePath, '.', '-x', '*.DS_Store', '*Thumbs.db', '*.map'],
  { cwd: buildDir, stdio: 'inherit' },
);

const stat = fs.statSync(archivePath);
const kb = (stat.size / 1024).toFixed(1);
console.log(
  `Packaged ${archiveName} (${kb} KB) — manifest v${manifest.version}, name=${defaultName.length}c, desc=${defaultDesc.length}c, locales=${localeCount}`,
);
