import assert from 'node:assert/strict';
import test from 'node:test';
import { main } from '../src/darknet-agent.js';
import { main as runField } from '../src/darknet-field.js';

const script = 'darknet-agent.js';
const field = 'darknet-field.js';
const program = 'DarkscapeNavigator.exe';
const inventory = 'darknet/inventory.json';
const models = 'darknet/models.json';
const folder = 'darknet/files/';
const path = (name) => name.replace(/^\//, '');

function fixture(t, capacity = 50) {
  const home = new Map([
    [program, ''],
    [field, ''],
  ]);
  const queue = [];
  const modelQueue = [];
  const ports = new Map([
    [4850, queue],
    [4851, modelQueue],
  ]);
  const port = {
    isEmpty: (id) => !ports.get(id).length,
    isFull: (id) => ports.get(id).length >= capacity,
    tryWrite(id, value) {
      if (port.isFull(id)) return false;
      ports.get(id).push(structuredClone(value));
      return true;
    },
    peek: (id) => structuredClone(ports.get(id)[0] ?? 'NULL PORT DATA'),
    read: (id) => ports.get(id).shift() ?? 'NULL PORT DATA',
  };
  const processes = {
    home: [{ filename: script, args: [], pid: 1 }],
    darkweb: [{ filename: field, args: [999], pid: 2 }],
  };
  const scp = t.mock.fn(() => true);
  const exec = t.mock.fn((filename, host, options, ...args) => {
    processes[host].push({ filename, args, pid: 2 });
    return 2;
  });
  function instance(host, disk, pid) {
    return {
      pid,
      port,
      scp,
      exec,
      self: () => ({ server: host, filename: host === 'home' ? script : field }),
      getScriptRam: () => 7.85,
      getServerMaxRam: () => 16,
      getServerUsedRam: () => 0,
      kill: t.mock.fn((target) => {
        const index = processes[host].findIndex((proc) => proc.pid === target);
        if (index === -1) return false;
        processes[host].splice(index, 1);
        return true;
      }),
      ps: (target = host) => processes[target] ?? [],
      dnet: {
        probe: () => (host === 'home' ? ['darkweb'] : []),
        openCache: t.mock.fn((name) => {
          if (!disk.delete(name)) throw new Error('Missing cache');
          return { success: true, message: 'Found a data file.', dataFilePaths: ['clue.data.txt'], karmaLoss: -3 };
        }),
      },
      toast: t.mock.fn(),
      ls: (_, substring = '') => [...disk.keys()].filter((name) => ('/' + name).includes(substring)),
      fileExists: (name) => disk.has(path(name)),
      read: (name) => disk.get(path(name)) ?? '',
      write: (name, value) => disk.set(path(name), value),
      getFileMetadata: (name) => (disk.has(path(name)) ? { btime: 1, mtime: 1, atime: 1 } : null),
      print() {},
      tprint: t.mock.fn(),
      disableLog() {},
    };
  }
  async function run(ns, ticks = 1, onTick = () => {}) {
    const stop = new Error('end simulation');
    ns.sleep = async (ms) => {
      assert.equal(ms, ns === manager ? 1000 : 5000);
      onTick();
      if (--ticks === 0) throw stop;
    };
    const entry = ns === manager ? main : runField;
    await assert.rejects(entry(ns), (error) => error === stop);
  }
  const manager = instance('home', home, 1);
  const worker = (host, disk) => instance(host, disk, host === 'darkweb' ? 2 : 3);
  function entries() {
    const data = JSON.parse(home.get(inventory));
    assert.equal(data.format, 'darknet-inventory-v1');
    return data.entries;
  }
  async function showModels() {
    const lines = [];
    await main({ ...manager, pid: 10, args: ['--models'], tprint: (line) => lines.push(line) });
    return lines.join('\n');
  }
  return { home, manager, worker, run, queue, modelQueue, showModels, entries, processes };
}

test('old reports expire individually while the current tally survives time and a manager restart', async (t) => {
  const { home, manager, run, modelQueue, showModels } = fixture(t);
  const minutes = [1, 4, 8, 12, 15, 19];
  let minute = 1;
  t.mock.method(Date, 'now', () => minute * 60_000);
  const old = { format: 'darknet-model-v1', version: 6, modelId: 'X' };
  modelQueue.push(old, { ...old, version: 7 });
  const sizes = [];
  await run(manager, minutes.length, () => {
    sizes.push(JSON.parse(home.get(models)).older.length);
    minute = minutes[sizes.length] ?? 19;
    if (minute === 4 || minute === 8) modelQueue.push(old);
  });
  assert.deepEqual(sizes, [1, 2, 3, 2, 1, 0]);
  await run(manager);
  const list = await showModels();
  assert.doesNotMatch(list, /v6/);
  assert.match(list, /v7\s+1\s+X/);
});

test('the read-only list groups older versions first and ranks by count within each version', async (t) => {
  const { home, manager, run, modelQueue, showModels } = fixture(t);
  const x = { format: 'darknet-model-v1', version: 6, modelId: 'X' };
  const y = { ...x, modelId: 'Y', version: 7 };
  modelQueue.push({ ...x, modelId: 'Y' }, y, { ...y, modelId: 'Z' }, x, x, y, y);
  await run(manager);
  const before = home.get(models);
  modelQueue.push(x);
  const list = await showModels();
  assert.match(list, /v6\s+2\s+X\s+v6\s+1\s+Y\s+v7\s+3\s+Y\s+v7\s+1\s+Z/);
  assert.equal(home.get(models), before);
  assert.deepEqual(modelQueue, [x]);
  assert.equal(manager.exec.mock.callCount(), 0);
});

test('a report expires at exactly ten minutes even if the manager is stopped', async (t) => {
  const { manager, run, modelQueue, showModels, home } = fixture(t);
  let now = 1_000;
  t.mock.method(Date, 'now', () => now);
  modelQueue.push({ format: 'darknet-model-v1', version: 6, modelId: 'X' });
  await run(manager);
  const saved = home.get(models);
  now += 599_999;
  assert.match(await showModels(), /v6\s+1\s+X/);
  now++;
  assert.match(await showModels(), /No unsupported models/);
  assert.equal(home.get(models), saved);
  await run(manager);
  assert.deepEqual(JSON.parse(home.get(models)).older, []);
});

test('an upgrade resets the previous tally and starts counting late reports from older workers', async (t) => {
  const { home, manager, run, modelQueue, showModels } = fixture(t);
  home.set(
    models,
    JSON.stringify({
      format: 'darknet-model-v1',
      version: 6,
      current: [{ modelId: 'X', count: 152 }],
      older: [],
    }),
  );
  modelQueue.push({ format: 'darknet-model-v1', version: 6, modelId: 'X' });
  await run(manager);
  assert.match(await showModels(), /v6\s+1\s+X/);
  assert.equal(JSON.parse(home.get(models)).version, 7);
});

test('each field worker reports unsupported locked neighbors once per encounter, even without deployment RAM', async (t) => {
  const { manager, worker, run, modelQueue, queue, showModels, entries } = fixture(t);
  const a = worker('A', new Map([['notes.txt', 'saved']]));
  a.hasRootAccess = (host) => host === 'open';
  a.getServerMaxRam = () => 0;
  let scans = 0;
  a.dnet.probe = () => (scans === 2 ? [] : ['D', 'E', 'open', 'offline', 'supported', 'partial', 'covered']);
  a.dnet.getServerDetails = (host) => ({
    isConnectedToCurrentServer: true,
    isOnline: host !== 'offline',
    hasSession: false,
    modelId: host === 'supported' ? 'ZeroLogon' : ['partial', 'covered'].includes(host) ? 'FreshInstall_1.0' : 'X',
    passwordHint: 'private',
    passwordFormat: 'alphabetic',
    passwordLength: host === 'covered' ? 8 : 5,
  });
  await run(a, 4, () => scans++);
  const report = { format: 'darknet-model-v1', version: 7, modelId: 'X' };
  const partial = { ...report, modelId: 'FreshInstall_1.0' };
  assert.deepEqual(modelQueue, [report, report, partial, report, report, partial]);
  assert.equal(queue.length, 1);
  await run(manager);
  assert.equal(entries()[0].name, 'notes.txt');
  assert.match(await showModels(), /v7\s+4\s+X\s+v7\s+2\s+FreshInstall_1.0/);
});

test('a full model port retries next scan without repeating a successful report', async (t) => {
  const { worker, run, modelQueue } = fixture(t, 1);
  const remote = worker('B', new Map());
  remote.hasRootAccess = () => false;
  remote.dnet.probe = () => ['D'];
  remote.dnet.getServerDetails = () => ({ isConnectedToCurrentServer: true, isOnline: true, modelId: 'Y' });
  modelQueue.push('busy');
  const messages = [];
  await run(remote, 3, () => messages.push(...modelQueue.splice(0)));
  assert.deepEqual(messages, ['busy', { format: 'darknet-model-v1', version: 7, modelId: 'Y' }]);
});

test('bad model data leaves unrelated messages, damaged saves and file inventory alone', async (t) => {
  const { manager, home, worker, run, modelQueue, showModels, entries } = fixture(t);
  const report = { format: 'darknet-model-v1', version: 7, modelId: 'X' };
  modelQueue.push({ ...report, version: -1 }, { ...report, modelId: null }, report, 'unrelated');
  home.set(models, '{damaged');
  await run(worker('A', new Map([['notes.txt', 'saved']])));
  await run(manager);
  assert.equal(home.get(models), '{damaged');
  assert.equal(modelQueue.length, 4);
  assert.equal(entries()[0].name, 'notes.txt');
  home.delete(models);
  await run(manager);
  assert.deepEqual(modelQueue, ['unrelated']);
  assert.match(await showModels(), /v7\s+1\s+X/);
});

test('home retries a failed model save without inflating the tally or blocking file collection', async (t) => {
  const { manager, worker, run, modelQueue, showModels, entries } = fixture(t);
  const write = manager.write;
  manager.write = (name, value) => {
    if (path(name) === models) throw new Error('save failed');
    write(name, value);
  };
  const report = { format: 'darknet-model-v1', version: 7, modelId: 'X' };
  modelQueue.push(report);
  await run(worker('B', new Map([['log.txt', 'saved']])));
  await run(manager, 2, () => {
    manager.write = write;
  });
  assert.equal(entries()[0].host, 'B');
  assert.match(await showModels(), /v7\s+1\s+X/);
});

test('home exits before probing when only a similarly named file exists', async (t) => {
  const { home, manager } = fixture(t);
  home.delete(program);
  home.set(program + '.txt', '');
  manager.dnet.probe = t.mock.fn(() => {
    throw new Error('dnet.probe requires DarkscapeNavigator.exe');
  });
  await main(manager);
  assert.equal(manager.dnet.probe.mock.callCount(), 0);
  assert.equal(manager.tprint.mock.callCount(), 1);
  assert.match(manager.tprint.mock.calls[0].arguments[0], /DarkscapeNavigator\.exe.*TOR/);
});

test('home stays active after launching darkweb and a second manager exits without relaunching it', async (t) => {
  const { manager, run, processes } = fixture(t);
  processes.darkweb = [];
  await run(manager, 3);
  manager.ls = () => assert.fail('duplicate manager checked for a program');
  await main({ ...manager, pid: 9, sleep: () => assert.fail('duplicate manager stayed active') });
  assert.equal(manager.scp.mock.callCount(), 1);
  assert.deepEqual(manager.scp.mock.calls[0].arguments, [field, 'darkweb']);
  assert.equal(manager.exec.mock.callCount(), 1);
  assert.deepEqual(manager.exec.mock.calls[0].arguments, [
    field,
    'darkweb',
    { threads: 1, preventDuplicates: true },
    7,
  ]);
});

test('each entry point exits on the wrong host before accessing game files', async (t) => {
  for (const [entry, server] of [
    [main, 'darkweb'],
    [runField, 'home'],
  ]) {
    const ns = { self: () => ({ server }), tprint: t.mock.fn() };
    await entry(ns);
    assert.match(ns.tprint.mock.calls[0].arguments[0], /darknet-agent\.js.*home/);
  }
});

test('home leaves a manually launched field agent on darkweb alone', async (t) => {
  const { manager, processes, run } = fixture(t);
  processes.darkweb = [{ filename: field, args: [], pid: 2 }];
  await run(manager);
  assert.equal(manager.scp.mock.callCount(), 0);
  assert.equal(manager.exec.mock.callCount(), 0);
});

test('home collects reports while darkweb lacks space for a new worker', async (t) => {
  const { manager, worker, processes, run, entries } = fixture(t);
  processes.darkweb = [{ filename: field, args: [5], pid: 7 }];
  manager.getScriptRam = (name, host) => {
    assert.equal(name, field);
    assert.equal(host, 'home');
    return 8;
  };
  manager.getServerUsedRam = () => 8.01;
  await run(worker('beta', new Map([['notes.txt', 'saved']])));
  await run(manager, 3);
  assert.equal(manager.scp.mock.callCount(), 0);
  assert.equal(manager.exec.mock.callCount(), 0);
  assert.equal(processes.darkweb[0].pid, 7);
  assert.equal(entries()[0].host, 'beta');
  assert.equal(manager.tprint.mock.calls.filter((call) => /RAM/.test(call.arguments[0])).length, 1);
});

test('a version 7 field worker replaces version 6 and sends its first report to home', async (t) => {
  const { manager, worker, processes, run, entries } = fixture(t);
  processes.darkweb = [
    { filename: field, args: [6], pid: 7 },
    { filename: 'other.js', args: [], pid: 8 },
  ];
  await run(manager);
  assert.equal(manager.exec.mock.callCount(), 1);
  const remote = worker('darkweb', new Map([['notes.txt', 'saved']]));
  await run(remote);
  assert.deepEqual(
    remote.kill.mock.calls.map((call) => call.arguments),
    [[7]],
  );
  assert.deepEqual(
    processes.darkweb.map(({ filename }) => filename),
    ['other.js', field],
  );
  await run(manager);
  assert.equal(manager.exec.mock.callCount(), 1);
  assert.equal(entries()[0].name, 'notes.txt');
});

test('field detects a legacy worker that returns after the upgrade', async (t) => {
  const { worker, processes, run } = fixture(t);
  const remote = worker('darkweb', new Map());
  processes.darkweb = [{ filename: field, args: [7], pid: remote.pid }];
  let scans = 0;
  await run(remote, 2, () => {
    if (++scans === 1) processes.darkweb.push({ filename: script, args: [4], pid: 7 });
  });
  assert.equal(remote.kill.mock.callCount(), 1);
  assert.deepEqual(remote.kill.mock.calls[0].arguments, [7]);
  assert.equal(processes.darkweb.length, 1);
  assert.equal(processes.darkweb[0].pid, remote.pid);
});

test('home keeps collecting when the field file is missing or deployment fails', async (t) => {
  for (const failure of ['missing', 'copy', 'launch']) {
    const { home, manager, worker, processes, run, entries } = fixture(t);
    processes.darkweb = [{ filename: script, args: [4], pid: 7 }];
    if (failure === 'missing') home.delete(field);
    if (failure === 'copy') manager.scp.mock.mockImplementation(() => false);
    if (failure === 'launch') manager.exec.mock.mockImplementation(() => 0);
    await run(worker('beta', new Map([['notes.txt', 'saved']])));
    await run(manager);
    assert.equal(manager.exec.mock.callCount(), failure === 'launch' ? 1 : 0);
    assert.equal(processes.darkweb[0].pid, 7);
    assert.ok(manager.tprint.mock.calls.some((call) => call.arguments[0].includes('still collect')));
    assert.equal(entries()[0].host, 'beta');
  }
});

test('home numbers conflicts, reuses exact copies and preserves each source across restarts', async (t) => {
  const { home, manager, worker, run, queue, entries } = fixture(t);
  const sources = [
    ['darkweb', 'alpha'],
    ['beta', 'ALPHA'],
    ['gamma', 'alpha'],
  ];
  for (const [host, text] of sources) {
    const disk = new Map([['notes.txt', text]]);
    await run(worker(host, disk), 2);
    assert.equal(disk.get('notes.txt'), text);
  }
  assert.equal(queue.length, sources.length);
  const replay = structuredClone(queue);
  await run(manager);
  assert.equal(queue.length, 0);
  queue.push(...replay);
  await run(manager);
  assert.equal(entries().length, sources.length);
  for (const [host, text] of sources) {
    const record = entries().find((entry) => entry.host === host && entry.name === 'notes.txt');
    assert.equal(home.get(path(record.path)), text);
  }
  assert.equal(home.get(folder + 'notes.txt'), 'alpha');
  assert.equal(home.get(folder + 'notes-1.txt'), 'ALPHA');
  assert.equal(home.has(folder + 'notes-2.txt'), false);
  assert.equal(manager.scp.mock.callCount(), 0);
});

test('home checks suffixes beyond gaps and treats existing empty files as occupied', async (t) => {
  const { home, manager, worker, run, entries } = fixture(t);
  home.set(folder + 'notes.txt', '');
  home.set(folder + 'notes-3.txt', 'saved');
  await run(worker('darkweb', new Map([['notes.txt', 'saved']])));
  await run(manager);
  assert.equal(path(entries()[0].path), folder + 'notes-3.txt');
  assert.equal(home.get(folder + 'notes.txt'), '');
  assert.equal(home.has(folder + 'notes-1.txt'), false);
});

test('home archives readable text and records cache rewards without copying caches', async (t) => {
  const { home, manager, worker, run, entries } = fixture(t);
  const rows = [
    ['guide.lit', '<p>Note</p>', 'guide.lit.txt'],
    ['letter.msg', 'message', 'letter.msg.txt'],
    ['broken.json', '{"test":', 'broken.json'],
    ['prize.cache', '', null],
    ['huge.txt', 'x'.repeat(65537), null],
  ];
  await run(worker('darkweb', new Map(rows)));
  await run(manager);
  assert.equal(entries().length, rows.length);
  const cache = entries().find((entry) => entry.name === 'prize.cache');
  assert.equal(cache.status, 'opened');
  assert.deepEqual(cache.receipt.dataFilePaths, ['clue.data.txt']);
  assert.equal(cache.receipt.karmaLoss, -3);
  assert.equal(manager.toast.mock.callCount(), 0);
  for (const [name, text, filename] of rows) {
    const record = entries().find((entry) => entry.name === name);
    if (filename) {
      assert.equal(path(record.path), folder + filename);
      assert.equal(home.get(folder + filename), text);
    } else {
      assert.equal(record.path, null);
      assert.equal(home.has(folder + name), false);
    }
  }
});

test('a consumed cache reaches home after port pressure and restarts without repeated notifications', async (t) => {
  const { home, manager, worker, run, queue, processes, entries } = fixture(t, 1);
  const disk = new Map([['loot.cache', '']]);
  const remote = worker('darkweb', disk);
  queue.push('busy');
  await run(remote);
  assert.equal(disk.has('loot.cache'), false);
  assert.equal(remote.toast.mock.callCount(), 1);
  assert.equal(remote.tprint.mock.callCount(), 1);
  assert.equal(queue.shift(), 'busy');
  processes.home = [];
  await run(remote);
  assert.equal(queue.length, 0);
  processes.home = [{ filename: script, args: [], pid: 1 }];
  await run(remote);
  assert.equal(queue.length, 1);
  await run(manager);
  await run(remote);
  await run(manager);
  assert.equal(remote.dnet.openCache.mock.callCount(), 1);
  assert.equal(remote.toast.mock.callCount(), 1);
  assert.equal(remote.tprint.mock.callCount(), 1);
  assert.ok(manager.tprint.mock.calls.every((call) => !call.arguments.join(' ').includes('loot.cache')));
  assert.equal(entries().length, 1);
  const saved = JSON.parse(disk.get('darknet-map.txt')).darkweb.files['loot.cache'];
  assert.deepEqual(entries()[0].receipt, saved.receipt);
  assert.equal(home.has(folder + 'loot.cache'), false);
});

test('a full port delays delivery without dropping the first file or repeating it', async (t) => {
  const { manager, worker, run, queue, entries } = fixture(t, 1);
  const disk = new Map([
    ['first.txt', 'one'],
    ['second.txt', 'two'],
  ]);
  const delivered = [];
  await run(worker('darkweb', disk), 3, () => delivered.push(...queue.splice(0)));
  assert.equal(delivered.length, 2);
  for (const message of delivered) {
    queue.push(message);
    await run(manager);
  }
  assert.deepEqual(
    entries()
      .map((entry) => entry.name)
      .sort(),
    ['first.txt', 'second.txt'],
  );
});

test('workers replay locally indexed files once when home starts or changes owners', async (t) => {
  const { worker, run, queue, processes } = fixture(t);
  processes.home = [];
  const counts = [];
  await run(worker('darkweb', new Map([['notes.txt', 'saved']])), 5, () => {
    counts.push(queue.splice(0).length);
    if (counts.length === 1 || counts.length === 3) {
      processes.home = [{ filename: script, args: [], pid: counts.length }];
    }
  });
  assert.deepEqual(counts, [0, 1, 0, 1, 0]);
});

test('an edit after a root match gets its own copy and the original stays intact', async (t) => {
  const { home, manager, worker, run, entries } = fixture(t);
  home.set('notes.txt', 'alpha');
  const disk = new Map([['nested/notes.txt', 'alpha']]);
  const remote = worker('darkweb', disk);
  let mtime = 1;
  remote.getFileMetadata = () => ({ btime: 1, mtime });
  await run(remote, 2, () => {
    disk.set('nested/notes.txt', 'alpha\n');
    mtime++;
  });
  await run(manager);
  assert.deepEqual(
    entries().map((entry) => path(entry.path)),
    ['notes.txt', folder + 'notes-1.txt'],
  );
  assert.equal(home.get('notes.txt'), 'alpha');
  assert.equal(home.has(folder + 'notes.txt'), false);
  assert.equal(home.get(folder + 'notes-1.txt'), 'alpha\n');
});

test('a failed index write is retried without making an extra archive copy', async (t) => {
  const { home, manager, worker, run, queue, entries } = fixture(t);
  await run(worker('darkweb', new Map([['notes.txt', 'alpha']])));
  const write = manager.write;
  manager.write = (name, value) => {
    if (path(name) === inventory) throw new Error('write unavailable');
    write(name, value);
  };
  await run(manager);
  assert.equal(home.get(folder + 'notes.txt'), 'alpha');
  assert.equal(queue.length, 1);
  manager.write = write;
  await run(manager);
  assert.equal(queue.length, 0);
  assert.equal(entries().length, 1);
  assert.equal(home.has(folder + 'notes-1.txt'), false);
});

test('home leaves unrelated port data and a damaged inventory untouched', async (t) => {
  const { home, manager, worker, run, queue, entries } = fixture(t);
  queue.push('other script');
  await run(worker('darkweb', new Map([['notes.txt', 'alpha']])));
  await run(manager);
  assert.equal(queue.length, 2);
  assert.equal(queue.shift(), 'other script');
  assert.deepEqual([...home.keys()], [program, field]);
  for (const data of ['{broken', '{"format":"darknet-inventory-v1","entries":[null]}']) {
    home.set(inventory, data);
    await run(manager);
    assert.equal(queue.length, 1);
    assert.equal(home.get(inventory), data);
    assert.deepEqual([...home.keys()], [program, field, inventory]);
  }
  home.delete(inventory);
  await run(manager);
  assert.equal(entries().length, 1);
});
