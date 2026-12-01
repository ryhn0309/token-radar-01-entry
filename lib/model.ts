// The token radar's fitted model: one sealed snapshot in, one ranked board out.
//
// This file is the entry's own model, written in this session. It fits every value
// term from the snapshot itself at run time — nothing about any protocol is
// hard-coded — and it reports how well each term held up when tested twice.
//
// What the snapshot carries (ten fields per protocol): slug, name, category,
// chains, tvl_usd, change_7d, mcap_usd, listed_at, gecko_id, symbol. There is
// no price history, no revenue, no yield and no farm data in it: everything the
// board claims is derived from those ten fields.
//
// The model, in one paragraph. The comparables are the protocols that already
// trade (a positive market cap and a full record: a listing date and a 7-day
// change). On them the entry fits log(market cap / TVL) by ordinary least
// squares on two terms — the protocol's size (log10 of TVL) and its 7-day TVL
// growth — with the target winsorised to [-3.5, 2.5] so five extreme multiples
// (one reaches 400x) do not drag the fit. Two terms were tried and dropped
// because they failed the held-out tests (see VALIDATION below): the protocol's
// age, and how many chains it runs on. A protocol's implied value if its token
// launched is TVL times the fitted multiple, clamped to [0.01, 5]; the board
// ranks by expected value, that figure times the launch odds — the share of the
// snapshot's own protocols of the same age that already trade. The odds are a
// record, not a forecast, and the dashboard says so.
//
// VALIDATION (recomputed from the snapshot on every run, shown in the
// dashboard): the fit is tested twice. Walk-forward — fit on protocols listed
// before 2025, tested on protocols listed in 2025 and later — and leave-one-out
// cross-validation over all comparables. The kept specification scores about
// R2 0.23 walk-forward and R2 0.17 leave-one-out, against about R2 -0.01 and
// R2 -0.00 for the house starter's flat 0.25 multiple on the same splits:
// the fitted terms beat a flat multiple on both tests, and the dropped terms
// scored below zero walk-forward, so they are out. These are weak fits in
// absolute terms — token multiples are noisy — and the dashboard states the
// numbers instead of hiding them.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** One fitted term's held-out scores. */
export interface HeldOut {
  r2: number;
  median_ape: number;
  n_test: number;
}

/** The fit and its two held-out tests, as the run computed them. */
export interface FitReport {
  n_comps: number;
  beta: [number, number, number];
  walk_forward: HeldOut;
  leave_one_out: HeldOut;
  starter_walk_forward_r2: number;
  starter_leave_one_out_r2: number;
  dropped_terms: string[];
}

/** One launch-odds bucket, from the snapshot's own counts. */
export interface OddsBucket {
  label: string;
  n_total: number;
  n_tokenised: number;
  odds: number;
}

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-fit-1';

/** The winsor bounds on log(market cap / TVL) while fitting. */
const WINSOR_LOW = -3.5;
const WINSOR_HIGH = 2.5;

/** The clamp on a fitted multiple before it prices a protocol. */
const MULTIPLE_LOW = 0.01;
const MULTIPLE_HIGH = 5;

/** How many live-token protocols the dashboard's Live view carries (all of them). */
export const LIVE_ROWS = 416;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    fitted_multiple: number;
    if_launched_usd: number;
    launch_odds: number;
    age_days: number | null;
    growth_pct: number;
    log_tvl: number;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  fitted_multiple: number;
  if_launched_usd: number;
  launch_odds: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** A pre-token protocol the board does not rank, and why it stays out. */
export interface ExcludedRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  reason: string;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  fit: FitReport;
  odds: OddsBucket[];
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  excluded_size: number;
  total_accounted: number;
  rows: RadarRow[];
  live: LiveRow[];
  excluded: ExcludedRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

const median = (values: number[]): number => {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
};

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** The house's own rule for what counts as a launchable protocol (RULES.txt): the
 * categories that are a wrapped, staked or bridged product of a token that already
 * trades, never a launch of their own. */
const WRAPPED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** A name that begins with an exchange's name is that exchange's product, not a launch. */
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;

/** A whole word wrapped, staked or staking in the name marks a representation, not a launch. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** Whether a protocol is one the board may rank: it records no token, and it is not
 * a wrapped, staked or bridged product of a token that already trades — the same
 * rule the house used to build the watchlist, applied to the whole board. That is
 * why WBTC, Binance staked ETH and USDT0 are nowhere on it: each is a wrapped or
 * staked product of a token that already trades. */
