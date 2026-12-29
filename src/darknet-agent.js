const MAX_FILE_LENGTH = 65_536;
const INVENTORY_PORT = 4850;
const INVENTORY_FILE = '/darknet/inventory.json';
const INVENTORY_FORMAT = 'darknet-inventory-v1';
const ARCHIVE = 'darknet/files/';
// Keep the launch version in sync across both standalone scripts.
const FIELD_VERSION = 6;
const FIELD_SCRIPT = 'darknet-field.js';
const MANAGER_SCRIPT = 'darknet-agent.js';

/** @typedef {import('@ns').CacheResult & {openedAt: number}} CacheReceipt */
/** @typedef {{host: string, name: string, status: string, length?: number, receipt?: CacheReceipt}} Discovery */
/** @typedef {Discovery & {format: string, text?: string}} Report */
/** @typedef {Discovery & {path: string | null, firstSeen: number}} InventoryEntry */

/**
 * Search the whole name family before filling a gap. A later suffix may already
 * hold the exact text. Only home writes archive files, with no await between
 * checking the destination and writing it.
 * @param {NS} ns
 * @param {Set<string>} paths
 * @param {string} name
 * @param {string} text
 */
function archiveText(ns, paths, name, text) {
  const original = name.slice(name.lastIndexOf('/') + 1);
  const safeName = original.replace(/[^A-Za-z0-9_.-]/g, '_');
  const filename = /\.(lit|msg)$/.test(original) ? safeName + '.txt' : safeName;
  const dot = filename.lastIndexOf('.');
  const stem = filename.slice(0, dot);
  const extension = filename.slice(dot);
  const occupied = new Set();
  for (const path of paths) {
    if (path === INVENTORY_FILE.slice(1)) continue;
    const candidate = path.startsWith(ARCHIVE) ? path.slice(ARCHIVE.length) : path;
    const numbered =
      candidate.startsWith(stem) &&
      candidate.endsWith(extension) &&
      /^-[1-9]\d*$/.test(candidate.slice(stem.length, -extension.length));
    if (candidate !== filename && !numbered && path !== original && path !== name) continue;
    if (ns.read('/' + path) === text) return '/' + path;
    occupied.add(candidate);
  }

  let target = filename;
  for (let i = 1; occupied.has(target); i++) target = stem + '-' + i + extension;
  const path = '/' + ARCHIVE + target;
  ns.write(path, text, 'w');
  paths.add(path.slice(1));
  return path;
}

/** @param {NS} ns @param {Set<string>} paths */
function loadInventory(ns, paths) {
  if (!paths.has(INVENTORY_FILE.slice(1))) return { format: INVENTORY_FORMAT, entries: [] };
  /** @type {{format: string, entries: InventoryEntry[]}} */
  const data = JSON.parse(ns.read(INVENTORY_FILE));
  if (
    data?.format !== INVENTORY_FORMAT ||
    !Array.isArray(data.entries) ||
    !data.entries.every(
      (entry) =>
        typeof entry?.host === 'string' &&
        typeof entry.name === 'string' &&
        typeof entry.status === 'string' &&
        (entry.path === null || typeof entry.path === 'string'),
    )
  ) {
    throw new Error('Unrecognized inventory');
  }
  return data;
}

/** @param {Report} report */
function validReport(report) {
  if (typeof report.host !== 'string' || !report.host || typeof report.name !== 'string') return false;
  if (report.name.endsWith('.cache')) {
    if (report.text !== undefined) return false;
    if (report.status === 'cache') return !report.receipt; // Older workers during an upgrade.
    return report.status === 'opened' && report.receipt?.success === true && Number.isFinite(report.receipt.openedAt);
  }
  if (report.receipt !== undefined) return false;
  if (!/\.(txt|json|lit|msg)$/.test(report.name)) return false;
  if (report.status === 'oversized') return report.text === undefined;
  return (
    ['processed', 'empty', 'invalid-json'].includes(report.status) &&
    typeof report.text === 'string' &&
    report.text.length <= MAX_FILE_LENGTH
  );
}

