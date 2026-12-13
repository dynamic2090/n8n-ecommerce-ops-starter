// ─────────────────────────────────────────────────────────────────────────────
//  STEP 1 — PARSE THE PASTED CSV
//  Put your marketplace export (Shopify / WooCommerce / Smartstore / Coupang /
//  Etsy / a Google Sheet copy) into the "Paste your order rows" node above,
//  as the text field `csv`. Header order and extra columns do not matter.
//  One item comes out per order line, so the next node can just read $json.
// ─────────────────────────────────────────────────────────────────────────────
const csvText = String($input.first().json.csv || '')
  .replace(/\r\n/g, '\n')
  .replace(/\r/g, '\n')
  .trim();

if (!csvText) {
  throw new Error('The "csv" field is empty — paste an order export into the previous node.');
}

function splitCsvLine(line) {
  const cells = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',' || ch === '\t' || ch === ';') {
      cells.push(cell);
      cell = '';
    } else {
      cell += ch;
    }
  }
  cells.push(cell);
  return cells.map((c) => c.trim());
}

const lines = csvText.split('\n').filter((line) => line.trim() !== '');
if (lines.length < 2) {
  throw new Error('The CSV needs a header line and at least one order row.');
}

const header = splitCsvLine(lines[0]);
const rows = lines.slice(1).map((line) => {
  const cells = splitCsvLine(line);
  const row = {};
  header.forEach((key, index) => {
    row[key] = cells[index] === undefined ? '' : cells[index];
  });
  return { json: row };
});

if (!rows.length) {
  throw new Error('No order rows under the header line.');
}

return rows;
