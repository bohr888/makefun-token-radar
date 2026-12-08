// Token-launch radar model: everything below is derived from the sealed snapshot at
// run time. No list of names is hardcoded, no value is looked up anywhere else.
//
// The value idea: a token that does not exist yet is worth what the market already
// pays for tokens of protocols like it. For every protocol whose token trades, the
// snapshot carries both its TVL and its token's market cap, so the market's own
// price per dollar of TVL is right there in the file: the median market-cap/TVL
// ratio, per category, shrunk toward the overall median so a category with one or
// two launched tokens cannot set the price alone. A protocol's implied value is its
// TVL times its category's benchmark, then adjusted for two things the snapshot
// also carries: its TVL's seven-day change (winsorised, so one wild week cannot
// dominate) and how long it has run with no token (a log-scaled tenure premium,
// capped, because a longer track record without a token is more proven product
// waiting to be priced, not a fresher one).
//
// The board ranks only genuine launch candidates: protocols that record no token
// and are not a wrapped, staked or bridged product, a version marker or an
// exchange's own product — the house watchlist's rule, without its $50M floor.
// Protocols whose token already trades are set aside in the radar data so the
// dashboard can show them beside the board, with their real market caps, instead
// of mixing them into the ranking.

export interface Protocol {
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

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
}

export interface RadarRow extends BoardRow {
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  benchmark: number;
  growth_mult: number;
  age_mult: number;
  watchlist: boolean;
}

export interface LaunchedRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  mcap_usd: number;
  ratio: number;
}

export interface Radar {
  rows: RadarRow[];
  launched: LaunchedRow[];
  meta: {
    as_of: string;
    floor_usd: number;
    protocols: number;
    watchlist: number;
    board_rows: number;
    overall_benchmark: number;
    method: string;
  };
}

/** Parse and lightly validate the sealed snapshot. */
export function parseSnapshot(text: string): Snapshot {
  const data = JSON.parse(text) as Snapshot;
  if (typeof data !== 'object' || data === null) throw new Error('snapshot: not an object');
  if (!Array.isArray(data.protocols) || !Array.isArray(data.watchlist)) {
    throw new Error('snapshot: protocols and watchlist must be arrays');
  }
  const slugs = new Set<string>();
  for (const p of data.protocols) {
    if (typeof p.slug !== 'string' || slugs.has(p.slug)) throw new Error(`snapshot: bad or duplicate slug ${String(p.slug)}`);
    slugs.add(p.slug);
    if (typeof p.tvl_usd !== 'number' || p.tvl_usd < 0) throw new Error(`snapshot: ${p.slug} has no TVL`);
  }
  return data;
}

// ---------------------------------------------------------------- eligibility

const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);
const EXCHANGE_NAMES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const VERSION_MARKER = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** True when the protocol records no token at all. */
export function hasNoToken(p: Protocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

/**
 * True when the protocol is a genuine launch candidate: it records no token and
 * is not a wrapped, staked or bridged product, a version marker or an exchange's
 * own product. This is the house watchlist's rule, without its TVL floor.
 */
export function isCandidate(p: Protocol): boolean {
  if (!hasNoToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSION_MARKER.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_NAMES.some((e) => p.name.startsWith(e))) return false;
  return true;
}

// ---------------------------------------------------------------- the benchmark

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export interface Benchmarks {
  overall: number;
  byCategory: Map<string, number>;
}

/**
 * The market's price per dollar of TVL, from the snapshot itself: the median
 * market-cap/TVL ratio of the protocols whose token trades, overall and per
 * category. A category's figure is shrunk toward the overall median with a
 * prior weight of 8 launched protocols, and clamped to [0.02, 2], so a category
 * with a single launched token cannot set an absurd price.
 */
export function computeBenchmarks(snapshot: Snapshot): Benchmarks {
  const launched = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0,
  );
  const overall = median(launched.map((p) => p.mcap_usd! / p.tvl_usd));
  const byCategory = new Map<string, number>();
  const cats = new Map<string, number[]>();
  for (const p of launched) {
    const key = p.category ?? 'uncategorised';
    const list = cats.get(key) ?? [];
    list.push(p.mcap_usd! / p.tvl_usd);
    cats.set(key, list);
  }
  for (const [key, ratios] of cats) {
    const shrunk = (ratios.length * median(ratios) + 8 * overall) / (ratios.length + 8);
    byCategory.set(key, Math.min(2, Math.max(0.02, shrunk)));
  }
  return { overall, byCategory };
}

function benchmarkFor(p: Protocol, b: Benchmarks): number {
  if (p.category === null) return b.overall;
  return b.byCategory.get(p.category) ?? b.overall;
}