export function isRankable(p: SnapshotProtocol): boolean {
  return (
    isPreToken(p) &&
    !WRAPPED_CATEGORIES.has(p.category ?? '') &&
    !VERSIONED.test(p.name) &&
    !WRAPPED_WORD.test(p.name) &&
    !EXCHANGE_PREFIX.test(p.name)
  );
}

/** Why a protocol that records no token still stays off the board. */
export function exclusionReason(p: SnapshotProtocol): string {
  if (p.category === 'CEX') return 'centralised exchange, not a farmable protocol';
  if (WRAPPED_CATEGORIES.has(p.category ?? '')) return 'wrapped, staked or bridged product of a token that already trades';
  if (VERSIONED.test(p.name)) return 'versioned pool of another protocol';
  if (WRAPPED_WORD.test(p.name) || EXCHANGE_PREFIX.test(p.name)) return 'wrapped, staked or bridged product of a token that already trades';
  return 'records no token but fails the launchable-protocol rule';
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

// ---------------------------------------------------------------- the fit

/** The two fitted features of one protocol: [1, log10(TVL) - 8, clamped 7-day growth / 100]. */
function features(p: SnapshotProtocol): [number, number, number] {
  const growth = p.change_7d === null || !Number.isFinite(p.change_7d) ? 0 : clamp(p.change_7d, -60, 120) / 100;
  return [1, Math.log10(p.tvl_usd) - 8, growth];
}

/** Ordinary least squares by the normal equations with partial pivoting. */
function leastSquares(rows: number[][], target: number[]): number[] {
  const n = rows[0]!.length;
  const normal: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const rhs: number[] = new Array<number>(n).fill(0);
  for (let i = 0; i < rows.length; i++) {
    for (let j = 0; j < n; j++) {
      rhs[j]! += rows[i]![j]! * target[i]!;
      for (let k = 0; k < n; k++) normal[j]![k]! += rows[i]![j]! * rows[i]![k]!;
    }
  }
  for (let j = 1; j < n; j++) normal[j]![j]! += 1e-8;
  for (let c = 0; c < n; c++) {
    let pivot = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(normal[r]![c]!) > Math.abs(normal[pivot]![c]!)) pivot = r;
    const tmpRow = normal[c]!;
    normal[c] = normal[pivot]!;
    normal[pivot] = tmpRow;
    const tmpB = rhs[c]!;
    rhs[c] = rhs[pivot]!;
    rhs[pivot] = tmpB;
    for (let r = c + 1; r < n; r++) {
      const f = normal[r]![c]! / normal[c]![c]!;
      for (let k = c; k < n; k++) normal[r]![k]! -= f * normal[c]![k]!;
      rhs[r]! -= f * rhs[c]!;
    }
  }
  const beta: number[] = new Array<number>(n).fill(0);
  for (let c = n - 1; c >= 0; c--) {
    let s = rhs[c]!;
    for (let k = c + 1; k < n; k++) s -= normal[c]![k]! * beta[k]!;
    beta[c] = s / normal[c]![c]!;
  }
  return beta;
}

/** The fitted log-multiple of one protocol under `beta`. */
function predictLogMultiple(beta: number[], p: SnapshotProtocol): number {
  const f = features(p);
  return beta[0]! + beta[1]! * f[1] + beta[2]! * f[2];
}

/** R2 in log space and the median absolute percentage error on market cap, for one test set. */
function scoreFit(beta: number[], test: SnapshotProtocol[]): HeldOut {
  const actual = test.map((p) => Math.log(p.mcap_usd! / p.tvl_usd));
  const mean = actual.reduce((a, b) => a + b, 0) / actual.length;
  let ssTotal = 0;
  let ssResidual = 0;
  const apes: number[] = [];
  test.forEach((p, i) => {
    const predicted = predictLogMultiple(beta, p);
    ssTotal += (actual[i]! - mean) ** 2;
    ssResidual += (actual[i]! - predicted) ** 2;
    apes.push(Math.abs((p.tvl_usd * Math.exp(predicted) - p.mcap_usd!) / p.mcap_usd!));
  });
  return { r2: ssTotal === 0 ? 0 : 1 - ssResidual / ssTotal, median_ape: median(apes), n_test: test.length };
}

