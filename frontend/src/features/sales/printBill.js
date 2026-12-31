import { formatCurrency, formatDate, humanise } from '../../utils/format';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Open a clean, print-ready tax invoice / receipt window for a completed sale.
 * Works across all browsers without leaking app chrome or sidebars.
 */
export function printBill(sale) {
  if (!sale) return;

  const popup = window.open('', '_blank', 'width=820,height=900');
  if (!popup) {
    window.print();
    return;
  }

  const itemsRows = (sale.items ?? [])
    .map(
      (item, index) => `
      <tr>
        <td class="num">${index + 1}</td>
        <td>${escapeHtml(item.product_name)}</td>
        <td class="num">${item.quantity}</td>
        <td class="num">${escapeHtml(formatCurrency(item.unit_price, { decimals: 2 }))}</td>
        <td class="num">${escapeHtml(formatCurrency(item.discount_amount, { decimals: 2 }))}</td>
        <td class="num strong">${escapeHtml(formatCurrency(item.line_total, { decimals: 2 }))}</td>
      </tr>`,
    )
    .join('');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Bill ${escapeHtml(sale.bill_no)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 32px;
      background: #ffffff;
    }
    .receipt {
      max-width: 720px;
      margin: 0 auto;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 28px;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #e2e8f0;
      padding-bottom: 16px;
      margin-bottom: 20px;
    }
    .brand { font-size: 20px; font-weight: 700; margin: 0 0 4px; }
    .subtitle { font-size: 12px; color: #64748b; margin: 0; }
    .bill-meta { text-align: right; }
    .bill-no { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 16px; font-weight: 700; }
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
      margin-bottom: 20px;
      font-size: 13px;
    }
    .meta-label { font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: 0.04em; }
    .meta-value { font-weight: 600; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 13px; }
    th {
      background: #f8fafc;
      color: #475569;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      text-align: left;
      padding: 10px 8px;
      border-bottom: 1px solid #cbd5e1;
    }
    td { padding: 10px 8px; border-bottom: 1px solid #e2e8f0; }
    .num { text-align: right; }
    .strong { font-weight: 600; }
    .summary { width: 280px; margin-left: auto; font-size: 13px; }
    .summary-row { display: flex; justify-content: space-between; padding: 4px 0; color: #475569; }
    .summary-total {
      display: flex;
      justify-content: space-between;
      border-top: 2px solid #0f172a;
      margin-top: 8px;
      padding-top: 8px;
      font-size: 16px;
      font-weight: 700;
      color: #0f172a;
    }
    .notes {
      margin-top: 16px;
      padding: 10px 12px;
      background: #f8fafc;
      border-radius: 6px;
      font-size: 12px;
      color: #475569;
    }
    .footer {
      margin-top: 24px;
      padding-top: 12px;
      border-top: 1px dashed #cbd5e1;
      text-align: center;
      font-size: 12px;
      color: #64748b;
    }
    .actions { text-align: center; margin-top: 20px; }
    .btn {
      background: #2563eb;
      color: #ffffff;
      border: none;
      border-radius: 8px;
      padding: 10px 18px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    @media print {
      body { padding: 0; }
      .receipt { border: none; padding: 0; }
      .actions { display: none; }
    }
  </style>
</head>
<body>
  <div class="receipt">
    <div class="header">
      <div>
        <h1 class="brand">SME Business Platform</h1>
        <p class="subtitle">Tax Invoice / Customer Receipt</p>
      </div>
      <div class="bill-meta">
        <div class="bill-no">${escapeHtml(sale.bill_no)}</div>
        <p class="subtitle">${escapeHtml(formatDate(sale.sale_date, { withTime: true }))}</p>
      </div>
    </div>

    <div class="meta-grid">
      <div>
        <div class="meta-label">Customer</div>
        <div class="meta-value">${escapeHtml(sale.customer_name || 'Walk-in Customer')}</div>
      </div>
      <div>
        <div class="meta-label">Sold By</div>
        <div class="meta-value">${escapeHtml(sale.employee_name || 'Store Staff')}</div>
      </div>
      <div>
        <div class="meta-label">Payment</div>
        <div class="meta-value">${escapeHtml(humanise(sale.payment_method))}</div>
      </div>
      <div>
        <div class="meta-label">Items</div>
        <div class="meta-value">${(sale.items ?? []).length}</div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th class="num">#</th>
          <th>Product</th>
          <th class="num">Qty</th>
          <th class="num">Unit Price</th>
          <th class="num">Discount</th>
          <th class="num">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${itemsRows}
      </tbody>
    </table>

    <div class="summary">
      <div class="summary-row">
        <span>Subtotal</span>
        <span>${escapeHtml(formatCurrency(sale.subtotal, { decimals: 2 }))}</span>
      </div>
      <div class="summary-row">
        <span>Bill discount</span>
        <span>- ${escapeHtml(formatCurrency(sale.discount_amount, { decimals: 2 }))}</span>
      </div>
      <div class="summary-row">
        <span>Taxable amount</span>
        <span>${escapeHtml(formatCurrency(sale.taxable_amount, { decimals: 2 }))}</span>
      </div>
      <div class="summary-row">
        <span>GST (${escapeHtml(sale.gst_rate)}%)</span>
        <span>${escapeHtml(formatCurrency(sale.gst_amount, { decimals: 2 }))}</span>
      </div>
      <div class="summary-total">
        <span>Total Payable</span>
        <span>${escapeHtml(formatCurrency(sale.total_amount, { decimals: 2 }))}</span>
      </div>
    </div>

    ${sale.notes ? `<div class="notes"><strong>Notes:</strong> ${escapeHtml(sale.notes)}</div>` : ''}

    <div class="footer">
      Thank you for your business!
    </div>

    <div class="actions">
      <button class="btn" onclick="window.print()">Print / Save PDF</button>
    </div>
  </div>
  <script>
    window.addEventListener('load', function () {
      setTimeout(function () { window.print(); }, 150);
    });
  </script>
</body>
</html>`;

  popup.document.open();
  popup.document.write(html);
  popup.document.close();
}