// ---------------------------------------------------------------- the value model

/** Days between the snapshot's date and a protocol's listing date. */
function ageDays(listedAt: string | null, asOf: string): number | null {
  if (listedAt === null) return null;
  const start = Date.parse(`${listedAt}T00:00:00Z`);
  const end = Date.parse(`${asOf}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return Math.floor((end - start) / 86_400_000);
}

/**
 * The implied value of a protocol's token if one existed: TVL times its
 * category's benchmark, times a growth factor from its seven-day TVL change
 * (winsorised to [-50%, +200%], weighted 0.4, so one wild week cannot dominate),
 * times a tenure factor from how long it has run with no token (12% per
 * log-year, capped at +25%). Every input comes from the snapshot.
 */
export function impliedValue(p: Protocol, b: Benchmarks, asOf: string): {
  value: number;
  benchmark: number;
  growthMult: number;
  ageMult: number;
  ageDays: number | null;
} {
  const benchmark = benchmarkFor(p, b);
  const growth = p.change_7d === null ? 0 : Math.min(200, Math.max(-50, p.change_7d));
  const growthMult = 1 + 0.4 * (growth / 100);
  const age = ageDays(p.listed_at, asOf);
  const ageMult = age === null ? 1 : Math.min(1.25, 1 + 0.12 * Math.log1p(age / 365));
  const value = Math.max(1, Math.round(p.tvl_usd * benchmark * growthMult * ageMult));
  return { value, benchmark, growthMult, ageMult, ageDays: age };
}

// ---------------------------------------------------------------- farm plans

/** Rough gas cost of one transaction on a chain, as the plan quotes it. */
function gasFor(chain: string): string {
  switch (chain) {
    case 'Ethereum':
      return '$3–15';
    case 'Solana':
      return 'under $0.05';
    case 'Base':
    case 'Arbitrum':
    case 'Optimism':
    case 'Polygon':
    case 'Avalanche':
    case 'BNB Chain':
      return 'under $1';
    default:
      return '$1–5';
  }
}

/** A deposit size that fits the protocol's scale, as the plan quotes it. */
function depositFor(tvlUsd: number): string {
  if (tvlUsd >= 500_000_000) return '$1,000–5,000';
  if (tvlUsd >= 50_000_000) return '$250–2,000';
  return '$100–500';
}

/** The two core actions of a farm plan, by what the protocol does. */
function coreActions(category: string | null, deposit: string, gas: string): [string, string] {
  switch (category) {
    case 'Dexs':
      return [
        `Swap ${deposit} of USDC for another asset in the protocol's main pool, then swap half back a week later so the pool sees two-way flow; each swap costs roughly ${gas} and takes a few minutes to settle.`,
        `Add ${deposit} to the protocol's largest liquidity pool as a two-sided position and leave it for at least 4 weeks; expect roughly ${gas} to enter and the same again to exit.`,
      ];
    case 'Lending':
      return [
        `Supply ${deposit} of USDC or ETH as collateral in the protocol's main lending market; the deposit costs roughly ${gas} and starts earning the listed supply rate at once.`,
        `Borrow a small amount — about 20–30% of what you supplied — against the collateral and repay it within a week, so the protocol records both sides of a loan; borrowing costs roughly ${gas} plus the listed borrow rate for the days it stays open.`,
      ];
    case 'Yield':
    case 'Yield Aggregator':
      return [
        `Deposit ${deposit} into the protocol's flagship yield vault and leave it compounding for at least 8 weeks; the deposit costs roughly ${gas} and the vault's fee comes out of the yield, not your principal.`,
        `Harvest or compound the vault rewards once a week, about 10 minutes of clicking and roughly ${gas} each time, so the position shows repeated activity rather than one deposit.`,
      ];
    case 'RWA':
      return [
        `Mint or buy ${deposit} of the protocol's tokenised real-world asset and hold it in your wallet for at least 4 weeks; minting costs roughly ${gas} plus any mint fee the protocol lists.`,
        `Redeem a small slice — about 10% of the position — after two weeks and re-mint it, so the protocol records a full in-and-out cycle; the round trip costs roughly ${gas} each way.`,
      ];
    case 'Risk Curators':
      return [
        `Deposit ${deposit} into the curator's largest vault and take the allocation the curator recommends; the deposit costs roughly ${gas} and the curator's fee is taken from yield.`,
        `Rebalance once a month: move about a quarter of the position to a second vault the same curator runs, about 15 minutes and roughly ${gas}; a second vault shows you use the curator, not just one vault.`,
      ];
    case 'Basis Trading':
      return [
        `Deposit ${deposit} into the protocol's basis vault, which earns the funding-rate spread; the deposit costs roughly ${gas} and the position starts accruing at the next funding interval.`,
        `Leave the position untouched for at least 6 weeks — basis strategies pay for patience — then withdraw a quarter to realise some profit; the withdrawal costs roughly ${gas}.`,
      ];
    case 'Derivatives':
      return [
        `Open a small perpetual position of about ${deposit} notional with 2x leverage or less on the protocol's main market; opening costs roughly ${gas} plus the funding rate for the hours it stays open.`,
        `Close the position after 3–7 days and open a second one in the opposite direction with half the size, so the protocol records sustained trading rather than a single trade; each round trip costs roughly ${gas}.`,
      ];
    case 'CDP':
    case 'CDP Manager':
      return [
        `Lock ${deposit} of ETH or another accepted collateral and mint the protocol's stablecoin against it at no more than 40% of the collateral's value; minting costs roughly ${gas}.`,
        `Repay half the minted stablecoin after two weeks and mint it again, keeping the collateral ratio above the protocol's liquidation line the whole time; each adjustment costs roughly ${gas}.`,
      ];
    case 'Launchpad':
      return [
        `Stake or lock ${deposit} in the protocol's launchpad to qualify for allocations, and join the next sale the pad lists; staking costs roughly ${gas} and the lock runs until the sale ends.`,
        `Claim any allocation you receive and hold it for at least 2 weeks before selling, so the pad records a completed participation; claiming costs roughly ${gas}.`,
      ];
    case 'Prediction Market':
      return [
        `Buy ${deposit} of YES or NO shares in the protocol's most liquid market, choosing the side you genuinely believe; the trade costs roughly ${gas} plus the market's spread.`,
        `Trade the same market again a week later with half the size, adjusting your position as the odds move; each trade costs roughly ${gas}.`,
      ];
    case 'Chain':
      return [
        `Bridge ${deposit} to the chain through its official bridge and hold it there for at least 2 weeks; bridging costs roughly $5–20 and takes 10–30 minutes to finalise.`,
        `Use the chain's flagship apps — swap once on its main DEX and supply once to its main lending market — so the chain records activity beyond a single bridge; each action costs roughly ${gas}.`,
      ];
    case 'Payments':
      return [
        `Load ${deposit} onto the protocol's card or payment account and spend a small amount — $20–50 — on an everyday purchase; loading costs roughly ${gas} and the spend settles like a normal card payment.`,
        `Top up again the following month and spend a second small amount, so the account shows repeat use across two statement cycles.`,
      ];
    case 'Insurance':
      return [
        `Buy cover for ${deposit} of assets on the protocol for a 30-day term; the premium is listed on the cover page and the purchase costs roughly ${gas}.`,
        `Let the first cover run its full term, then renew it for a second 30-day term; renewal costs roughly ${gas} and shows the protocol you stay covered.`,
      ];
    case 'Farm':
      return [
        `Stake ${deposit} of LP tokens in the protocol's farm to earn its rewards; staking costs roughly ${gas} and rewards start accruing at the next block.`,
        `Claim the farm rewards once a week and restake half of them, about 10 minutes and roughly ${gas} each time.`,
      ];
    case 'Options':
      return [
        `Buy a ${deposit} call or put on the protocol's most liquid market with at least 2 weeks to expiry; the purchase costs roughly ${gas} plus the option premium.`,
        `Let the first option expire or close it a few days before expiry, then open a second smaller one; each trade costs roughly ${gas}.`,
      ];
    default:
      return [
        `Use the protocol's main feature with ${deposit} — deposit, swap or stake through its front page — and leave the position open for at least 4 weeks; the first action costs roughly ${gas}.`,
        `Return once a week and repeat the main action with a smaller amount, about $50–100, so the protocol records repeated use over at least 8 weeks; each repeat costs roughly ${gas}.`,
      ];
  }
}

