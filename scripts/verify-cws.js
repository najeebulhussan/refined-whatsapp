'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const EXT_DIR = path.join(ROOT, 'extension');
let failures = 0;

function pass(msg) {
  console.log(`PASS  ${msg}`);
}

function fail(msg) {
  console.error(`FAIL  ${msg}`);
  failures++;
}

// 1. Parse and validate manifest.json
const manifestPath = path.join(EXT_DIR, 'manifest.json');
let manifest;
try {
  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  pass('manifest.json is valid JSON');
} catch (err) {
  fail(`manifest.json parse error: ${err.message}`);
  process.exit(1);
}

if (manifest.manifest_version === 3) pass('manifest_version is 3');
else fail(`Expected manifest_version 3, got ${manifest.manifest_version}`);

if (typeof manifest.name === 'string' && manifest.name.length >= 3 && manifest.name.length <= 75) {
  pass(`name length OK (${manifest.name.length}/75): "${manifest.name}"`);
} else {
  fail(`name must be 3-75 chars, got ${manifest.name ? manifest.name.length : 0}`);
}

if (typeof manifest.description === 'string' && manifest.description.length >= 10 && manifest.description.length <= 132) {
  pass(`description length OK (${manifest.description.length}/132)`);
} else {
  fail(`CWS requires description 10-132 chars, got ${manifest.description ? manifest.description.length : 0}`);
}

if (typeof manifest.version === 'string' && /^\d+(\.\d+){1,3}$/.test(manifest.version)) {
  pass(`version format OK (${manifest.version})`);
} else {
  fail(`Invalid dotted numeric version: ${manifest.version}`);
}

if (manifest.minimum_chrome_version) pass(`minimum_chrome_version set (${manifest.minimum_chrome_version})`);
else fail('minimum_chrome_version is missing');

// 2. Permissions hygiene (minimal permissions)
const bannedPerms = new Set(['tabs', '<all_urls>', 'http://*/*', 'https://*/*', '*://*/*']);
for (const p of manifest.permissions || []) {
  if (bannedPerms.has(p)) fail(`Overbroad permission in permissions: "${p}"`);
}
for (const hp of manifest.host_permissions || []) {
  if (bannedPerms.has(hp)) fail(`Overbroad host_permission: "${hp}"`);
}
if (!manifest.permissions.includes('tabs')) pass('Broad "tabs" permission removed');

if (Array.isArray(manifest.host_permissions) && manifest.host_permissions.length === 1 && manifest.host_permissions[0] === 'https://web.whatsapp.com/*') {
  pass('host_permissions strictly scoped to https://web.whatsapp.com/*');
} else {
  fail(`Expected host_permissions strictly [https://web.whatsapp.com/*], got ${JSON.stringify(manifest.host_permissions)}`);
}

// 3. CSP check in manifest
const csp = manifest.content_security_policy && manifest.content_security_policy.extension_pages;
if (typeof csp === 'string' && !/unsafe-eval|unsafe-inline/i.test(csp)) {
  pass(`extension_pages CSP strict: "${csp}"`);
} else {
  fail(`Missing or unsafe extension_pages CSP: ${csp}`);
}

// 4. Icons validation (PNG magic bytes)
for (const size of ['16', '32', '48', '128']) {
  const rel = manifest.icons && manifest.icons[size];
  if (!rel) {
    fail(`Missing icon size ${size}`);
    continue;
  }
  const full = path.join(EXT_DIR, rel);
  if (!fs.existsSync(full)) {
    fail(`Missing icon file: ${rel}`);
    continue;
  }
  const buf = fs.readFileSync(full);
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  if (isPng) pass(`Icon ${size}x${size} valid PNG (${rel})`);
  else fail(`Icon ${size}x${size} is not a valid PNG: ${rel}`);
}

// 5. All referenced assets exist
const refs = new Set([
  ...Object.values(manifest.icons || {}),
  ...Object.values((manifest.action && manifest.action.default_icon) || {}),
  manifest.action && manifest.action.default_popup,
  manifest.side_panel && manifest.side_panel.default_path,
  manifest.background && manifest.background.service_worker,
  'src/offscreen/offscreen.html',
  'src/shared/audio-db.js'
].filter(Boolean));
for (const cs of manifest.content_scripts || []) {
  for (const f of cs.js || []) refs.add(f);
  for (const f of cs.css || []) refs.add(f);
}
for (const r of refs) {
  if (!fs.existsSync(path.join(EXT_DIR, r))) fail(`Missing manifest-referenced file: ${r}`);
}
pass(`All ${refs.size} manifest-referenced files exist`);

// 6. Disallowed / unsafe JS patterns & remote scripts
function walk(dir) {
  let out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out = out.concat(walk(full));
    else out.push(full);
  }
  return out;
}

const srcFiles = walk(path.join(EXT_DIR, 'src'));
const badJsPatterns = [
  { name: 'innerHTML', re: /\binnerHTML\b/ },
  { name: 'outerHTML', re: /\bouterHTML\b/ },
  { name: 'document.write', re: /\bdocument\.write\b/ },
  { name: 'eval()', re: /\beval\s*\(/ },
  { name: 'new Function', re: /\bnew\s+Function\b/ }
];
let badJsFound = 0;
for (const f of srcFiles.filter((p) => p.endsWith('.js'))) {
  const code = fs.readFileSync(f, 'utf8');
  for (const pat of badJsPatterns) {
    if (pat.re.test(code)) {
      fail(`Unsafe pattern "${pat.name}" in ${path.relative(ROOT, f)}`);
      badJsFound++;
    }
  }
}
if (badJsFound === 0) pass('Zero unsafe DOM/eval patterns in extension JS');

// 7. HTML CSP & remote scripts check
let htmlFail = 0;
for (const f of srcFiles.filter((p) => p.endsWith('.html'))) {
  const html = fs.readFileSync(f, 'utf8');
  const rel = path.relative(ROOT, f);
  if (/\son[a-z]+\s*=/i.test(html)) { fail(`Inline event handler in ${rel}`); htmlFail++; }
  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) { fail(`Inline script in ${rel}`); htmlFail++; }
  if (/<script[^>]*\bsrc=["']https?:/i.test(html)) { fail(`Remote script in ${rel}`); htmlFail++; }
}
if (htmlFail === 0) pass('All extension HTML pages pass strict MV3 CSP (no inline/remote scripts)');

// 8. DOM ID parity check
const pairs = [
  ['extension/src/popup/popup.html', 'extension/src/popup/popup.js'],
  ['extension/src/sidepanel/sidepanel.html', 'extension/src/sidepanel/sidepanel.js']
];
for (const [hRel, jRel] of pairs) {
  const html = fs.readFileSync(path.join(ROOT, hRel), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, jRel), 'utf8');
  const ids = new Set([...js.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]));
  let miss = 0;
  for (const id of ids) {
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!new RegExp(`id=["']${escaped}["']`).test(html)) {
      fail(`Missing DOM ID "${id}" in ${hRel}`);
      miss++;
    }
  }
  if (miss === 0) pass(`DOM ID parity OK: ${hRel} (${ids.size} IDs)`);
}

if (failures > 0) {
  console.error(`\nCWS verification FAILED with ${failures} issue(s).`);
  process.exit(1);
}
console.log('\nChrome Web Store compliance verification PASSED.');
