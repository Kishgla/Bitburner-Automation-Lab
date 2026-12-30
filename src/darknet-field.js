// ANSI Colors
const RED = '\u001b[31m';
const GREEN = '\u001b[32m';
const YELLOW = '\u001b[33m';
const RESET = '\u001b[0m';

const MAP_FILE = '/darknet-map.txt';
const MAX_FILE_LENGTH = 65_536;
const INVENTORY_PORT = 4850;
const INVENTORY_FORMAT = 'darknet-inventory-v1';
const MODEL_PORT = 4851;
const MODEL_FORMAT = 'darknet-model-v1';
// Keep the launch version in sync across both standalone scripts.
const FIELD_VERSION = 7;
const FIELD_SCRIPT = 'darknet-field.js';
const MANAGER_SCRIPT = 'darknet-agent.js';

/** @typedef {Record<string, string | number>} Finding */
/** @typedef {import('@ns').CacheResult & {openedAt: number}} CacheReceipt */
/** @typedef {{status: string, findings: Finding[], length?: number, raw?: string, btime?: number, mtime?: number, missing?: boolean, receipt?: CacheReceipt}} FileRecord */
/** @typedef {Record<string, FileRecord>} FileIndex */
/** @typedef {Record<string, {lastSeen: number, neighbors: string[], files?: FileIndex}>} DarknetMap */

// Only recognize game fields. Never merge an untrusted JSON object into the map.
const GAME_FIELDS = new Map([
  ['server', 'server'],
  ['hostname', 'server'],
  ['model', 'modelId'],
  ['modelid', 'modelId'],
  ['hint', 'passwordHint'],
  ['clue', 'passwordHint'],
  ['passwordhint', 'passwordHint'],
  ['password', 'password'],
  ['passwordlength', 'passwordLength'],
  ['passwordformat', 'passwordFormat'],
  ['data', 'data'],
]);

/** @param {string} key */
function gameField(key) {
  return GAME_FIELDS.get(key.toLowerCase().replace(/[ _-]/g, ''));
}

/** @param {unknown} root @returns {Finding[]} */
function jsonFindings(root) {
  const pending = [root];
  const findings = [];
  // An iterative walk also handles deeply nested input without overflowing the stack.
  while (pending.length) {
    const node = pending.pop();
    if (!node || typeof node !== 'object') continue;
    /** @type {Finding} */
    const fields = {};
    for (const [key, value] of Object.entries(node)) {
      if (value && typeof value === 'object') {
        pending.push(value);
        continue;
      }
      const field = gameField(key);
      if (field && (typeof value === 'string' || Number.isFinite(value))) fields[field] = value;
    }
    if (Object.keys(fields).length) findings.push(fields);
  }
  return findings;
}

/** @param {string} text @returns {Finding[]} */
function textFindings(text) {
  /** @type {Finding[]} */
  const findings = [];
  for (const row of new Set(text.split(/\r?\n/))) {
    const line = row.trim();
    if (!line) continue;
    // Bitburner's .data.txt clues can name a different server, or no server at all.
    const named = /^Server: (\S+) Password: "(.*)"$/.exec(line);
    const partial = /^The password for (\S+) (contains .+)$/.exec(line);
    if (named) {
      findings.push({ server: named[1], password: named[2] });
    } else if (partial) {
      findings.push({ server: partial[1], passwordHint: partial[2] });
    } else if (line.startsWith('Remember this password: ')) {
      findings.push({ password: line.slice('Remember this password: '.length) });
    } else if (line.startsWith('Some common passwords include ')) {
      for (const candidate of line.slice('Some common passwords include '.length).split(', ')) {
        findings.push({ candidate });
      }
    } else {
      const label = /^([\w -]+)[:=]\s*(.+)$/.exec(line);
      const field = label && gameField(label[1]);
      if (field) findings.push({ [field]: label[2] });
    }
  }
  return findings;
}

/** @param {string} name @param {string} text @returns {FileRecord} */
function processText(name, text) {
  const length = text.length;
  if (length > MAX_FILE_LENGTH) return { status: 'oversized', length, findings: [] };
  if (!text.trim()) return { status: 'empty', length, findings: [] };

  let findings;
  if (name.endsWith('.json')) {
    try {
      findings = jsonFindings(JSON.parse(text));
    } catch {
      return { status: 'invalid-json', length, raw: text, findings: [] };
    }
  } else {
    // Literature is HTML. Treat it as inert text and never render it.
    const plainText = name.endsWith('.lit')
      ? text.replace(/<(?:br|\/p|\/li|\/div)\b[^<>]*>/gi, '\n').replace(/<[^<>]*>/g, '')
      : text;
    findings = textFindings(plainText);
  }
  return { status: 'processed', length, findings };
}

