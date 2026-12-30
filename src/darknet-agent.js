const MAX_FILE_LENGTH = 65_536;
const INVENTORY_PORT = 4850;
const INVENTORY_FILE = '/darknet/inventory.json';
const INVENTORY_FORMAT = 'darknet-inventory-v1';
const ARCHIVE = 'darknet/files/';
const MODEL_PORT = 4851;
const MODEL_FORMAT = 'darknet-model-v1';
const MODEL_FILE = '/darknet/models.json';
const OLD_REPORT_LIFETIME = 10 * 60_000;
// Keep the launch version in sync across both standalone scripts.
const FIELD_VERSION = 7;
const FIELD_SCRIPT = 'darknet-field.js';
const MANAGER_SCRIPT = 'darknet-agent.js';

/** @typedef {import('@ns').CacheResult & {openedAt: number}} CacheReceipt */
/** @typedef {{host: string, name: string, status: string, length?: number, receipt?: CacheReceipt}} Discovery */
/** @typedef {Discovery & {format: string, text?: string}} Report */
/** @typedef {Discovery & {path: string | null, firstSeen: number}} InventoryEntry */
/** @typedef {{modelId: string, count: number}} ModelCount */
/** @typedef {{version: number, modelId: string, receivedAt: number}} OldReport */
/** @typedef {{format: string, version: number, current: ModelCount[], older: OldReport[]}} ModelTally */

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
    if (path === INVENTORY_FILE.slice(1) || path === MODEL_FILE.slice(1)) continue;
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

/** @param {string} name */
function validModel(name) {
  return typeof name === 'string' && name.trim().length > 0 && !/[\r\n\t]/.test(name);
}

/** @param {NS} ns @returns {ModelTally} */
function loadModels(ns) {
  if (!ns.ls('home').some((name) => name.replace(/^\//, '') === MODEL_FILE.slice(1))) {
    return { format: MODEL_FORMAT, version: FIELD_VERSION, current: [], older: [] };
  }
  /** @type {ModelTally} */
  const data = JSON.parse(ns.read(MODEL_FILE));
  if (
    data?.format !== MODEL_FORMAT ||
    !Number.isSafeInteger(data.version) ||
    data.version < 1 ||
    data.version > FIELD_VERSION ||
    !Array.isArray(data.current) ||
    !data.current.every((row) => validModel(row?.modelId) && Number.isSafeInteger(row.count) && row.count > 0) ||
    !Array.isArray(data.older) ||
    !data.older.every(
      (row) =>
        validModel(row?.modelId) &&
        Number.isSafeInteger(row.version) &&
        row.version > 0 &&
        row.version < data.version &&
        Number.isFinite(row.receivedAt),
    )
  ) {
    throw new Error('Unrecognized model tally');
  }
  return data;
}

/** @param {ModelTally} data @param {number} now */
function pruneModels(data, now) {
  if (data.version !== FIELD_VERSION) {
    data.version = FIELD_VERSION;
    data.current = [];
    data.older = [];
    return true;
  }
  const before = data.older.length;
  data.older = data.older.filter((report) => now - report.receivedAt < OLD_REPORT_LIFETIME);
  return data.older.length !== before;
}

/** @param {NS} ns */
function createModelCollector(ns) {
  /** @type {ModelTally | undefined} */
  let data;
  let dirty = false;
  return function collectModels() {
    data ??= loadModels(ns);
    const now = Date.now();
    if (pruneModels(data, now)) dirty = true;
    for (let i = 0; i < 32 && !ns.port.isEmpty(MODEL_PORT); i++) {
      const message = ns.port.peek(MODEL_PORT);
      if (message?.format !== MODEL_FORMAT) break;
      const { version, modelId } = ns.port.read(MODEL_PORT);
      if (!validModel(modelId) || !Number.isSafeInteger(version) || version < 1 || version > FIELD_VERSION) continue;
      if (version === FIELD_VERSION) {
        // These all reset together on upgrade, so only the count needs to survive.
        const row = data.current.find((entry) => entry.modelId === modelId);
        if (row) row.count++;
        else data.current.push({ modelId, count: 1 });
      } else {
        data.older.push({ version, modelId, receivedAt: now });
      }
      dirty = true;
    }
    // Keep the batch in memory for the next tick if the write fails.
    if (dirty) {
      ns.write(MODEL_FILE, JSON.stringify(data), 'w');
      dirty = false;
    }
    if (!ns.port.isEmpty(MODEL_PORT) && ns.port.peek(MODEL_PORT)?.format !== MODEL_FORMAT) {
      throw new Error('Model port in use');
    }
  };
}

/** @param {NS} ns */
function showModels(ns) {
  const data = loadModels(ns);
  pruneModels(data, Date.now());
  const rows = data.current.map(({ modelId, count }) => ({ version: data.version, modelId, count }));
  for (const { version, modelId } of data.older) {
    const row = rows.find((entry) => entry.version === version && entry.modelId === modelId);
    if (row) row.count++;
    else rows.push({ version, modelId, count: 1 });
  }
  rows.sort((a, b) => a.version - b.version || b.count - a.count || a.modelId.localeCompare(b.modelId));
  const lines = [`Unsupported models (current field v${FIELD_VERSION})`, 'Agent   Reports  Model'];
  for (const { version, count, modelId } of rows) {
    lines.push(`${('v' + version).padEnd(8)}${String(count).padStart(7)}  ${modelId}`);
  }
  ns.tprint(rows.length ? lines.join('\n') : 'No unsupported models reported.');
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
 * Run darknet-agent.js on home to start the field worker and collect reports.
 * Pass --models to print the saved priorities and exit without starting a manager.
 * @param {NS} ns
 */
export async function main(ns) {
  if (ns.self().server !== 'home') {
    ns.tprint('Run darknet-agent.js on home. Remote hosts use darknet-field.js.');
    return;
  }
  if (ns.args?.[0] === '--models') {
    try {
      showModels(ns);
    } catch {
      ns.tprint(`Cannot read model reports. Check ${MODEL_FILE}.`);
    }
    return;
  }
  const owner = ns
    .ps('home')
    .find((proc) => proc.filename === MANAGER_SCRIPT && proc.pid !== ns.pid && proc.args[0] !== '--models');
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
  ns.tprint(
    `Darknet inventory on port ${INVENTORY_PORT} saves to ${INVENTORY_FILE}. Use run darknet-agent.js --models for priorities.`,
  );
  ns.disableLog('sleep');
  let blocked = false;
  const collectModels = createModelCollector(ns);
  let modelsBlocked = false;
  while (true) {
    try {
      collectReports(ns);
      blocked = false;
    } catch {
      if (!blocked) ns.print(`WARN: Inventory paused. Check port ${INVENTORY_PORT} and ${INVENTORY_FILE}. Will retry.`);
      blocked = true;
    }
    try {
      collectModels();
      modelsBlocked = false;
    } catch {
      if (!modelsBlocked) ns.print(`WARN: Model tally paused. Check port ${MODEL_PORT} and ${MODEL_FILE}. Will retry.`);
      modelsBlocked = true;
    }
    await ns.sleep(1000);
  }
}
