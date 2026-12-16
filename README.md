<p align="center">
  <img src="images/cover.png" alt="n8n e-commerce ops starter — daily sales briefing workflow" width="100%">
</p>

<h1 align="center">n8n E-commerce Ops Starter</h1>

<p align="center">
  <b>A free, working n8n workflow that turns an order export into a daily sales briefing.</b><br>
  Revenue · orders · AOV · refunds · top products · channels · anomaly flags — in one message.
</p>

<p align="center">
  <a href="https://github.com/dynamic2090/n8n-ecommerce-ops-starter/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/dynamic2090/n8n-ecommerce-ops-starter?style=flat-square"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-2ea44f?style=flat-square"></a>
  <img alt="n8n" src="https://img.shields.io/badge/n8n-1.60%2B-EA4B71?style=flat-square">
  <img alt="No credentials needed" src="https://img.shields.io/badge/setup-0%20credentials-8957e5?style=flat-square">
</p>

---

Small stores run their day out of a marketplace back office and a spreadsheet. The numbers are
all there — orders, refunds, which channel earned what — but nobody adds them up until the month
is over, when it is too late to act. This repo is the smallest useful fix for that: **one n8n
workflow, one import, zero credentials**, that reads a day of orders and writes the paragraph you
would have written by hand.

It works with exports from **Shopify, WooCommerce, Naver Smartstore (스마트스토어), Coupang,
Etsy, Amazon and Google Sheets**, in English or Korean, because the columns are matched loosely
and the status words are read in both languages.

## What it does

```
order export (CSV)  →  parse  →  one day of KPIs  →  chat-ready briefing
```

| Step | Node | What happens |
|---|---|---|
| 1 | **Paste your order rows** | Your CSV goes in a text field — no file upload, no credentials |
| 2 | **Parse CSV** | Handles quoted fields, commas inside prices, `\t` and `;` separators |
| 3 | **Build briefing** | Adds up the reported day, compares it with the days before, flags what is odd |
| 4 | **Send to chat** *(optional, disabled)* | Enable a Telegram / Slack / Discord node and it posts itself |

Sample output, straight from the sample data in this repo:

```text
Daily sales briefing — 2026-12-12

• Revenue: $171
• Orders: 6 (units: 7, cancelled: 0)
• AOV: $28.50
• Refunds: $7.50 (4.4% of revenue)
• vs previous 5 day(s): revenue +65% (avg $103.40), orders +131%

Top products
  · Ceramic Bowl 2-pack — $68 (2 units)
  · Moss Glass Terrarium — $58 (2 units)
  · Self-Watering Pot — $45 (3 units)

Channels
  · shopify — $92
  · etsy — $45
  · amazon — $34

Flags
  ! Revenue 65% above the average — confirm the export was not imported twice.
```

Flags it raises on its own:

- revenue **30 %+ below** the average of the previous days (ads off, stock-out, checkout broken)
- revenue **50 %+ above** it (import run twice — the classic spreadsheet bug)
- **refund rate ≥ 5 %** of the day's revenue
- **cancellations ≥ orders** (payment or stock failure)
- rows with **unreadable dates** silently dropped — you get told how many

## Quick start (2 minutes)

1. **Import** — in n8n: *Overview → Create Workflow ▾ → Import from File…* →
   [`workflows/daily-sales-briefing-free.json`](workflows/daily-sales-briefing-free.json)
2. **Paste** — open *Paste your order rows*, replace the `csv` value with your own export
   (keep the header line). The 20 sample rows are already in there, so you can also just press play.
3. **Execute workflow** — read the result in the last node's **Output**, or copy `{{ $json.text }}`.

Requires n8n **1.60+**, Cloud or self-hosted. Core nodes only — nothing to install, no community
node, no API key. The workflow imports **inactive**: nothing is scheduled and no message is sent.

## Columns it understands

Header order does not matter and extra columns are ignored. These words are recognised
(case-insensitive, punctuation-insensitive):

| Field | Recognised headers |
|---|---|
| date | `order_date`, `date`, `created_at`, `paid_at`, `timestamp`, `주문일`, `주문일시` |
| amount | `amount`, `total`, `total_amount`, `paid`, `결제금액`, `금액`, `합계` |
| refund | `refund_amount`, `refund`, `refunded`, `환불금액` |
| status | `status`, `order_status`, `state`, `주문상태`, `상태` |
| product | `product`, `product_name`, `item`, `sku`, `상품명`, `상품` |
| quantity | `quantity`, `qty`, `count`, `수량` |
| channel | `channel`, `source`, `marketplace`, `platform`, `판매처`, `채널` |

**How money is counted:** `amount` is what the customer paid for that line (gross, before fees).
Paid / processing / shipped / delivered / completed / 결제완료 / 배송중 / 구매확정 count as revenue.
Cancelled and 취소 count as orders lost, not revenue. Refunds are tracked separately, so
**net = revenue − refunds** and never silently disappears from the total. `부분환불` counts the
refund amount only.

