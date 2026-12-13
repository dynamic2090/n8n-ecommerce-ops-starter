#!/usr/bin/env python3
"""
daily_brief.py — turn an e-commerce order export into a daily sales briefing.

No dependencies, Python 3.8+.

    python3 tools/daily_brief.py samples/orders-sample.csv
    python3 tools/daily_brief.py samples/orders-sample.csv --date 2026-12-12
    python3 tools/daily_brief.py export.csv --markdown

Works with a plain CSV export from Shopify, WooCommerce, Naver Smartstore,
Coupang, Etsy, Amazon or a hand-kept Google Sheet. Column names are matched
loosely (order_date / date / 주문일 ...), extra columns are ignored, and status
words are understood in English and Korean.
"""

import argparse
import csv
import datetime as dt
import re
import sys
from collections import defaultdict

# ── column aliases ───────────────────────────────────────────────────────────
ALIASES = {
    "date": ["orderdate", "date", "createdat", "paidat", "timestamp", "datetime", "주문일", "주문일시"],
    "amount": ["amount", "total", "totalamount", "ordertotal", "paid", "price", "결제금액", "금액", "합계"],
    "refund": ["refundamount", "refund", "refunded", "환불금액"],
    "status": ["status", "orderstatus", "state", "주문상태", "상태"],
    "product": ["product", "productname", "item", "itemname", "sku", "상품명", "상품"],
    "quantity": ["quantity", "qty", "count", "수량"],
    "channel": ["channel", "source", "marketplace", "platform", "판매처", "채널"],
    "customer": ["customertype", "customertype", "newreturning", "고객유형", "신규재구매"],
}

REVENUE = ["paid", "processing", "shipped", "delivered", "completed", "confirmed",
           "결제완료", "상품준비중", "배송준비", "배송중", "배송완료", "구매확정", "결제"]
CANCELLED = ["cancelled", "canceled", "cancel", "취소", "주문취소", "입금전"]
REFUNDED = ["refunded", "refund", "returned", "return", "환불", "환불완료", "반품", "부분환불"]


def norm(key):
    return re.sub(r"[^a-z0-9가-힣]", "", str(key or "").lower())


def build_map(fieldnames):
    found = {}
    for field, names in ALIASES.items():
        for name in names:
            for key in fieldnames:
                if norm(key) == name:
                    found[field] = key
                    break
            if field in found:
                break
    return found


def pick(row, keys, field, default=None):
    key = keys.get(field)
    if key is None:
        return default
    value = row.get(key, default)
    return value if value not in ("", None) else default


def parse_amount(value):
    if value is None:
        return 0.0
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value).strip()
    negative = text.startswith("(") and text.endswith(")") or text.startswith("-")
    text = re.sub(r"[^0-9.,]", "", text).replace("(", "").replace(")", "").replace("-", "")
    if re.search(r",\d{1,2}$", text) and "." in text:      # 1.234,56
        text = text.replace(".", "").replace(",", ".")
    else:
        text = text.replace(",", "")                        # 1,234.56
    try:
        number = float(text or 0)
    except ValueError:
        return 0.0
    return -number if negative else number


def parse_date(value):
    if not value:
        return None
    text = str(value).strip()
    match = re.match(r"^(\d{4})[-./년\s]+(\d{1,2})[-./월\s]+(\d{1,2})", text)
    if match:
        return dt.date(int(match.group(1)), int(match.group(2)), int(match.group(3)))
    match = re.match(r"^(\d{1,2})[-./](\d{1,2})[-./](\d{4})", text)
    if match:
        return dt.date(int(match.group(3)), int(match.group(1)), int(match.group(2)))
    match = re.match(r"^(\d{4})(\d{2})(\d{2})", text)
    if match:
        return dt.date(int(match.group(1)), int(match.group(2)), int(match.group(3)))
    return None


def status_kind(status):
    text = re.sub(r"\s", "", str(status or "").lower())
    if not text:
        return "revenue"
    if any(word in text for word in CANCELLED):
        return "cancelled"
    if any(word in text for word in REFUNDED):
        return "refunded"
    return "revenue"


def money(value, currency="$"):
    if value >= 1000:
        return "{}{:,.0f}".format(currency, value)
    return "{}{:,.2f}".format(currency, value).replace(".00", "")


def pct_change(now, before):
    if before <= 0:
        return None
    return (now - before) / before * 100


