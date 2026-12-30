import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialSync, main } from '../src/darknet-field.js';

const mapFile = 'darknet-map.txt';
const script = 'darknet-field.js';
const path = (name) => name.replace(/^\//, '');

test('D keeps A and B complete when C disappears and syncs E before F', () => {
  const sync = createInitialSync(['A', 'B', 'C']);
  assert.equal(sync.next, 'A');
  sync.complete('A');
  assert.equal(sync.next, 'B');
  sync.complete('B');
  assert.equal(sync.next, 'C');

  sync.rescan(['A', 'B', 'E', 'F']);
  assert.equal(sync.next, 'E');
  sync.complete('E');
  assert.equal(sync.next, 'F');
  sync.rescan(['A', 'B', 'E', 'F']);
  assert.equal(sync.next, 'F');
  sync.complete('F');
  assert.equal(sync.next, undefined);
});

test('D retries C when it returns before the end of the initial sync round', () => {
  const sync = createInitialSync(['A', 'B', 'C']);
  sync.complete('A');
  sync.complete('B');
  assert.equal(sync.next, 'C');

  sync.rescan(['A', 'B', 'E', 'F']);
  sync.complete('E');
  assert.equal(sync.next, 'F');

  sync.rescan(['A', 'C', 'E', 'G']);
  assert.equal(sync.next, 'C');
  sync.complete('C');
  assert.equal(sync.next, 'G');
  sync.complete('G');
  assert.equal(sync.next, undefined);
});

test('a late completion from C cannot consume E, and duplicate names need only one update', () => {
  const sync = createInitialSync(['C']);
  sync.rescan(['E', 'E', 'F']);
  assert.equal(sync.complete('C'), false);
  assert.equal(sync.next, 'E');
  assert.equal(sync.complete('E'), true);
  assert.equal(sync.complete('E'), false);
  assert.equal(sync.next, 'F');
  sync.complete('F');
  assert.equal(sync.next, undefined);
});

test('a finished round stays closed and a fresh round has no memory of it', () => {
  const sync = createInitialSync(['A', 'B']);
  sync.complete('A');
  sync.rescan(['A']);
  assert.equal(sync.next, undefined);
  sync.rescan(['B']);
  assert.equal(sync.next, undefined);
  assert.equal(createInitialSync(['A']).next, 'A');
  assert.equal(createInitialSync([]).next, undefined);
});

function fixture(t, entries) {
  const disk = new Map(entries);
  const modified = new Map();
  const reads = [];
  const logs = [];
  let now = 10000;
  t.mock.method(Date, 'now', () => now);
  const ns = {
    pid: 1,
    self: () => ({ server: 'darkweb', filename: script, ramUsage: 7.85 }),
    getServerMaxRam: () => 16,
    getServerUsedRam: () => 0,
    hasRootAccess: () => true,
    port: { tryWrite: t.mock.fn(() => true) },
    ps: () => [],
    dnet: {
      probe: () => ['neighbor'],
      getServerDetails: () => ({ isConnectedToCurrentServer: true, isOnline: true, hasSession: true }),
      openCache: t.mock.fn((name) => {
        if (!disk.delete(name)) throw new Error('Cache unavailable');
        return { success: true, message: 'Found $500.', money: 500, karmaLoss: -2 };
      }),
    },
    scp: t.mock.fn(() => true),
    exec: t.mock.fn(() => 2),
    ls: () => [...disk.keys()],
    fileExists: (name) => disk.has(path(name)),
    getFileMetadata(name) {
      const file = path(name);
      if (!disk.has(file)) return null;
      if (!/\.(txt|json)$/.test(file)) throw new Error('Unsupported metadata');
      return { btime: 1, mtime: modified.get(file) ?? 1, atime: now };
    },
    read(name) {
      const file = path(name);
      reads.push(file);
      const value = disk.get(file);
      if (value instanceof Error) throw value;
      return value ?? '';
    },
    write: t.mock.fn((name, value) => {
      disk.set(path(name), value);
      modified.set(path(name), now);
    }),
    rm: t.mock.fn(),
    disableLog() {},
    toast: t.mock.fn(),
    tprint: t.mock.fn(),
    print: (...args) => logs.push(args.join(' ')),
  };
  async function run(ticks = 1, onTick = () => {}) {
    const stop = new Error('end of simulation');
    ns.sleep = async (ms) => {
      assert.equal(ms, 5000);
      now += ms;
      onTick();
      if (--ticks === 0) throw stop;
    };
    await assert.rejects(main(ns), (error) => error === stop);
  }
  return { ns, run, disk, modified, reads, logs, map: () => JSON.parse(disk.get(mapFile)) };
}

test('prints and toasts each cache reward once and leaves ordinary files untouched', async (t) => {
  const rows = [
    ['first.cache', '', 'opened'],
    ['second.d.cache', '', 'opened'],
    ['empty.txt', '   ', 'empty'],
    ['large.json', 'x'.repeat(65537), 'oversized'],
    ['broken.json', '{"password":"toy"', 'invalid-json'],
    ['note.data.txt', 'Server: target Password: "toy"', 'processed', { server: 'target', password: 'toy' }],
    ['guide.lit', '<p>Hint: <b>toy</b></p>', 'processed', { passwordHint: 'toy' }],
    ['notice.msg', 'Model: MockModel', 'processed', { modelId: 'MockModel' }],
    [
      'folder/data.json',
      '{"list":[{"modelId":"MockModel","passwordHint":"toy"}]}',
      'processed',
      { modelId: 'MockModel', passwordHint: 'toy' },
    ],
  ];
  const { ns, run, reads, logs, disk, map } = fixture(t, [
    ['unreadable.txt', new Error('read failed')],
    ['ignored.js', 'toy'],
    ...rows,
  ]);
  ns.ls = () => [...disk.keys(), '/note.data.txt', 'note.data.txt', 'first.cache'];
  await run(2);
  const { files } = map().darkweb;
  for (const [name, content, status, finding] of rows) {
    assert.equal(files[name]?.status, status, name);
    if (finding) assert.deepEqual(files[name].findings, [finding], name);
    assert.equal(reads.filter((file) => file === name).length, status === 'opened' ? 0 : 1, name);
    if (status === 'opened') {
      assert.equal(disk.has(name), false);
      assert.equal(files[name].receipt.money, 500);
      assert.equal(files[name].receipt.karmaLoss, -2);
    } else {
      assert.equal(disk.get(name), content, name);
    }
  }
  assert.equal(files['broken.json'].raw, disk.get('broken.json'));
  assert.equal(files['large.json'].raw, undefined);
  assert.equal(files[mapFile], undefined);
  assert.equal(reads.includes('ignored.js'), false);
  assert.ok(reads.includes('unreadable.txt'));
  assert.doesNotMatch(logs.join('\n'), /toy|MockModel/);
  assert.deepEqual(
    ns.dnet.openCache.mock.calls.map((call) => call.arguments),
    [
      ['first.cache', true],
      ['second.d.cache', true],
    ],
  );
  assert.equal(ns.toast.mock.callCount(), 2);
  assert.equal(ns.tprint.mock.callCount(), 2);
  for (const [i, name] of ['first.cache', 'second.d.cache'].entries()) {
    const [message, variant, duration] = ns.toast.mock.calls[i].arguments;
    assert.deepEqual(ns.tprint.mock.calls[i].arguments, [message]);
    assert.equal(duration, 5000);
    assert.ok(
      message.includes(name) && message.includes('darkweb') && message.includes('$500') && message.includes('-2'),
    );
    assert.equal(variant, 'success');
  }
  assert.equal(ns.rm.mock.callCount(), 0);
  for (const call of ns.write.mock.calls) assert.equal(path(call.arguments[0]), mapFile);
  assert.equal(ns.exec.mock.callCount(), 2);
  assert.equal(ns.scp.mock.callCount(), 2);
  for (const call of ns.scp.mock.calls) assert.deepEqual(call.arguments.slice(0, 2), [script, 'neighbor']);
  for (const call of ns.exec.mock.calls) {
    assert.deepEqual(call.arguments, [script, 'neighbor', { threads: 1, preventDuplicates: true }, 7]);
  }
});

test('field respects manual, current and newer workers locally and on its neighbors', async (t) => {
  for (const args of [[], [7], [8]]) {
    const { ns, run } = fixture(t, []);
    const existing = { filename: script, pid: 7, args };
    ns.ps = () => [existing];
    await main(ns);
    assert.equal(ns.write.mock.callCount(), 0);
    ns.ps = (host) => (host === 'neighbor' ? [existing] : []);
    await run();
    assert.equal(ns.scp.mock.callCount(), 0);
    assert.equal(ns.exec.mock.callCount(), 0);
  }
});

test('field skips a shortfall across scans and launches once at an exact fit including blocked RAM', async (t) => {
  const { ns, run } = fixture(t, []);
  ns.self = () => ({ server: 'darkweb', filename: script, ramUsage: 7.9 });
  ns.getServerMaxRam = () => 8;
  let used = 0.11;
  ns.getServerUsedRam = () => used;
  ns.dnet.getServerDetails = () => ({
    isConnectedToCurrentServer: true,
    isOnline: true,
    hasSession: true,
    blockedRam: 0.1,
  });
  let scans = 0;
  await run(3, () => {
    if (++scans <= 2) {
      assert.equal(ns.scp.mock.callCount(), 0);
      assert.equal(ns.exec.mock.callCount(), 0);
    }
    if (scans === 2) used = 0.1;
  });
  assert.equal(ns.scp.mock.callCount(), 1);
  assert.equal(ns.exec.mock.callCount(), 1);
});

test('low RAM on one neighbor leaves other neighbors eligible for deployment', async (t) => {
  const { ns, run } = fixture(t, []);
  ns.dnet.probe = () => ['small', 'ready'];
  ns.getServerMaxRam = (host) => (host === 'small' ? 4 : 16);
  await run();
  assert.equal(ns.scp.mock.callCount(), 1);
  assert.equal(ns.scp.mock.calls[0].arguments[1], 'ready');
  assert.equal(ns.exec.mock.callCount(), 1);
  assert.equal(ns.exec.mock.calls[0].arguments[1], 'ready');
});

test('field notices a browser unlock once and waits for its own session before deploying', async (t) => {
  const { ns, run } = fixture(t, []);
  let scans = 0;
  ns.hasRootAccess = (host) => host === 'neighbor' && scans >= 1;
  ns.dnet.getServerDetails = () => ({
    isConnectedToCurrentServer: true,
    isOnline: true,
    modelId: 'MockModel',
    hasSession: scans >= 3,
  });
  await run(4, () => {
    if (scans === 0) assert.equal(ns.tprint.mock.callCount(), 0);
    if (scans < 3) {
      assert.equal(ns.scp.mock.callCount(), 0);
      assert.equal(ns.exec.mock.callCount(), 0);
    }
    scans++;
  });
  assert.equal(ns.tprint.mock.callCount(), 1);
  assert.match(ns.tprint.mock.calls[0].arguments[0], /neighbor.*unlocked.*darknet-field\.js/i);
  assert.equal(ns.port.tryWrite.mock.callCount(), 1);
  assert.equal(ns.scp.mock.callCount(), 1);
  assert.equal(ns.exec.mock.callCount(), 1);
});

test('a manual launch clears the notice and a later stop makes the unlocked node eligible again', async (t) => {
  const { ns, run } = fixture(t, []);
  ns.dnet.getServerDetails = () => ({ isConnectedToCurrentServer: true, isOnline: true, hasSession: false });
  let scans = 0;
  ns.ps = (host) => (host === 'neighbor' && scans === 1 ? [{ filename: script, args: [], pid: 8 }] : []);
  await run(4, () => {
    scans++;
    assert.equal(ns.tprint.mock.callCount(), scans < 3 ? 1 : 2);
  });
  assert.equal(ns.exec.mock.callCount(), 0);
  assert.equal(ns.scp.mock.callCount(), 0);
});

test('a restarted field worker can still use the existing ZeroLogon path on an unlocked node', async (t) => {
  const { ns, run } = fixture(t, []);
  ns.dnet.getServerDetails = () => ({
    isConnectedToCurrentServer: true,
    isOnline: true,
    modelId: 'ZeroLogon',
    hasSession: false,
  });
  ns.dnet.authenticate = t.mock.fn(async () => ({ success: true }));
  await run();
  assert.equal(ns.exec.mock.callCount(), 1);
  assert.equal(ns.tprint.mock.callCount(), 0);
});

test('field rechecks free RAM after waiting for a game session', async (t) => {
  const { ns, run } = fixture(t, []);
  let used = 0;
  ns.getServerUsedRam = () => used;
  ns.hasRootAccess = () => false;
  ns.dnet.getServerDetails = () => ({
    isConnectedToCurrentServer: true,
    isOnline: true,
    modelId: 'ZeroLogon',
    hasSession: false,
  });
  ns.dnet.authenticate = t.mock.fn(async () => {
    used = 12;
    return { success: true };
  });
  await run();
  assert.equal(ns.dnet.authenticate.mock.callCount(), 1);
  assert.equal(ns.scp.mock.callCount(), 0);
  assert.equal(ns.exec.mock.callCount(), 0);
});

test('field skips a second deployment when another worker starts during authentication and both would fit', async (t) => {
  const { ns, run } = fixture(t, []);
  const workers = [];
  ns.ps = (host) => (host === 'neighbor' ? [...workers] : []);
  ns.getServerUsedRam = () => workers.length * ns.self().ramUsage;
  ns.hasRootAccess = () => false;
  ns.dnet.getServerDetails = () => ({
    isConnectedToCurrentServer: true,
    isOnline: true,
    modelId: 'ZeroLogon',
    hasSession: false,
  });
  ns.dnet.authenticate = t.mock.fn(async () => {
    workers.push({ filename: script, args: [7], pid: 8 });
    return { success: true };
  });
  await run();
  assert.equal(ns.dnet.authenticate.mock.callCount(), 1);
  assert.ok(ns.getServerMaxRam() - ns.getServerUsedRam() >= ns.self().ramUsage);
  assert.equal(ns.scp.mock.callCount(), 0);
  assert.equal(ns.exec.mock.callCount(), 0);
});

test('field upgrades older neighbors and continues scanning after a failed launch', async (t) => {
  const { ns, run, logs } = fixture(t, []);
  ns.ps = (host) => (host === 'neighbor' ? [{ filename: 'darknet-agent.js', pid: 7, args: [4] }] : []);
  ns.exec.mock.mockImplementationOnce(() => 0);
  await run(2);
  assert.equal(ns.exec.mock.callCount(), 2);
  assert.ok(logs.some((line) => line.includes('Failed to execute')));
});

test('old cache records are claimed and failed attempts never produce success notifications', async (t) => {
  const old = { darkweb: { lastSeen: 1, neighbors: [], files: { 'old.cache': { status: 'cache', findings: [] } } } };
  const { ns, run, disk, map } = fixture(t, [
    [mapFile, JSON.stringify(old)],
    ['old.cache', ''],
    ['other.cache', ''],
  ]);
  const open = ns.dnet.openCache;
  let failures = 0;
  ns.dnet.openCache = (name, suppressToast) => {
    if (name === 'old.cache') {
      if (++failures === 1) return { success: false, message: 'Unavailable' };
      if (failures === 2) throw new Error('Try again');
      disk.set('reward.data.txt', 'Hint: toy');
    }
    return open(name, suppressToast);
  };
  const notifications = [];
  await run(4, () => {
    assert.equal(ns.tprint.mock.callCount(), ns.toast.mock.callCount());
    notifications.push(ns.toast.mock.callCount());
  });
  assert.deepEqual(notifications, [1, 1, 2, 2]);
  assert.equal(ns.exec.mock.callCount(), 4);
  assert.equal(map().darkweb.files['old.cache'].status, 'opened');
  assert.deepEqual(map().darkweb.files['reward.data.txt'].findings, [{ passwordHint: 'toy' }]);
});

test('refreshes same-length edits and preserves discoveries across scans and restarts', async (t) => {
  const other = { lastSeen: 5, neighbors: ['darkweb'] };
  const previous = { darkweb: { lastSeen: 1, neighbors: [], extra: 42 }, other };
  const { run, disk, modified, reads, map } = fixture(t, [
    [mapFile, JSON.stringify(previous)],
    ['note.txt', 'Hint: one'],
    ['info.json', '{"passwordHint":"foo"}'],
  ]);
  const hints = [];
  await run(3, () => {
    const { files } = map().darkweb;
    hints.push(files['note.txt'].findings[0].passwordHint);
    if (hints.length === 2) {
      disk.set('note.txt', 'Hint: two');
      modified.set('note.txt', Date.now());
    }
  });
  await run();
  assert.deepEqual(hints, ['one', 'one', 'two']);
  assert.deepEqual(reads.filter((file) => file !== mapFile).sort(), ['info.json', 'note.txt', 'note.txt']);
  const { darkweb, other: untouched } = map();
  assert.deepEqual(untouched, other);
  assert.equal(darkweb.extra, 42);
  assert.ok(darkweb.lastSeen > previous.darkweb.lastSeen);
  assert.deepEqual(darkweb.neighbors, ['neighbor']);
  assert.deepEqual(darkweb.files['note.txt'].findings, [{ passwordHint: 'two' }]);
  assert.deepEqual(darkweb.files['info.json'].findings, [{ passwordHint: 'foo' }]);
});

test('unrecognized maps survive intact and do not block file scans or neighbors', async (t) => {
  const damaged = { darkweb: { lastSeen: 4, neighbors: [], files: { 'missing.txt': null } } };
  for (const original of ['{broken', '', '{"unrelated":true}', JSON.stringify(damaged)]) {
    const { run, ns, disk, reads } = fixture(t, [
      [mapFile, original],
      ['hint.txt', 'Hint: toy'],
    ]);
    await run(2);
    assert.equal(disk.get(mapFile), original);
    assert.equal(ns.write.mock.callCount(), 0);
    assert.equal(reads.filter((file) => file === 'hint.txt').length, 1);
    assert.equal(ns.exec.mock.callCount(), 2);
  }
});

test('merges saved and new observations when a map becomes readable again', async (t) => {
  const previous = { status: 'processed', findings: [{ modelId: 'Old' }] };
  const saved = { darkweb: { lastSeen: 1, neighbors: [], files: { 'old.msg': previous } } };
  const { run, disk, map } = fixture(t, [
    [mapFile, new Error('temporary')],
    ['new.msg', 'Model: New'],
  ]);
  await run(2, () => {
    if (disk.get(mapFile) instanceof Error) disk.set(mapFile, JSON.stringify(saved));
  });
  assert.deepEqual(map().darkweb.files['old.msg'], { ...previous, missing: true });
  assert.deepEqual(map().darkweb.files['new.msg'].findings, [{ modelId: 'New' }]);
});

test('keeps game clues tied to their source without guessing a destination', async (t) => {
  const clues = [
    'Remember this password: toy',
    'Remember this password: toy',
    'The password for puzzle:two contains 2 and 8',
    'Some common passwords include green, orange',
  ].join('\n');
  const { run, map, logs } = fixture(t, [['clues.data.txt', clues]]);
  await run(2);
  assert.deepEqual(map().darkweb.files['clues.data.txt'].findings, [
    { password: 'toy' },
    { server: 'puzzle:two', passwordHint: 'contains 2 and 8' },
    { candidate: 'green' },
    { candidate: 'orange' },
  ]);
  assert.equal(logs.filter((line) => line.includes('clues.data.txt')).length, 1);
  assert.doesNotMatch(logs.join('\n'), /puzzle:two|toy|green|orange/);
});

test('observes a reappearing game message again and marks it missing in between', async (t) => {
  const { run, disk, map, reads } = fixture(t, [['notice.msg', 'Hint: before']]);
  const records = [];
  await run(3, () => {
    records.push(map().darkweb.files['notice.msg']);
    if (records.length === 1) disk.delete('notice.msg');
    if (records.length === 2) disk.set('notice.msg', 'Hint: after');
  });
  assert.deepEqual(records[1], { ...records[0], missing: true });
  assert.equal(records[2].missing, undefined);
  assert.deepEqual(records[2].findings, [{ passwordHint: 'after' }]);
  assert.equal(reads.filter((file) => file === 'notice.msg').length, 2);
});

test('retries failed reads and saves without log spam or discarding successful reads', async (t) => {
  const { run, ns, disk, reads, logs, map } = fixture(t, [
    ['good.txt', 'Model: Alpha'],
    ['retry.txt', new Error('unavailable')],
  ]);
  const write = ns.write;
  ns.write = () => {
    throw new Error('unavailable');
  };
  await run(3, () => {
    if (ns.exec.mock.callCount() === 2) {
      disk.set('retry.txt', 'Model: Beta');
      ns.write = write;
    }
  });
  assert.equal(ns.exec.mock.callCount(), 3);
  assert.equal(reads.filter((file) => file === 'good.txt').length, 1);
  assert.equal(logs.filter((line) => line.includes('WARN')).length, 2);
  assert.deepEqual(map().darkweb.files['good.txt'].findings, [{ modelId: 'Alpha' }]);
  assert.deepEqual(map().darkweb.files['retry.txt'].findings, [{ modelId: 'Beta' }]);
});