/** Six concrete farm steps for a protocol: setup, bridge, two core actions, cadence, tracking. */
export function farmSteps(p: Protocol): string[] {
  const chain = p.chains[0] ?? 'its main chain';
  const gas = gasFor(chain);
  const deposit = depositFor(p.tvl_usd);
  const [actionA, actionB] = coreActions(p.category, deposit, gas);
  return [
    `Open a fresh wallet for this protocol on ${chain} and fund it with ${deposit} plus about $30 for gas; keep this wallet separate from your main holdings so any future airdrop check sees clean, single-purpose activity. Setting up takes about 15 minutes.`,
    `Move ${deposit} to ${chain} through the protocol's official bridge or a bridge it links to; the transfer costs roughly ${gas === '$3–15' ? '$5–20' : gas} and takes 10–30 minutes. Confirm the funds arrive before you touch the protocol.`,
    actionA,
    actionB,
    `Repeat the two core actions above once a week for at least 8–12 weeks; a week's activity takes about 30 minutes and roughly ${gas} in gas, and a longer history beats one big deposit when a protocol looks back at its users.`,
    `Save every transaction hash, wallet address and screenshot in one folder, and watch ${p.name}'s announcements for a token or points program; if a token launches, claim promptly — unclaimed allocations usually expire within 30–90 days.`,
  ];
}

