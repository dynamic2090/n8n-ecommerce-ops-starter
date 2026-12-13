// ─────────────────────────────────────────────────────────────────────────────
//  STEP 2 — BUILD THE DAILY BRIEFING
//  Revenue, orders, AOV, refunds and units for one day, compared with the
//  average of the days before it, plus top products, channels and flags.
//
//  Columns are matched loosely (order_date / date / 주문일 …) and status words
//  are understood in English and Korean, because marketplace exports differ.
//  Output: one item with `text` (chat-ready) and the numbers as fields.
// ─────────────────────────────────────────────────────────────────────────────

const settings = $('Paste your order rows').first().json;

// ── helpers ──────────────────────────────────────────────────────────────────
const ALIASES = {
  date: ['orderdate', 'date', 'createdat', 'paidat', 'timestamp', 'datetime', '주문일', '주문일시'],
  amount: ['amount', 'total', 'totalamount', 'ordertotal', 'paid', 'price', '결제금액', '금액', '합계'],
  refund: ['refundamount', 'refund', 'refunded', '환불금액'],
  status: ['status', 'orderstatus', 'state', '주문상태', '상태'],
  product: ['product', 'productname', 'item', 'itemname', 'sku', '상품명', '상품'],
  quantity: ['quantity', 'qty', 'count', '수량'],
  channel: ['channel', 'source', 'marketplace', 'platform', '판매처', '채널'],
};

const clean = (value) => String(value === undefined || value === null ? '' : value).trim();
const norm = (value) => clean(value).toLowerCase().replace(/[^a-z0-9가-힣]/g, '');

function buildColumnMap(row) {
  const keys = Object.keys(row || {});
  const map = {};
  Object.keys(ALIASES).forEach((field) => {
    for (const alias of ALIASES[field]) {
      const hit = keys.find((key) => norm(key) === alias);
      if (hit !== undefined) { map[field] = hit; break; }
    }
  });
  return map;
}

function pick(row, map, field, fallback) {
  const key = map[field];
  if (key === undefined) return fallback;
  const value = row[key];
  return value === undefined || value === null || clean(value) === '' ? fallback : value;
}

function parseAmount(value) {
  if (value === undefined || value === null) return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  let text = clean(value);
  const negative = (text.startsWith('(') && text.endsWith(')')) || text.startsWith('-');
  text = text.replace(/[^0-9.,]/g, '');
  if (/,\d{1,2}$/.test(text) && text.indexOf('.') >= 0) {
    text = text.replace(/\./g, '').replace(',', '.');
  } else {
    text = text.replace(/,/g, '');
  }
  const number = parseFloat(text);
  if (!Number.isFinite(number)) return 0;
  return negative ? -number : number;
}