/** @param {NS} ns */
function collectReports(ns) {
  if (ns.port.isEmpty(INVENTORY_PORT)) return;
  const paths = new Set(ns.ls('home').map((name) => name.replace(/^\//, '')));
  const inventory = loadInventory(ns, paths);
  for (let i = 0; i < 32 && !ns.port.isEmpty(INVENTORY_PORT); i++) {
    /** @type {Report} */
    const report = ns.port.peek(INVENTORY_PORT);
    // Leave unrelated port traffic alone.
    if (report?.format !== INVENTORY_FORMAT) throw new Error('Port in use');
    if (!validReport(report)) {
      ns.print('WARN: Ignoring an invalid Darknet file report.');
      ns.port.read(INVENTORY_PORT);
      continue;
    }
    const { host, name, status, length, text, receipt } = report;
    const path = text === undefined ? null : archiveText(ns, paths, name, text);
    const known = inventory.entries.some(
      (entry) =>
        entry.host === host &&
        entry.name === name &&
        entry.path === path &&
        entry.status === status &&
        entry.receipt?.openedAt === receipt?.openedAt,
    );
    if (!known) {
      inventory.entries.push({ host, name, status, length, path, receipt, firstSeen: Date.now() });
      ns.write(INVENTORY_FILE, JSON.stringify(inventory, null, 2), 'w');
      ns.print('[inventory] ' + host + '/' + name + ' -> ' + (path ?? status));
    }
    // A failed archive or inventory write leaves the report queued for retry.
    ns.port.read(INVENTORY_PORT);
  }
}

/** @param {NS} ns @param {string} host */
function hasCurrentAgent(ns, host) {
  return ns.ps(host).some(({ filename, args }) => {
    if (filename !== FIELD_SCRIPT && filename !== MANAGER_SCRIPT) return false;
    // The Dark Net browser can start the field script without version arguments.
    if (filename === FIELD_SCRIPT && args.length === 0) return true;
    const version = Number(args[0] ?? 0);
    return !Number.isFinite(version) || version >= FIELD_VERSION;
  });
}

/** @param {NS} ns */
function startFieldWorker(ns) {
  const required = ns.getScriptRam(FIELD_SCRIPT, 'home');
  if (!required) {
    ns.tprint('Cannot load darknet-field.js on home. Home will still collect file reports.');
    return;
  }
  const free = Math.round((ns.getServerMaxRam('darkweb') - ns.getServerUsedRam('darkweb')) * 100) / 100;
  if (free < required) {
    ns.tprint(
      `Insufficient RAM on darkweb (${free} GB free, ${required} GB needed). Home will still collect file reports.`,
    );
    return;
  }
  if (
    !ns.scp(FIELD_SCRIPT, 'darkweb') ||
    !ns.exec(FIELD_SCRIPT, 'darkweb', { threads: 1, preventDuplicates: true }, FIELD_VERSION)
  ) {
    ns.tprint('Cannot start agent on darkweb. Home will still collect file reports.');
  }
}

/**
 * Run darknet-agent.js on home to start the field worker and archive reports.
 * @param {NS} ns
 */
export async function main(ns) {
  if (ns.self().server !== 'home') {
    ns.tprint('Run darknet-agent.js on home. Remote hosts use darknet-field.js.');
    return;
  }
  const owner = ns.ps('home').find((proc) => proc.filename === MANAGER_SCRIPT && proc.pid !== ns.pid);
  if (owner) {
    ns.tprint(`Darknet inventory already running on home (PID ${owner.pid}).`);
    return;
  }
  const program = 'DarkscapeNavigator.exe';
  const files = new Set(ns.ls('home').map((name) => name.replace(/^\//, '')));
  if (!files.has(program)) {
    ns.tprint(`Darknet inventory is locked. Purchase ${program} through your TOR router and rerun darknet-agent.js.`);
    return;
  }
  if (!ns.dnet.probe().includes('darkweb')) {
    ns.tprint('Cannot reach darkweb. Home will still collect file reports.');
  } else if (!hasCurrentAgent(ns, 'darkweb')) {
    if (!files.has(FIELD_SCRIPT)) {
      ns.tprint('Missing darknet-field.js on home. Home will still collect file reports.');
    } else {
      startFieldWorker(ns);
    }
  }
  ns.tprint(`Darknet inventory listening on port ${INVENTORY_PORT}. Index: ${INVENTORY_FILE}`);
  ns.disableLog('sleep');
  let blocked = false;
  while (true) {
    try {
      collectReports(ns);
      blocked = false;
    } catch {
      if (!blocked) ns.print(`WARN: Inventory paused. Check port ${INVENTORY_PORT} and ${INVENTORY_FILE}. Will retry.`);
      blocked = true;
    }
    await ns.sleep(1000);
  }
}
