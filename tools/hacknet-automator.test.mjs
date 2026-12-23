import assert from 'node:assert/strict';
import test from 'node:test';
import { main } from '../src/hacknet-automator.js';

function fixture({
  nodes = 1,
  cash = 10_000,
  earned = 0,
  spent = 100,
  costs = { level: 25 },
  stats = {},
  stock = 1,
} = {}) {
  const ledger = { hacknet: earned, hacknet_expenses: -spent };
  const purchases = [];
  const stop = new Error('end of round');
  function priceOf(kind) {
    return purchases.length < stock ? (costs[kind] ?? Infinity) : Infinity;
  }
  function buy(kind) {
    const price = priceOf(kind);
    assert.ok(price > 0 && price <= cash);
    cash -= price;
    ledger.hacknet_expenses -= price;
    purchases.push(kind);
    return kind === 'node' ? nodes++ : true;
  }
  const ns = {
    getServerMoneyAvailable(host) {
      assert.equal(host, 'home');
      return cash;
    },
    getMoneySources: () => ({
      sinceInstall: { ...ledger, hacking: 1e9 },
      sinceStart: { hacknet: 1e9, hacknet_expenses: 0 },
    }),
    hacknet: {
      numNodes: () => nodes,
      getNodeStats: () => ({ level: 1, ram: 1, cores: 1, production: 1, totalProduction: 1e9, ...stats }),
      getPurchaseNodeCost: () => priceOf('node'),
      getLevelUpgradeCost: () => priceOf('level'),
      getRamUpgradeCost: () => priceOf('ram'),
      getCoreUpgradeCost: () => priceOf('core'),
      purchaseNode: () => buy('node'),
      upgradeLevel: () => buy('level'),
      upgradeRam: () => buy('ram'),
      upgradeCore: () => buy('core'),
    },
    print() {},
  };
  async function run(rounds = 1, afterRound = () => {}) {
    let round = 0;
    ns.sleep = async (ms) => {
      assert.ok(ms > 0);
      afterRound(++round);
      if (round === rounds) throw stop;
    };
    await assert.rejects(main(ns), stop);
  }
  function earn(amount) {
    cash += amount;
    ledger.hacknet += amount;
  }
  return { ns, ledger, purchases, run, earn };
}

test('skips a slow $100k upgrade at $10M and buys it at $100M', async () => {
  for (const cash of [10_000_000, 100_000_000]) {
    const { purchases, run } = fixture({ cash, costs: { level: 100_000 }, stats: { level: 100, production: 100 } });
    await run();
    assert.deepEqual(purchases, cash === 100_000_000 ? ['level'] : []);
  }
});

test('accepts the exact $92.8M threshold and rechecks cash before buying again', async () => {
  const { purchases, run } = fixture({ cash: 92_800_000, costs: { level: 100_000 }, stock: 2 });
  await run();
  assert.deepEqual(purchases, ['level']);
});

test('ignores a better return that exceeds the payback limit and ranks the remaining options', async () => {
  // The level exceeds its $8,200 limit. A core earns more per dollar than RAM.
  const { purchases, run } = fixture({ cash: 1_000_000, costs: { level: 8_201, core: 2_000, ram: 600 } });
  await run();
  assert.deepEqual(purchases, ['core']);
});

// At $1M, the cash allowance adds $1,000 to two hours of each gain, rounded down to whole dollars.
for (const [kind, limit] of [
  ['ram', 6_128],
  ['core', 7_000],
  ['node', 4_478],
]) {
  test(`${kind} uses the marginal production of an upgraded cash node`, async () => {
    const stats = { production: 10, level: 10, ram: 2, cores: 7 };
    for (const cost of [limit, limit + 1]) {
      const { purchases, run } = fixture({ cash: 1_000_000, stats, costs: { [kind]: cost } });
      await run();
      assert.deepEqual(purchases, cost === limit ? [kind] : []);
    }
  });
}

test('counts the starter against the 10% investment limit while it earns cash', async () => {
  const { purchases, run, earn } = fixture({
    nodes: 0,
    spent: 0,
    cash: 500,
    costs: { node: 100, level: 25 },
    stock: 3,
  });
  await run(3, (round) => {
    assert.deepEqual(purchases, round === 3 ? ['node', 'level'] : ['node']);
    if (round === 1) earn(74);
    if (round === 2) earn(1);
  });
});

test('only the starter can use the entire cash balance', async () => {
  const { purchases, run } = fixture({ nodes: 0, spent: 0, cash: 100, costs: { node: 100 } });
  await run(2);
  assert.deepEqual(purchases, ['node']);
});

test('waits when the first node costs more than available cash', async () => {
  const { purchases, run } = fixture({ nodes: 0, spent: 0, cash: 99, costs: { node: 100 } });
  await run();
  assert.deepEqual(purchases, []);
});

test('a $100M windfall allows $2M of net investment across rounds and restarts', async () => {
  const { purchases, ledger, run } = fixture({
    cash: 100_000_000,
    spent: 0,
    costs: { level: 1_000_000 },
    stats: { production: 200 },
    stock: 4,
  });
  await run(3);
  await run();
  assert.deepEqual(purchases, ['level', 'level']);
  assert.equal(ledger.hacknet_expenses, -2_000_000);
});

test('manual expenses count until the install totals reset', async () => {
  const { ledger, purchases, run } = fixture({ cash: 900, spent: 100 });
  await run();
  assert.deepEqual(purchases, []);
  ledger.hacknet_expenses = 0;
  await run();
  assert.deepEqual(purchases, ['level']);
});

test('unspent earnings can be reinvested in addition to the 10% investment limit', async () => {
  const { purchases, run } = fixture({ cash: 1_050, earned: 150, spent: 100, costs: { level: 75 }, stock: 3 });
  await run(3);
  assert.deepEqual(purchases, ['level', 'level']);
});

test('the existing 10% cash limit still caps a profitable round', async () => {
  const { purchases, run } = fixture({ cash: 500, earned: 1e6, stock: 3 });
  await run();
  assert.equal(purchases.length, 2);
});

test('invalid prices cannot trigger a purchase', async () => {
  const { purchases, run } = fixture({ costs: { level: NaN, core: -5, ram: 0 } });
  await run();
  assert.deepEqual(purchases, []);
});

test('a cheap upgrade still needs positive production', async () => {
  const { purchases, run } = fixture({ costs: { level: 1 }, stats: { production: 0 } });
  await run();
  assert.deepEqual(purchases, []);
});

test('hash production does not qualify as cash income', async () => {
  const { purchases, run } = fixture({
    stats: { hashCapacity: 32, production: 1_000 },
    costs: { node: 50, level: 25 },
  });
  await run();
  assert.deepEqual(purchases, []);
});

test('a failed purchase yields before retrying and spends nothing', async () => {
  const { ns, ledger, run } = fixture({ earned: 125 });
  let attempts = 0;
  ns.hacknet.upgradeLevel = () => {
    assert.equal(++attempts, 1);
    return false;
  };
  await run();
  assert.equal(attempts, 1);
  assert.equal(ledger.hacknet_expenses, -100);
});