// day key YYYY-MM-DD, read without a timezone so a row never drifts a day
function parseDayKey(value) {
  const text = clean(value);
  if (!text) return null;
  let m = text.match(/^(\d{4})[-./년\s]+(\d{1,2})[-./월\s]+(\d{1,2})/);
  if (m) return `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
  m = text.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{4})/);
  if (m) return `${m[3]}-${String(m[1]).padStart(2, '0')}-${String(m[2]).padStart(2, '0')}`;
  m = text.match(/^(\d{4})(\d{2})(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}

const CANCELLED = ['cancelled', 'canceled', 'cancel', '취소', '주문취소', '입금전'];
const REFUNDED = ['refunded', 'refund', 'returned', 'return', '환불', '환불완료', '반품', '부분환불'];

function statusKind(status) {
  const text = clean(status).toLowerCase().replace(/\s/g, '');
  if (!text) return 'revenue';
  if (CANCELLED.some((word) => text.includes(word))) return 'cancelled';
  if (REFUNDED.some((word) => text.includes(word))) return 'refunded';
  return 'revenue';
}

const currency = clean(settings.currency) || '$';
function money(value) {
  const rounded = Math.round((Number(value) || 0) * 100) / 100;
  const negative = rounded < 0;
  const abs = Math.abs(rounded);
  const text = Number.isInteger(abs)
    ? String(abs).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    : abs.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (negative ? '-' : '') + currency + text;
}
const pctChange = (now, before) => (before > 0 ? ((now - before) / before) * 100 : null);
const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;

// ── fold the rows into per-day buckets ───────────────────────────────────────
const rows = $input.all().map((item) => item.json || {});
const columns = buildColumnMap(rows[0]);

const days = {};
const products = {};
const channels = {};
let undated = 0;

for (const row of rows) {
  const key = parseDayKey(pick(row, columns, 'date'));
  if (!key) { undated++; continue; }
  if (!days[key]) days[key] = { orders: 0, revenue: 0, refunds: 0, units: 0, cancelled: 0 };
  const day = days[key];
  const kind = statusKind(pick(row, columns, 'status'));

  if (kind === 'cancelled') { day.cancelled++; continue; }

  const amount = parseAmount(pick(row, columns, 'amount'));
  const refund = parseAmount(pick(row, columns, 'refund'));
  const quantity = Math.max(1, Math.round(parseAmount(pick(row, columns, 'quantity', 1))) || 1);

  day.orders++;
  day.revenue += amount;
  day.units += quantity;
  day.refunds += refund > 0 ? refund : kind === 'refunded' ? amount : 0;

  const product = clean(pick(row, columns, 'product', 'Other')) || 'Other';
  const channel = clean(pick(row, columns, 'channel', 'Other')) || 'Other';
  if (!products[product]) products[product] = { product, revenue: 0, units: 0 };
  products[product].revenue += amount;
  products[product].units += quantity;
  channels[channel] = (channels[channel] || 0) + amount;
}

const keys = Object.keys(days).sort();
if (!keys.length) {
  throw new Error('No readable order dates found. Check the order_date column of your export.');
}

const asOf = parseDayKey(settings.asOfDate) && days[parseDayKey(settings.asOfDate)]
  ? parseDayKey(settings.asOfDate)
  : keys[keys.length - 1];
const today = days[asOf];
const previous = keys.filter((key) => key < asOf).slice(-7);

// top products / channels describe the reported day only
const todayProducts = {};
const todayChannels = {};
for (const row of rows) {
  if (parseDayKey(pick(row, columns, 'date')) !== asOf) continue;
  const kind = statusKind(pick(row, columns, 'status'));
  if (kind === 'cancelled') continue;
  const amount = parseAmount(pick(row, columns, 'amount'));
  const quantity = Math.max(1, Math.round(parseAmount(pick(row, columns, 'quantity', 1))) || 1);
  const product = clean(pick(row, columns, 'product', 'Other')) || 'Other';
  const channel = clean(pick(row, columns, 'channel', 'Other')) || 'Other';
  if (!todayProducts[product]) todayProducts[product] = { product, revenue: 0, units: 0 };
  todayProducts[product].revenue += amount;
  todayProducts[product].units += quantity;
  todayChannels[channel] = (todayChannels[channel] || 0) + amount;
}

const sum = (list, field) => list.reduce((total, key) => total + (days[key][field] || 0), 0);
const avgRevenue = previous.length ? sum(previous, 'revenue') / previous.length : 0;
const avgOrders = previous.length ? sum(previous, 'orders') / previous.length : 0;
const aov = today.orders ? today.revenue / today.orders : 0;
const refundRate = today.revenue > 0 ? (today.refunds / today.revenue) * 100 : 0;
const revenueChange = pctChange(today.revenue, avgRevenue);
const orderChange = pctChange(today.orders, avgOrders);

const dropThreshold = Math.abs(Number(settings.anomalyDropPct) || 30);
const refundThreshold = Math.abs(Number(settings.anomalyRefundRatePct) || 5);
const flags = [];
if (revenueChange !== null && revenueChange <= -dropThreshold) {
  flags.push(`Revenue ${Math.round(revenueChange)}% below the average of the previous ${previous.length} day(s) — check ads, stock-outs and traffic.`);
}
if (revenueChange !== null && revenueChange >= 50) {
  flags.push(`Revenue ${Math.round(revenueChange)}% above the average — confirm the export was not imported twice.`);
}
if (refundRate >= refundThreshold) {
  flags.push(`Refund rate ${refundRate.toFixed(1)}% of revenue — open the refunded orders and check the product.`);
}
if (today.cancelled >= Math.max(3, today.orders)) {
  flags.push(`${today.cancelled} cancelled orders today — check payment failures and stock.`);
}
if (undated) flags.push(`${undated} row(s) had no readable date and were skipped.`);

const topProducts = Object.values(todayProducts).sort((a, b) => b.revenue - a.revenue).slice(0, 3);
const topChannels = Object.entries(todayChannels).sort((a, b) => b[1] - a[1]).slice(0, 3);

// ── write it ────────────────────────────────────────────────────────────────
const lines = [];
lines.push(`Daily sales briefing — ${asOf}`);
lines.push('');
lines.push(`• Revenue: ${money(today.revenue)}`);
lines.push(`• Orders: ${today.orders} (units: ${today.units}, cancelled: ${today.cancelled})`);
lines.push(`• AOV: ${money(aov)}`);
lines.push(`• Refunds: ${money(today.refunds)} (${refundRate.toFixed(1)}% of revenue)`);
if (previous.length) {
  lines.push(`• vs previous ${previous.length} day(s): revenue ${revenueChange === null ? 'n/a' : (revenueChange >= 0 ? '+' : '') + Math.round(revenueChange) + '%'} (avg ${money(avgRevenue)}), orders ${orderChange === null ? 'n/a' : (orderChange >= 0 ? '+' : '') + Math.round(orderChange) + '%'}`);
}
if (topProducts.length) {
  lines.push('');
  lines.push('Top products');
  topProducts.forEach((product) => {
    lines.push(`  · ${product.product} — ${money(product.revenue)} (${product.units} ${product.units === 1 ? 'unit' : 'units'})`);
  });
}
if (topChannels.length) {
  lines.push('');
  lines.push('Channels');
  topChannels.forEach(([channel, revenue]) => lines.push(`  · ${channel} — ${money(revenue)}`));
}
lines.push('');
lines.push(flags.length ? 'Flags' : 'No anomalies flagged.');
flags.forEach((flag) => lines.push(`  ! ${flag}`));

const text = lines.join('\n');

return [{
  json: {
    text,
    asOf,
    revenue: Math.round(today.revenue * 100) / 100,
    orders: today.orders,
    units: today.units,
    cancelled: today.cancelled,
    aov: Math.round(aov * 100) / 100,
    refunds: Math.round(today.refunds * 100) / 100,
    refundRatePct: round1(refundRate),
    revenueChangePct: revenueChange === null ? null : round1(revenueChange),
    orderChangePct: orderChange === null ? null : round1(orderChange),
    comparedDays: previous.length,
    topProducts,
    topChannels: topChannels.map(([channel, revenue]) => ({ channel, revenue })),
    flags,
  },
}];
