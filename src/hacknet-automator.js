const PAYBACK_SECONDS = 2 * 60 * 60;
const UPGRADE_CASH_FRACTION = 0.001;
const INITIAL_INVESTMENT = 1_000_000;
const EXTRA_INVESTMENT_FRACTION = 0.01;
const MAX_INVESTMENT_FRACTION = 0.1;
const ROUND_CASH_FRACTION = 0.1;

/**
 * @param {number} cash
 * @param {{hacknet: number, hacknet_expenses: number}} sources
 */
function investmentBudget(cash, sources) {
  const invested = Math.abs(sources.hacknet_expenses) - sources.hacknet;
  // Buying an upgrade reduces cash and raises invested equally, keeping this base stable.
  const cashBeforeHacknet = Math.max(0, cash + invested);
  const limit = Math.min(
    cashBeforeHacknet * MAX_INVESTMENT_FRACTION,
    INITIAL_INVESTMENT + cashBeforeHacknet * EXTRA_INVESTMENT_FRACTION,
  );
  return Math.max(0, Math.min(limit - invested, cash * ROUND_CASH_FRACTION));
}

/**
 * Use measured cash production so player and BitNode multipliers are already included.
 * @param {import('@ns').NodeStats} stats
 */
function estimateGains({ production, level, ram, cores }) {
  // A RAM upgrade doubles memory. The extra GB each multiply production by 1.035.
  const ramFactor = 1.035 ** ram;
  const coreFactor = (cores + 5) / 6;
  return {
    level: production / level,
    ram: production * (ramFactor - 1),
    core: production / (cores + 5),
    node: production / (level * 1.035 ** (ram - 1) * coreFactor),
  };
}

/**
 * @param {NS} ns
 * @param {number} cash
 * @param {number} budget
 */
function getBestHacknetUpgrade(ns, cash, budget) {
  const numNodes = ns.hacknet.numNodes();
  const newNode = {
    cost: ns.hacknet.getPurchaseNodeCost(),
    gain: 0,
    buy: () => ns.hacknet.purchaseNode() !== -1,
  };
  if (numNodes === 0) return newNode.cost > 0 && newNode.cost <= budget ? newNode : null;

  const options = [];
  for (let i = 0; i < numNodes; i++) {
    const stats = ns.hacknet.getNodeStats(i);
    // Hacknet Servers report hashes per second. This policy values cash only.
    if (stats.hashCapacity !== undefined) return null;
    const gains = estimateGains(stats);
    if (i === 0) newNode.gain = gains.node;
    options.push(
      { cost: ns.hacknet.getLevelUpgradeCost(i, 1), gain: gains.level, buy: () => ns.hacknet.upgradeLevel(i, 1) },
      { cost: ns.hacknet.getRamUpgradeCost(i, 1), gain: gains.ram, buy: () => ns.hacknet.upgradeRam(i, 1) },
      { cost: ns.hacknet.getCoreUpgradeCost(i, 1), gain: gains.core, buy: () => ns.hacknet.upgradeCore(i, 1) },
    );
  }
  options.push(newNode);

  let best = null;
  for (const option of options) {
    const { cost, gain } = option;
    if (!(cost > 0 && cost <= budget && gain > 0 && Number.isFinite(gain))) continue;
    if (cost > gain * PAYBACK_SECONDS + cash * UPGRADE_CASH_FRACTION) continue;
    if (!best || gain / cost > best.gain / best.cost) best = option;
  }
  return best;
}

/**
 * Run hacknet-automator.js to buy a starter, then invest in cash-producing nodes
 * within the installation budget. Cheap upgrades can take longer to pay back.
 * @param {NS} ns
 */
export async function main(ns) {
  while (true) {
    let cash = ns.getServerMoneyAvailable('home');
    const starter = ns.hacknet.numNodes() === 0;
    let budget = starter ? cash : investmentBudget(cash, ns.getMoneySources().sinceInstall);

    while (budget > 0) {
      const upgrade = getBestHacknetUpgrade(ns, cash, budget);
      if (!upgrade) break;
      if (!upgrade.buy()) {
        ns.print(`ERROR Hacknet purchase failed. Budget $${budget.toFixed(2)}, cost $${upgrade.cost.toFixed(2)}.`);
        break;
      }
      if (starter) break;
      cash -= upgrade.cost;
      budget -= upgrade.cost;
    }
    await ns.sleep(1000);
  }
}