def build_report(rows, as_of=None, currency="$", markdown=False):
    """rows: list of dicts (one per CSV line). Returns the briefing as text."""
    if not rows:
        return "No rows in the file."
    keys = build_map(rows[0].keys())

    days = defaultdict(lambda: {"orders": 0, "revenue": 0.0, "refunds": 0.0,
                                "units": 0, "cancelled": 0})
    products = defaultdict(lambda: {"revenue": 0.0, "units": 0})
    channels = defaultdict(float)
    undated = 0

    dated = []
    for row in rows:
        date = parse_date(pick(row, keys, "date"))
        if date is None:
            undated += 1
            continue
        dated.append((date, row))

    if as_of is None:
        as_of = max(date for date, _ in dated) if dated else dt.date.today()

    for date, row in dated:
        bucket = days[date]
        kind = status_kind(pick(row, keys, "status"))
        if kind == "cancelled":
            bucket["cancelled"] += 1
            continue
        amount = parse_amount(pick(row, keys, "amount"))
        refund = parse_amount(pick(row, keys, "refund"))
        quantity = max(1, int(parse_amount(pick(row, keys, "quantity", 1))))
        bucket["orders"] += 1
        bucket["revenue"] += amount
        bucket["units"] += quantity
        bucket["refunds"] += refund if refund > 0 else (amount if kind == "refunded" else 0.0)

        if date == as_of:
            product = str(pick(row, keys, "product", "Other")).strip() or "Other"
            channel = str(pick(row, keys, "channel", "Other")).strip() or "Other"
            products[product]["revenue"] += amount
            products[product]["units"] += quantity
            channels[channel] += amount

    today = days[as_of]
    previous = sorted(d for d in days if d < as_of)[-7:]
    avg_revenue = sum(days[d]["revenue"] for d in previous) / len(previous) if previous else 0
    avg_orders = sum(days[d]["orders"] for d in previous) / len(previous) if previous else 0
    aov = today["revenue"] / today["orders"] if today["orders"] else 0
    refund_rate = today["refunds"] / today["revenue"] * 100 if today["revenue"] else 0

    flags = []
    change = pct_change(today["revenue"], avg_revenue)
    if change is not None and change <= -30:
        flags.append("Revenue {}% below the 7-day average — check ad spend, stock-outs and site speed.".format(round(change)))
    if change is not None and change >= 50:
        flags.append("Revenue {}% above the 7-day average — confirm it is real and not a double-counted import.".format(round(change)))
    if refund_rate >= 5:
        flags.append("Refund rate {:.1f}% of revenue — pull the refunded orders and check the product.".format(refund_rate))
    if today["orders"] and not products:
        flags.append("No product column found — top products were skipped.")
    if today["cancelled"] >= max(3, today["orders"]):
        flags.append("{} cancelled orders today — check payment or stock.".format(today["cancelled"]))
    if undated:
        flags.append("{} row(s) had no readable date and were skipped.".format(undated))

    top = sorted(products.items(), key=lambda kv: kv[1]["revenue"], reverse=True)[:3]
    chan = sorted(channels.items(), key=lambda kv: kv[1], reverse=True)[:3]
    line = "**" if markdown else ""

    out = []
    out.append("{0}Daily sales briefing — {1}{0}".format(line, as_of.isoformat()))
    out.append("")
    out.append("- Revenue: {}".format(money(today["revenue"], currency)))
    out.append("- Orders: {}  (units: {}, cancelled: {})".format(today["orders"], today["units"], today["cancelled"]))
    out.append("- AOV: {}".format(money(aov, currency)))
    out.append("- Refunds: {} ({:.1f}% of revenue)".format(money(today["refunds"], currency), refund_rate))
    if previous:
        out.append("- Avg of previous {} day(s): revenue {} → today {}".format(
            len(previous), money(avg_revenue, currency),
            "n/a" if change is None else "{:+.0f}%".format(change)))
        out.append("- Avg of previous day(s): orders {:.1f} → today {}".format(
            avg_orders, "n/a" if not today["orders"] else
            "{:+.0f}%".format(pct_change(today["orders"], avg_orders) or 0)))
    if top:
        out.append("")
        out.append("Top products")
        for name, data in top:
            out.append("  · {} — {} ({} {})".format(name, money(data["revenue"], currency), data["units"],
                                                  "unit" if data["units"] == 1 else "units"))
    if chan:
        out.append("")
        out.append("Channels")
        for name, revenue in chan:
            out.append("  · {} — {}".format(name, money(revenue, currency)))
    else:
        out.append("")
        out.append("No channel column found.")
    if flags:
        out.append("")
        out.append("Flags")
        for flag in flags:
            out.append("  ! " + flag)
    else:
        out.append("")
        out.append("No anomalies flagged.")
    return "\n".join(out)


def main(argv=None):
    parser = argparse.ArgumentParser(description="Turn an order CSV export into a daily sales briefing.")
    parser.add_argument("csv_file", help="order export in CSV (UTF-8)")
    parser.add_argument("--date", help="day to report on (YYYY-MM-DD); default: latest date in the file")
    parser.add_argument("--currency", default="$", help="currency prefix used in the output (default: $)")
    parser.add_argument("--markdown", action="store_true", help="wrap the title in ** for chat apps")
    args = parser.parse_args(argv)

    with open(args.csv_file, newline="", encoding="utf-8-sig") as handle:
        rows = list(csv.DictReader(handle))
    as_of = dt.date.fromisoformat(args.date) if args.date else None
    print(build_report(rows, as_of=as_of, currency=args.currency, markdown=args.markdown))
    return 0


if __name__ == "__main__":
    sys.exit(main())