/**
 * A cache is a consumable reward. Literature and messages are fixed game assets.
 * Only text and JSON support file metadata in Bitburner 3.0.2.
 * @param {NS} ns
 * @param {string} name
 * @param {FileRecord | undefined} previous
 * @returns {{record: FileRecord, text?: string}}
 */
function inspectFile(ns, name, previous) {
  if (name.endsWith('.cache')) {
    // An older agent may have catalogued this cache without claiming it.
    if (previous?.receipt) return { record: previous };
    const reward = ns.dnet.openCache(name, true);
    if (!reward.success) throw new Error('Cache was not opened');
    return { record: { status: 'opened', findings: [], receipt: { ...reward, openedAt: Date.now() } } };
  }
  let times;
  if (name.endsWith('.lit') || name.endsWith('.msg')) {
    if (previous) return { record: previous };
  } else {
    const metadata = ns.getFileMetadata(name);
    if (!metadata) throw new Error('File unavailable');
    const { btime, mtime } = metadata;
    if (previous && previous.btime === btime && previous.mtime === mtime) return { record: previous };
    times = { btime, mtime };
  }
  const text = ns.read(name);
  return { record: { ...processText(name, text), ...times }, text };
}

/** Accept existing host maps, but leave unrelated or damaged files untouched.
 * @param {NS} ns
 * @returns {DarknetMap | null}
 */
function readMap(ns) {
  try {
    /** @type {DarknetMap} */
    const map = JSON.parse(ns.read(MAP_FILE));
    if (!map || typeof map !== 'object' || Array.isArray(map)) return null;
    const hosts = Object.values(map);
    if (!hosts.length) return null;
    for (const host of hosts) {
      if (!Number.isFinite(host?.lastSeen) || !Array.isArray(host.neighbors)) return null;
      const files = host.files;
      if (files === undefined) continue; // Maps from before file processing.
      if (!files || typeof files !== 'object' || Array.isArray(files)) return null;
      for (const record of Object.values(files)) {
        if (typeof record?.status !== 'string' || !Array.isArray(record.findings)) return null;
      }
    }
    return map;
  } catch {
    return null;
  }
}

/**
 * Keep the last good file records in memory even when the local map cannot be saved.
 * @param {NS} ns
 * @param {string} hostname
 */