// ---------------------------------------------------------------- the board

/** Build the ranked board and the radar data the dashboard reads. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: Radar } {
  const benchmarks = computeBenchmarks(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  const scored = snapshot.protocols
    .filter(isCandidate)
    .map((p) => {
      const v = impliedValue(p, benchmarks, snapshot.as_of);
      return { p, ...v };
    })
    .sort((a, b) => (b.value - a.value) || (a.p.slug < b.p.slug ? -1 : 1));
  // Implied values must not rise as rank ascends: nudge a tie one dollar below the row above.
  for (let i = 1; i < scored.length; i++) {
    if (scored[i]!.value >= scored[i - 1]!.value) scored[i]!.value = scored[i - 1]!.value - 1;
  }
  const rows: RadarRow[] = scored.map((s, i) => ({
    slug: s.p.slug,
    name: s.p.name,
    rank: i + 1,
    implied_value_usd: s.value,
    farm_steps: farmSteps(s.p),
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    listed_at: s.p.listed_at,
    age_days: s.ageDays,
    benchmark: Math.round(s.benchmark * 1000) / 1000,
    growth_mult: Math.round(s.growthMult * 1000) / 1000,
    age_mult: Math.round(s.ageMult * 1000) / 1000,
    watchlist: watchlist.has(s.p.slug),
  }));
  const board: BoardRow[] = rows.map((r) => ({
    slug: r.slug,
    name: r.name,
    rank: r.rank,
    implied_value_usd: r.implied_value_usd,
    farm_steps: r.farm_steps,
  }));
  const launched: LaunchedRow[] = snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .sort((a, b) => b.tvl_usd - a.tvl_usd)
    .slice(0, 24)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd!,
      ratio: Math.round((p.mcap_usd! / p.tvl_usd) * 1000) / 1000,
    }));
  const radar: Radar = {
    rows,
    launched,
    meta: {
      as_of: snapshot.as_of,
      floor_usd: snapshot.floor_usd,
      protocols: snapshot.protocols.length,
      watchlist: snapshot.watchlist.length,
      board_rows: rows.length,
      overall_benchmark: Math.round(benchmarks.overall * 1000) / 1000,
      method:
        'Implied value = TVL × the category median market-cap/TVL of launched protocols (shrunk toward the overall median, clamped 0.02–2) × a 7-day growth factor (winsorised −50%…+200%, weight 0.4) × a tenure factor (12% per log-year without a token, capped +25%). Board: protocols recording no token, excluding wrapped, staked, bridged, versioned and exchange products — the watchlist rule without its floor.',
    },
  };
  return { board, radar };
}

/** The gate's shape, checked before anything is written: null when the board is valid. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board has ${board.length} rows, needs 100–4000`;
  const seen = new Set<string>();
  let prev = Number.POSITIVE_INFINITY;
  for (let i = 0; i < board.length; i++) {
    const row = board[i]!;
    if (!Number.isInteger(row.rank) || row.rank !== i + 1) return `row ${i} has rank ${row.rank}, expected ${i + 1}`;
    if (seen.has(row.slug)) return `slug ${row.slug} appears twice`;
    seen.add(row.slug);
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd <= 0) {
      return `row ${row.slug} has a bad implied value`;
    }
    if (row.implied_value_usd > prev) return `implied value rises at rank ${row.rank}`;
    prev = row.implied_value_usd;
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) {
      return `row ${row.slug} has ${row.farm_steps.length} farm steps, needs 3–12`;
    }
    for (const step of row.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) return `row ${row.slug} has a farm step of ${len} characters, needs 20–600`;
    }
  }
  for (const slug of snapshot.watchlist) {
    if (!seen.has(slug)) return `watchlist slug ${slug} is missing from the board`;
  }
  return null;
}

/** The dashboard's data file: the same board, plus the launched comparison set and the method. */
export function dataScript(radar: Radar): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}
