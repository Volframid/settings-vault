'use strict';

const fs = require('fs'), path = require('path'), crypto = require('crypto'), cp = require('child_process');
const PATCHED = '1ad1941cee0f48958d9440530e230a354fa6608e8f6a4371d49f4fe3c15867f7';
const ART_ANCHOR_PATCHED = 'cb8dc379770dd0fef47d5ff5c13175e1e0d62115101ad65b32c0ceefc0d8f690';
const HISTORY_PATCHED = '5c479bdb639a008e5dbb51ba5d9a2070828949c0a584d62889aeadde24cd69c6';
const TRACE_PATCHED = '2d4c5fe3487fced4f90d9eb62144f46da86ed6a4f7fc890424f20ce1583b392d';
const DRAG_PATCHED = '3558325ecb1d3abdd987671edfcc2fdfba11853a2b325539b90e4287cdb76cdc';
const CENTER_PATCHED = '330887796510194975bea5854bd5056caf8ab4365e7c6f88973169f99cbc8f3d';
const TRANSITION_PATCHED = '1e32ab3b3f2d80b1c2818bd5795697caa8ede67dfa474f9348ca44c49c11651d';
const STATIC_PATCHED = '4d2d9b68194e0affd3e8a95645a047abcd54db866632756e27f08c4c364c95eb';
const RELATIVE_PATCHED = 'dd359370619f75804b250fc17a198db0b09e62efc099ed0ae1f61ba49cdf9683';
const LEGACY_PATCHED = '19e305e0edefec2d4d43327c2ee7eec01aaf41acaa901634ec3d88b51fab8e59';
const SOURCES = ['c37ff5b1276f61281d127bb9711e15c6a2287b7fe632b207d266569b72ed338b',
  'e717d512b410dacb02037fe00ba5e10067fe451c83931a1d20867cce8ebde144', LEGACY_PATCHED, RELATIVE_PATCHED, STATIC_PATCHED, TRANSITION_PATCHED, CENTER_PATCHED, DRAG_PATCHED, TRACE_PATCHED, HISTORY_PATCHED, ART_ANCHOR_PATCHED];