Prices written as `1,234.56`, `1.234,56`, `₩29,000`, `$1,234` or `(1,234)` all parse.
Two settings change the flags: `anomalyDropPct` (default 30) and `anomalyRefundRatePct` (default 5).
Set `asOfDate` (`2026-12-12`) to report on a specific day instead of the latest one in the file.
Set `currency` to `₩`, `€`, `£`… to change the symbol.

## Use it without n8n

The same logic runs as a dependency-free CLI, if you would rather put it in cron:

```bash
python3 tools/daily_brief.py samples/orders-sample.csv
python3 tools/daily_brief.py samples/orders-sample.csv --date 2026-12-12 --currency "₩" --markdown
```

Python 3.8+, standard library only, one file — copy it anywhere. The output matches the workflow
line for line, so you can test a CSV before you trust it in n8n.

## Free starter vs. the full pack

This repo is the free slice. The paid **K-Commerce Ops Pack** is the same idea applied to the
whole daily loop, with the plumbing that makes it run unattended:

| | This repo (free, MIT) | [K-Commerce Ops Pack](https://goodnews02.gumroad.com/l/kcommerce-ops-pack?code=LAUNCH10) |
|---|---|---|
| Daily sales briefing | ✅ | ✅ + KPI history tab in Google Sheets |
| Reads | pasted CSV | Google Sheets live, schedule at 09:00 |
| Price & stock monitoring | — | ✅ product + competitor pages, every 6 h |
| Review collection & LLM summary | — | ✅ every 2 h, urgent-review alarm |
| Notification channels | you enable one | Telegram + Slack + Discord included |
| Setup guide | this README | 23-page EN/KR PDF, troubleshooting, FAQ |
| Price | free | **$39** — **$29 with code `LAUNCH10`** |

<p align="center">
  <img src="images/full-pack-workflow-map.png" alt="K-Commerce Ops Pack — three n8n workflows: price and stock monitor, review collector, daily sales briefing" width="90%">
</p>

<p align="center">
  <a href="https://goodnews02.gumroad.com/l/kcommerce-ops-pack?code=LAUNCH10"><b>→ See the full pack ($29 with LAUNCH10)</b></a>
</p>

More small tools for one-person stores: **[goodnews02.gumroad.com](https://goodnews02.gumroad.com)**.

### When the problem is the quote, not the report

The briefing tells you how the store did. These two workbooks decide what you charge the store
for the work — same studio, same "count it before you promise it" idea:

| Tool | What it counts | Price |
|---|---|---|
| [Shopify Variant & Scope Kit](https://goodnews02.gumroad.com/l/shopify-variant-scope-kit) | 4 products × 3 colours × 5 sizes = 60 variants, what the agreed quote included, and the $4-per-extra-variant line to send the client; duplicate-SKU and missing-image checks before handoff | $99 (team of 5: $149) |
| [SaaS Pricing & Unit Economics Calculator](https://goodnews02.gumroad.com/l/saas-pricing-unit-economics) | ARPA after annual discounts, gross profit LTV/CAC, payback, price floor and a 12-month repricing forecast, from one closed month | $79 (agency: $129) |

Both are offline Excel workbooks (no macros, no store login) with a worked example and a guide;
the free workflow above is the only thing here that runs inside n8n.

## FAQ

**Does it send my data anywhere?** No. The free workflow runs locally in your n8n instance;
the only outbound call would be the notification node you enable yourself. Nothing is
pre-configured, and the Telegram node ships **disabled** with a placeholder chat ID.

**Can it read two marketplaces at once?** Yes — that is what the `channel` column is for. Put
rows from both exports under one header, or import the workflow twice with different `csv` values
and merge the outputs.

**Does it handle refunds of a different day?** Refunds are counted on the row's own `order_date`,
so a refund shows up on the day it was recorded. For cohort-level accounting use the sheet
version of the full pack.

**Why is today's number empty?** The reported day is the latest date in the file. If your export
stops yesterday, that is the day you get. Set `asOfDate` to be explicit.

**Korean headers work?** Yes — `주문일`, `금액`, `상태`, `상품명`, `수량`, `판매처` and Korean
status words like `배송완료`, `구매확정`, `취소`, `부분환불` are all recognised.

## Files

```
workflows/daily-sales-briefing-free.json   the importable workflow
workflows/_code/                           the two Code nodes as plain .js, for reading and diffing
samples/orders-sample.csv                  20 fictional orders over 6 days
tools/daily_brief.py                       the same logic as a CLI (no dependencies)
images/                                    cover + full-pack workflow map
```

## License

MIT for the workflow JSON, the Code nodes and the CLI. The sample CSV is fictional test data —
product names, orders and channels are invented. Not affiliated with n8n, Shopify, Naver, Coupang,
Etsy or Amazon; those names are used only to describe import formats.

<p align="center"><sub>Built by <a href="https://goodnews02.gumroad.com">Scale & Leaf Press</a> — practical automation for one-person stores.</sub></p>