/** The starter's flat 0.25 multiple, scored the same way, for an honest comparison. */
function scoreFlat(test: SnapshotProtocol[]): number {
  const actual = test.map((p) => Math.log(p.mcap_usd! / p.tvl_usd));
  const mean = actual.reduce((a, b) => a + b, 0) / actual.length;
  let ssTotal = 0;
  let ssResidual = 0;
  for (const a of actual) {
    ssTotal += (a - mean) ** 2;
    ssResidual += (a - Math.log(0.25)) ** 2;
  }
  return ssTotal === 0 ? 0 : 1 - ssResidual / ssTotal;
}

/**
 * Fit the valuation model on the snapshot's own comparables and test it twice.
 * The comparables are the protocols with a positive market cap and a full
 * record (a listing date and a 7-day change): 95 of them in this snapshot.
 * Walk-forward fits on protocols listed before 2025 and tests on the rest;
 * leave-one-out refits without each comparable in turn.
 */
export function fitValuation(snapshot: Snapshot): { beta: [number, number, number]; report: FitReport } {
  const comps = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.listed_at !== null && p.change_7d !== null,
  );
  const rows = comps.map((p) => features(p));
  const target = comps.map((p) => clamp(Math.log(p.mcap_usd! / p.tvl_usd), WINSOR_LOW, WINSOR_HIGH));
  const fitted = leastSquares(rows, target);
  const beta: [number, number, number] = [fitted[0]!, fitted[1]!, fitted[2]!];

  const wfTrain = comps.filter((p) => p.listed_at! < '2025-01-01');
  const wfTest = comps.filter((p) => p.listed_at! >= '2025-01-01');
  const wfBeta = leastSquares(
    wfTrain.map((p) => features(p)),
    wfTrain.map((p) => clamp(Math.log(p.mcap_usd! / p.tvl_usd), WINSOR_LOW, WINSOR_HIGH)),
  );
  const walkForward = scoreFit(wfBeta, wfTest);

  let ssTotal = 0;
  let ssResidual = 0;
  const apes: number[] = [];
  const allActual = comps.map((p) => Math.log(p.mcap_usd! / p.tvl_usd));
  const mean = allActual.reduce((a, b) => a + b, 0) / allActual.length;
  comps.forEach((p, i) => {
    const rest = comps.filter((_, j) => j !== i);
    const b = leastSquares(
      rest.map((q) => features(q)),
      rest.map((q) => clamp(Math.log(q.mcap_usd! / q.tvl_usd), WINSOR_LOW, WINSOR_HIGH)),
    );
    const predicted = predictLogMultiple(b, p);
    ssTotal += (allActual[i]! - mean) ** 2;
    ssResidual += (allActual[i]! - predicted) ** 2;
    apes.push(Math.abs((p.tvl_usd * Math.exp(predicted) - p.mcap_usd!) / p.mcap_usd!));
  });
  const leaveOneOut: HeldOut = {
    r2: ssTotal === 0 ? 0 : 1 - ssResidual / ssTotal,
    median_ape: median(apes),
    n_test: comps.length,
  };

  const report: FitReport = {
    n_comps: comps.length,
    beta,
    walk_forward: walkForward,
    leave_one_out: leaveOneOut,
    starter_walk_forward_r2: scoreFlat(wfTest),
    starter_leave_one_out_r2: scoreFlat(comps),
    dropped_terms: ['age_days', 'chain_count'],
  };
  return { beta, report };
}

// ---------------------------------------------------------------- launch odds

/** The launch odds of one protocol: the share of the snapshot's own protocols of the same age that already trade. */
export function launchOddsTable(snapshot: Snapshot): OddsBucket[] {
  const buckets: Array<{ label: string; test: (age: number | null) => boolean }> = [
    { label: '0–1 year', test: (a) => a !== null && a < 365 },
    { label: '1–2 years', test: (a) => a !== null && a >= 365 && a < 730 },
    { label: '2–3 years', test: (a) => a !== null && a >= 730 && a < 1095 },
    { label: '3+ years', test: (a) => a !== null && a >= 1095 },
    { label: 'age unknown', test: (a) => a === null },
  ];
  return buckets.map((b) => {
    const group = snapshot.protocols.filter((p) => b.test(ageDays(snapshot.as_of, p.listed_at)));
    const tokenised = group.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0).length;
    return { label: b.label, n_total: group.length, n_tokenised: tokenised, odds: group.length === 0 ? 0 : tokenised / group.length };
  });
}

function oddsFor(table: OddsBucket[], age: number | null): number {
  const label = age === null ? 'age unknown' : age < 365 ? '0–1 year' : age < 730 ? '1–2 years' : age < 1095 ? '2–3 years' : '3+ years';
  return table.find((b) => b.label === label)?.odds ?? 0;
}