const FILE = 'c7a706fb_301.gpk';
const RESOURCE_302 = 'c7a706fb_302.gpk';
const COMPASS = 'c7a706fb_154.gpk';
const resources = new Map([
  [RESOURCE_302, {
    bytes: 55181089, movieOffset: 6724, movieBytes: 995545, recipe: 'minimap-data-302.json',
    patchedHash: '9e2e2c443ed7f1ee4265b6822162cff08156ceb29eb47ed22c9e0ea44b5d5112',
    sources: ['eb0e808eaaadb8d07244577e65b71bb45498794b4acc7644e46c68edd93167f8'],
    previous: []
  }],
  [FILE, { bytes: 72942214, movieOffset: 6996, movieBytes: 985939, recipe: 'minimap-data.json', patchedHash: PATCHED,
    sources: SOURCES, previous: [LEGACY_PATCHED, RELATIVE_PATCHED, STATIC_PATCHED, TRANSITION_PATCHED, CENTER_PATCHED, DRAG_PATCHED,
      TRACE_PATCHED, HISTORY_PATCHED, ART_ANCHOR_PATCHED] }],
  [COMPASS, {
    bytes: 135607791, movieOffset: 26973902, movieBytes: 1123858, recipe: 'compass-data-154.json',
    patchedHash: 'cd75ff10099ca8e3bb78e958f052d817ef678bab1fe938a56983ade9a9ac0cd7',
    sources: ['ea38de53e7b2d502d5989e7aaef7dea663ec77626dc92246c20927eb45057a43'],
    previous: []
  }]
]);
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
function requireValue(ok, text) { if (!ok) throw new Error(text); }
function isResourceName(file) { return resources.has(path.basename(file).toLowerCase()); }
function resource(file) {
  const fileName = path.basename(file).toLowerCase(), build = resources.get(fileName);
  requireValue(build, 'Unsupported game resource name.');
  return [fileName, build];
}
function recipe(target = FILE) {
  const [fileName, build] = resource(target);
  const file = path.join(__dirname, build.recipe);
  requireValue(fs.statSync(file).size <= 4194304, 'Patch recipe is too large.');
  const value = JSON.parse(fs.readFileSync(file, 'utf8'));
  requireValue(value.version === 1 && value.file === fileName && value.bytes === build.bytes && value.movieOffset === build.movieOffset &&
    value.movieBytes === build.movieBytes && value.patchedHash === build.patchedHash && Array.isArray(value.sources) &&
    value.sources.length === build.sources.length && new Set(value.sources.map(s => s.hash)).size === build.sources.length &&
    value.sources.every(s => build.sources.includes(s.hash)), 'Unsupported patch recipe.');
  return value;
}
function apply(bytes, data) {
  const [, build] = resource(data.file);
  const { bytes: BYTES, movieOffset: OFFSET, movieBytes: MOVIE, patchedHash, sources } = build;
  requireValue(Buffer.isBuffer(bytes) && bytes.length === BYTES, 'Unsupported game resource size. No files changed.');
  const current = hash(bytes);
  if (current === patchedHash) return bytes;
  const source = data.sources.find(s => s.hash === current);
  requireValue(source && sources.includes(current), 'This game resource build is not supported. No files changed.');
  requireValue(Array.isArray(source.ops) && source.ops.length <= 16384, 'Invalid patch operations.');
  const old = bytes.subarray(OFFSET, OFFSET + MOVIE), movie = Buffer.alloc(MOVIE);
  requireValue(hash(old) === source.movieHash, 'Source movie checksum mismatch.');
  let at = 0;
  for (const op of source.ops) {
    let part;
    if (op && Object.keys(op).length === 2 && Number.isInteger(op.copy) && Number.isInteger(op.length)) {
      requireValue(op.copy >= 0 && op.length > 0 && op.copy + op.length <= old.length, 'Invalid copy range.');
      part = old.subarray(op.copy, op.copy + op.length);
    } else {
      requireValue(op && Object.keys(op).length === 1 && typeof op.data === 'string' && op.data.length > 0 &&
        /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(op.data), 'Invalid patch bytes.');
      part = Buffer.from(op.data, 'base64');
    }
    requireValue(at + part.length <= MOVIE, 'Patch exceeds movie bounds.');
    part.copy(movie, at); at += part.length;
  }
  requireValue(at === MOVIE && hash(movie) === data.patchedMovieHash, 'Patched movie checksum mismatch.');
  const result = Buffer.from(bytes); movie.copy(result, OFFSET);
  requireValue(hash(result) === patchedHash, 'Patched game checksum mismatch. No files changed.');
  return result;
}
function resolveTarget(input) {
  requireValue(typeof input === 'string' && input.trim().length > 0, 'No game path selected.');
  let root = path.resolve(String(input).trim().replace(/^"|"$/g, ''));
  requireValue(fs.existsSync(root), 'The selected game path does not exist.');
  if (fs.statSync(root).isFile()) {
    if (isResourceName(root)) return fs.realpathSync(root);
    requireValue(path.basename(root).toLowerCase() === 'tera.exe', 'Select TERA.exe or its game folder.');
    root = path.dirname(root);
  }
  for (let depth = 0; depth < 5; depth++) {
    const cooked = path.join(root, 'S1Game', 'CookedPC');
    // The newer verified Asura layout routes N-map to the later composite package.
    const active = path.join(cooked, RESOURCE_302);
    if (fs.existsSync(active) && fs.statSync(active).size === resources.get(RESOURCE_302).bytes) {
      const real = fs.realpathSync(active), expected = path.join(fs.realpathSync(cooked), RESOURCE_302);
      if (real.toLowerCase() === expected.toLowerCase()) return real;
    }
    const legacy = path.join(cooked, FILE);
    if (fs.existsSync(legacy)) return fs.realpathSync(legacy);
    const parent = path.dirname(root); if (parent === root) break; root = parent;
  }
  throw new Error('Could not find the supported resource under that game folder.');
}
function resolveCompassTarget(map) {
  if (path.basename(map).toLowerCase() !== RESOURCE_302) return null;
  const file = path.resolve(path.dirname(map), COMPASS);
  if (!fs.existsSync(file)) return null;
  const real = fs.realpathSync(file), stat = fs.statSync(real);
  return real.toLowerCase() === file.toLowerCase() && stat.isFile() &&
    stat.size === resources.get(COMPASS).bytes ? real : null;
}
function closedAndUnlocked(target) {
  requireValue(process.platform === 'win32', 'This optional game patch requires Windows.');
  const command = "$ErrorActionPreference='Stop'; $running=@(Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne [int]$env:CEM_MINIMAP_PID -and ($_.Name -in @('TERA.exe','Toolbox.exe','tera-toolbox.exe') -or ($_.Name -in @('electron.exe','node.exe') -and ($_.ExecutablePath -like '*\\Toolbox\\*' -or $_.CommandLine -like '*\\Toolbox\\*') -and $_.CommandLine -notmatch '--type=')) }); if($running.Count){throw 'Close TERA and Toolbox completely before installing or restoring the map patch.'}; $f=[System.IO.File]::Open($env:CEM_MINIMAP_TARGET,[System.IO.FileMode]::Open,[System.IO.FileAccess]::ReadWrite,[System.IO.FileShare]::None); $f.Dispose()";
  const result = cp.spawnSync('powershell.exe', ['-NoProfile', '-Command', command], { windowsHide: true, encoding: 'utf8',
    env: { ...process.env, CEM_MINIMAP_PID: String(process.pid), CEM_MINIMAP_TARGET: target } });
  requireValue(!result.error && result.status === 0, 'Close TERA and Toolbox completely. The game resource must be writable and unused. No files changed.');
}
function atomic(file, bytes, expected, beforeReplace) {
  const temporary = file + '.settings-vault-' + process.pid + '.tmp';
  let descriptor;
  requireValue(!fs.existsSync(temporary), 'A previous temporary file needs inspection; no overwrite attempted.');
  try {
    descriptor = fs.openSync(temporary, 'wx'); fs.writeFileSync(descriptor, bytes); fs.fsyncSync(descriptor); fs.closeSync(descriptor); descriptor = undefined;
    requireValue(hash(fs.readFileSync(temporary)) === hash(bytes), 'Temporary file checksum mismatch.');
    if (beforeReplace) beforeReplace(file);
    if (expected) requireValue(hash(fs.readFileSync(file)) === expected, 'Game resource changed during preparation. No overwrite attempted.');
    fs.renameSync(temporary, file);
  } finally {
    if (descriptor !== undefined) fs.closeSync(descriptor);
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}
function records(file) {
  if (!fs.existsSync(file)) return { version: 1, installs: {} };
  requireValue(fs.statSync(file).size <= 65536, 'Invalid local installation record size.');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  requireValue(data && data.version === 1 && data.installs && typeof data.installs === 'object' && !Array.isArray(data.installs) && Object.keys(data.installs).length <= 16,
    'Invalid local installation record.');
  for (const [target, entry] of Object.entries(data.installs)) {
    const [, build] = resource(target);
    requireValue(entry && build.sources.includes(entry.originalHash) &&
      [build.patchedHash, ...build.previous].includes(entry.patchedHash) &&
      entry.backup === 'minimap-original-' + entry.originalHash + '.gpk', 'Invalid local backup record.');
  }
  return data;
}
// Verify large resources without allocating a full game package on every Start.
function hashResource(target, size) {
  const sha = crypto.createHash('sha256'), chunk = Buffer.allocUnsafe(512 * 1024);
  const fd = fs.openSync(target, 'r');
  try {
    let total = 0, n;
    while ((n = fs.readSync(fd, chunk, 0, chunk.length, null)) > 0) {
      total += n;
      requireValue(total <= size, 'Game resource grew during verification.');
      sha.update(chunk.subarray(0, n));
    }
    requireValue(total === size, 'Incomplete game resource read.');
    return sha.digest('hex');
  } finally { fs.closeSync(fd); }
}
function operate(target, action, options = {}) {
  requireValue(['install', 'restore', 'status'].includes(action), 'Choose install, restore or status.');
  const [fileName, build] = resource(target);
  const { bytes: BYTES, patchedHash, sources, previous } = build;
  const data = options.recipe || recipe(target), dataDir = options.dataDir || path.resolve(__dirname, '..', 'data');
  requireValue(data.file === fileName, 'Patch recipe is for a different resource. No files changed.');
  requireValue(fs.statSync(target).size === BYTES, 'Unsupported game resource size. No files changed.');
  const current = hashResource(target, BYTES);
  const recordFile = path.join(dataDir, fileName === COMPASS ? 'compass-installation.json' : 'minimap-installations.json');
  if (action === 'status') return { changed: false, status: current === patchedHash ? 'installed' : sources.includes(current) ? 'supported, not installed' : 'unsupported build' };
  if (action === 'install' && current === patchedHash) return { changed: false, status: 'already installed' };
  const saved = records(recordFile), key = path.resolve(target).toLowerCase(), entry = saved.installs[key];
  if (action === 'restore' && entry && current === entry.originalHash) return { changed: false, status: 'already restored' };
  let replacement, backup, fromHash;
  if (action === 'install') {
    const bytes = fs.readFileSync(target);
    requireValue(hash(bytes) === current, 'Game resource changed during preparation.');
    replacement = apply(bytes, data); fromHash = current;
    requireValue(entry || Object.keys(saved.installs).length < 16, 'Local installation record is full.');
    // Upgrade an existing verified installation without losing its first original backup.
    if (entry) {
      backup = path.join(dataDir, entry.backup);
      requireValue(fs.existsSync(backup) && hash(fs.readFileSync(backup)) === entry.originalHash, 'Existing original backup is missing or damaged; no upgrade was applied.');
    } else backup = path.join(dataDir, 'minimap-original-' + current + '.gpk');
  } else {
    requireValue(entry && [patchedHash, ...previous].includes(current), 'No matching patch backup, or this game file changed. Nothing was restored.');
    backup = path.join(dataDir, entry.backup);
    requireValue(fs.existsSync(backup) && fs.statSync(backup).size === BYTES, 'Original backup is missing or incomplete.');
    replacement = fs.readFileSync(backup); fromHash = current;
    requireValue(hash(replacement) === entry.originalHash, 'Backup checksum mismatch. Nothing was restored.');
  }
  (options.guard || closedAndUnlocked)(target);
  requireValue(hash(fs.readFileSync(target)) === fromHash, 'Game file changed. No files changed.');
  if (action === 'install') {
    fs.mkdirSync(dataDir, { recursive: true });
    if (!fs.existsSync(backup)) fs.copyFileSync(target, backup, fs.constants.COPYFILE_EXCL);
    const originalHash = entry ? entry.originalHash : current;
    requireValue(hash(fs.readFileSync(backup)) === originalHash, 'Existing backup is damaged; it was not overwritten.');
    saved.installs[key] = { originalHash, patchedHash, backup: path.basename(backup) };
    // Keep recovery information even if replacement or a later metadata write fails.
    atomic(recordFile, Buffer.from(JSON.stringify(saved, null, 2) + '\n'));
  }
  atomic(target, replacement, fromHash, options.beforeReplace);
  requireValue(hash(fs.readFileSync(target)) === hash(replacement), 'Installed resource checksum mismatch. Keep the verified backup.');
  return { changed: true, status: action === 'install' ? 'installed' : 'restored', backup };
}
async function cli() {
  const input = require('readline').createInterface({ input: process.stdin, output: process.stdout });
  const ask = text => new Promise(resolve => input.question(text, resolve));
  try {
    console.log('Settings Vault - minimap recovery and manual setup');
    let action = process.argv[2];
    if (!action) action = ({ '1': 'install', '2': 'restore', '3': 'status' })[(await ask('1 Install | 2 Restore | 3 Status: ')).trim()];
    requireValue(['install', 'restore', 'status'].includes(action), 'No action selected.');
    const location = process.argv[3] || await ask('Paste the full path to TERA.exe or its game folder: ');
    const target = resolveTarget(location);
    const isMap = path.basename(target).toLowerCase() !== COMPASS;
    const automatic = require('./minimap-auto');
    const compass = isMap && resolveCompassTarget(target);
    // Explicit recovery opts out even if a backup needs attention or the game is busy.
    if (action === 'restore') {
      if (isMap) automatic.setEnabled(target, false);
      else {
        const map = path.join(path.dirname(target), RESOURCE_302);
        if (fs.existsSync(map) && fs.realpathSync(map).toLowerCase() === map.toLowerCase() &&
            resolveCompassTarget(map) === target) automatic.setEnabled(map, false);
      }
    }
    const targets = compass ? [target, compass] : [target];
    for (const file of targets) {
      const companion = file !== target;
      try {
        if (companion && action === 'restore' && operate(file, 'status').status !== 'installed') continue;
        const result = operate(file, action);
        if (isMap && !companion && action === 'install') automatic.setEnabled(target, true);
        console.log((companion ? 'Compass ' : '') + result.status + '.');
        if (result.backup) console.log('Verified backup: ' + result.backup);
      } catch (error) {
        console.error((companion ? 'Compass: ' : '') + error.message);
        process.exitCode = 1;
        if (action === 'install' && !companion) break;
      }
    }
    if (isMap && action === 'install' && !process.exitCode) console.log('Automatic setup enabled for this client. Drag your compass and N-map content to save their positions.');
    if (action === 'restore') console.log('Automatic setup disabled for a recognized client. Choose Install with the game folder to enable it again.');
  } finally { input.close(); }
}
module.exports = { apply, recipe, resolveTarget, operate, hash, atomic, records, closedAndUnlocked, isResourceName, resolveCompassTarget, COMPASS };
if (require.main === module) cli().catch(error => { console.error(error.message); process.exitCode = 1; });