function createMapUpdater(ns, hostname) {
  /** @type {FileIndex} */
  let files = {};
  // Port queues reset with the game. Replay the current inventory once per home owner.
  const sent = new Set();
  let owner = 0;
  const failures = new Set();
  /** @param {string} key @param {string} message */
  function warnOnce(key, message) {
    if (!failures.has(key)) ns.print(`WARN: ${message}`);
    failures.add(key);
  }

  /** @param {string[]} neighbors */
  return function updateMap(neighbors) {
    let names;
    try {
      names = new Set(ns.ls(hostname).map((name) => name.replace(/^\//, '')));
      failures.delete('list');
    } catch {
      warnOnce('list', 'Cannot list files on ' + hostname);
      return;
    }

    // ns.ls returns root-relative names. Never catalog our own output.
    const map = names.delete(MAP_FILE.slice(1)) ? readMap(ns) : {};
    const manager = ns.ps('home').find((proc) => proc.filename === MANAGER_SCRIPT && proc.args[0] !== '--models');
    if (owner !== (manager?.pid ?? 0)) {
      owner = manager?.pid ?? 0;
      sent.clear();
    }
    // A previously unreadable map may contain discoveries from an earlier run.
    files = { ...map?.[hostname]?.files, ...files };
    for (const name of new Set([...names, ...Object.keys(files)])) {
      if (!/\.(cache|txt|lit|msg|json)$/.test(name)) continue;
      const previous = files[name];
      const present = names.has(name);
      if (!present) {
        previous.missing = true;
        // A consumed cache disappears immediately. Its receipt may still need delivery.
        if (!previous.receipt || !name.endsWith('.cache')) continue;
      }
      try {
        const { record, text } = present
          ? inspectFile(ns, name, previous?.missing ? undefined : previous)
          : { record: previous, text: undefined };
        if (record !== previous) {
          files[name] = record;
          sent.delete(name);
          if (record.receipt) {
            const { message, karmaLoss } = record.receipt;
            const notification = `Opened ${name} on ${hostname}. ${message} (karma ${karmaLoss})`;
            ns.tprint(notification);
            ns.toast(notification, 'success', 5000);
          }
          const info = record.status === 'processed' ? `${record.findings.length} findings` : record.status;
          ns.print(`[files] ${name} - ${info}`);
        }
        if (owner && !sent.has(name) && !ns.port.isFull(INVENTORY_PORT)) {
          const { status, length, receipt } = record;
          const metadataOnly = name.endsWith('.cache') || status === 'oversized';
          const report = {
            format: INVENTORY_FORMAT,
            host: hostname,
            name,
            status,
            length,
            receipt,
            text: metadataOnly ? undefined : (text ?? ns.read(name)),
          };
          if (ns.port.tryWrite(INVENTORY_PORT, report)) sent.add(name);
        }
        failures.delete(name);
      } catch {
        warnOnce(name, `Cannot process or report ${name}. Will retry.`);
      }
    }

    if (!map) {
      warnOnce('map', `Leaving unreadable or unrecognized ${MAP_FILE} untouched. Keeping results in memory.`);
      return;
    }
    failures.delete('map');
    map[hostname] = { ...map[hostname], lastSeen: Date.now(), neighbors, files };
    try {
      ns.write(MAP_FILE, JSON.stringify(map), 'w');
      failures.delete('write');
    } catch {
      warnOnce('write', `Cannot save ${MAP_FILE}. Keeping results in memory.`);
    }
  };
}

/** Select an existing solver without attempting it during the reporting check.
 * @param {ReturnType<NS['dnet']['getServerDetails']>} details
 */
function solverFor(details) {
  switch (details.modelId) {
    case 'ZeroLogon':
      return solveZeroLogon;
    case 'FreshInstall_1.0':
      if (details.passwordFormat === 'alphabetic' && details.passwordLength === 8) return solveFreshInstall;
  }
}

/** @param {NS} ns @param {string} server */
async function solveZeroLogon(ns, server) {
  const result = await ns.dnet.authenticate(server, '');
  if (result.success === false) {
    const log = await ns.dnet.heartbleed(server, { peek: true });
    ns.print(`${YELLOW}Heartbleed log for ${server}: ${log.logs.join('\n')}${RESET}`);
  }
  return result.success;
}

/** @param {NS} ns @param {string} server */
async function solveFreshInstall(ns, server) {
  await ns.dnet.authenticate(server, 'password');
}

/**
 * Track one initial round of full updates from neighboring field agents.
 * An empty queue ends the round. A new round starts with a fresh set.
 * @param {readonly string[]} neighbors
 */
export function createInitialSync(neighbors) {
  /** @type {Set<string>} */
  const syncedNeighbors = new Set();
  let syncQueue = [...new Set(neighbors)];

  return {
    get next() {
      return syncQueue.at(0);
    },

    /** @param {string} neighbor */
    complete(neighbor) {
      // A late or duplicate completion must never remove another neighbor.
      if (!syncQueue.length || syncQueue[0] !== neighbor) return false;
      syncQueue.shift();
      syncedNeighbors.add(neighbor);
      if (!syncQueue.length) syncedNeighbors.clear();
      return true;
    },

    /** @param {readonly string[]} visible */
    rescan(visible) {
      if (!syncQueue.length) return;
      syncQueue = [...new Set(visible)].filter((neighbor) => !syncedNeighbors.has(neighbor));
      if (!syncQueue.length) syncedNeighbors.clear();
    },
  };
}

/** @param {import('@ns').ProcessInfo} proc */
function isWorker(proc) {
  // On a remote host, darknet-agent.js is a pre-split worker.
  return proc.filename === FIELD_SCRIPT || proc.filename === MANAGER_SCRIPT;
}

/** @param {import('@ns').ProcessInfo} proc */
function isCurrentWorker(proc) {
  if (!isWorker(proc)) return false;
  // A field worker started manually in the Dark Net browser may have no arguments.
  if (proc.filename === FIELD_SCRIPT && proc.args.length === 0) return true;
  const version = Number(proc.args[0] ?? 0);
  return !Number.isFinite(version) || version >= FIELD_VERSION;
}

/** @param {NS} ns @param {string} host @param {number} required */
function canDeploy(ns, host, required) {
  if (ns.ps(host).some(isCurrentWorker)) return false;
  // Used RAM already includes the owner's blocked RAM. A replacement must fit beside the old worker.
  const free = Math.round((ns.getServerMaxRam(host) - ns.getServerUsedRam(host)) * 100) / 100;
  return required > 0 && free >= required;
}

/**
 * Launched remotely with the field version or manually with no arguments.
 * Updates the local map, opens caches and sends inventory reports to home.
 * @param {NS} ns
 */
export async function main(ns) {
  const { server: hostname, ramUsage } = ns.self();
  if (hostname === 'home') {
    ns.tprint('Run darknet-agent.js on home. Remote hosts use darknet-field.js.');
    return;
  }

  const updateMap = createMapUpdater(ns, hostname);
  /** @type {Set<string>} */
  const awaitingSession = new Set();
  /** @type {Map<string, string>} Neighbors reported during this encounter. */
  const reported = new Map();
  while (true) {
    // A v4 neighbor only knows the old filename and can relaunch it after this host upgrades.
    const others = ns.ps(hostname).filter((proc) => proc.pid !== ns.pid && isWorker(proc));
    if (others.some(isCurrentWorker)) return;
    for (const proc of others) {
      if (!ns.kill(proc.pid)) return;
    }

    // check neighboring nodes for potential new connections
    const neighbors = ns.dnet.probe();

    updateMap(neighbors);
    for (const host of awaitingSession) {
      if (!neighbors.includes(host)) awaitingSession.delete(host);
    }
    for (const host of reported.keys()) {
      if (!neighbors.includes(host)) reported.delete(host);
    }

    // connect to new nodes
    for (const neighbor of neighbors) {
      if (neighbor === 'home') continue;
      const details = ns.dnet.getServerDetails(neighbor);
      if (!details.isConnectedToCurrentServer || !details.isOnline) {
        reported.delete(neighbor);
        awaitingSession.delete(neighbor);
        continue;
      }

      // The model is useful to home even if this host cannot fit another worker.
      const unlocked = details.hasSession || ns.hasRootAccess(neighbor);
      const solve = solverFor(details);
      if (!unlocked && !solve) {
        awaitingSession.delete(neighbor);
        const { modelId } = details;
        if (modelId && reported.get(neighbor) !== modelId) {
          const report = { format: MODEL_FORMAT, version: FIELD_VERSION, modelId };
          if (ns.port.tryWrite(MODEL_PORT, report)) reported.set(neighbor, modelId);
        }
        continue;
      }
      reported.delete(neighbor);
      if (!canDeploy(ns, neighbor, ramUsage)) {
        awaitingSession.delete(neighbor);
        continue;
      }

      if (!details.hasSession) {
        // A browser unlock gives the player access, but the session belongs to a single PID.
        if (unlocked && awaitingSession.has(neighbor)) continue;
        // Keep the existing ZeroLogon path available after a worker restart.
        const solved = (!unlocked || details.modelId === 'ZeroLogon') && (await solve?.(ns, neighbor));
        if (!solved) {
          if (unlocked) {
            awaitingSession.add(neighbor);
            ns.tprint(
              `${neighbor} is unlocked. The agent on ${hostname} needs its own session. ` +
                `Start ${FIELD_SCRIPT} on ${neighbor} in the Dark Net browser.`,
            );
          } else {
            awaitingSession.delete(neighbor);
            ns.print(`${RED}Failed to solve server: ${neighbor}${RESET}`);
          }
          continue;
        }
        // The game can change while this script is waiting for a session.
        if (!canDeploy(ns, neighbor, ramUsage)) continue;
      }
      awaitingSession.delete(neighbor);

      // copy the agent onto the new node
      if (!ns.scp(FIELD_SCRIPT, neighbor)) {
        ns.print(`${RED}Failed to copy script to: ${neighbor}${RESET}`);
        continue;
      }

      // then execute it
      const pid = ns.exec(FIELD_SCRIPT, neighbor, { threads: 1, preventDuplicates: true }, FIELD_VERSION);
      if (pid === 0) {
        ns.print(`${RED}Failed to execute script on: ${neighbor}${RESET}`);
      } else {
        ns.print(`${GREEN}Successfully executed script on: ${neighbor}${RESET}`);
      }
    }

    await ns.sleep(5000);
  }
}