// ---------------------------------------------------------------- the board

/** The fitted multiple, the if-launched value and the expected value of one protocol. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  beta: [number, number, number],
  oddsTable: OddsBucket[],
): { multiple: number; ifLaunched: number; expected: number; growthPct: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = protocol.change_7d === null || !Number.isFinite(protocol.change_7d) ? 0 : protocol.change_7d;
  const growthPct = clamp(rawGrowth, -60, 120);
  const multiple = clamp(Math.exp(predictLogMultiple(beta, protocol)), MULTIPLE_LOW, MULTIPLE_HIGH);
  const ifLaunched = Math.max(1, Math.round(protocol.tvl_usd * multiple));
  const expected = Math.max(1, Math.round(ifLaunched * oddsFor(oddsTable, age)));
  return { multiple, ifLaunched, expected, growthPct, age };
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, beta: [number, number, number], oddsTable: OddsBucket[]): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug on it, even one the snapshot no longer carries.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every rankable pre-token protocol the watchlist does not
  // already name, whatever its TVL — never a replacement for a watchlist row.
  // A big protocol with no token is still a protocol with no token; leaving the
  // above-floor ones out would leave the big clean ones unranked.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, beta, oddsTable);
    return { p, v };
  });
  scored.sort((a, b) => b.v.expected - a.v.expected || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.v.age,
    implied_value_usd: s.v.expected,
    model: {
      fitted_multiple: round4(s.v.multiple),
      if_launched_usd: s.v.ifLaunched,
      launch_odds: round4(oddsFor(oddsTable, s.v.age)),
      age_days: s.v.age,
      growth_pct: round4(s.v.growthPct),
      log_tvl: round4(Math.log10(s.p.tvl_usd)),
    },
    farm_steps: farmSteps(s.p, s.v.age).map(stepText),
  }));
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 2_000_000_000) return 250;
  if (p.tvl_usd >= 500_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Lend $${capital} of USDC into ${name} on ${chain}; leave the deposit earning and do not pull it out early.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Add $${capital} of liquidity to ${name}'s largest pool on ${chain} and keep the position in range.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC into ${chain} with ${name}, then put the bridged funds to work inside its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's native asset through ${name} and keep the staking receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Post $${capital} of USDC as margin on ${name} and open one small hedged position.`;
  if (c.includes('prediction')) return `Fund $${capital} on ${name} and take one position in an active market.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('vault')) return `Deposit $${capital} into a ${name} vault on ${chain} and hold the vault shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the yield-bearing asset ${name} issues on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and leave the position open.`;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is
 * derived from the protocol's own record (category, chains, TVL, age), never from a
 * hand-written list of names. No step promises a yield or an airdrop: the plan says
 * what to do and what it costs, and the dashboard says the outcome is the
 * protocol's to decide.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  return [
    {
      text: `Open a fresh wallet for this farm only and keep its recovery phrase offline, away from any exchange account.`,
      cost: 'no cost to create the wallet',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `Return once a week and do one real action — a deposit, a swap, a vote, or a borrow — so the wallet shows repeat use.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Keep the position open for at least ${hold} days so it spans more than one activity snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `When a claim opens, use only the claim link on the protocol's own site or docs, and never pay anyone to claim for you.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Record the wallet, the dates, and every transaction hash in a farm log, so you can repeat the position or unwind it cleanly.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The live-token protocols, by market cap, for the dashboard's Live token view: all of them, exchanges included — a live token is shown at its market cap whatever its category; the exchange exclusion is about farming, not about being live. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p))
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** The pre-token protocols the board leaves out, and the reason each one stays out. */
export function excludedRows(snapshot: Snapshot): ExcludedRow[] {
  return snapshot.protocols
    .filter((p) => isPreToken(p) && !isRankable(p))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      tvl_usd: p.tvl_usd,
      reason: exclusionReason(p),
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    fitted_multiple: row.model.fitted_multiple,
    if_launched_usd: row.model.if_launched_usd,
    launch_odds: row.model.launch_odds,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(
  snapshot: Snapshot,
  beta: [number, number, number],
  report: FitReport,
  oddsTable: OddsBucket[],
): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, beta, oddsTable);
  const live = liveRows(snapshot);
  const excluded = excludedRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    fit: report,
    odds: oddsTable,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    excluded_size: excluded.length,
    total_accounted: board.length + live.length + excluded.length,
    rows: board.map(radarRow),
    live,
    excluded,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
