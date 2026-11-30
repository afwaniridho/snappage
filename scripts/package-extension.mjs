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
if (!manifest.name || manifest.name.length > 75) {
  console.error(`Manifest name invalid or exceeds 75 chars (${manifest.name?.length ?? 0})`);
  process.exit(1);
}
if (!manifest.description || manifest.description.length > 132) {
  console.error(
    `Manifest description exceeds Chrome Web Store 132-char limit (${manifest.description?.length ?? 0} chars)`,
  );
  process.exit(1);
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
  `Packaged ${archiveName} (${kb} KB) — manifest v${manifest.version}, name=${manifest.name.length}c, desc=${manifest.description.length}c`,
);
