const pdfParse = require('pdf-parse');

/**
 * Parses a UPI bank statement PDF buffer.
 * Returns rawText + a structured parsedSummary object.
 *
 * Works for PhonePe / GPay / Paytm / bank statement formats.
 * Regex patterns cover common Indian UPI statement structures.
 */
const parseUpiPdf = async (buffer) => {
  const data = await pdfParse(buffer);
  const rawText = data.text || '';

  const parsedSummary = extractSummary(rawText);
  return { rawText, parsedSummary };
};

// ── Core extraction ────────────────────────────────────────────
const extractSummary = (text) => {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const transactions = extractTransactions(lines);

  if (transactions.length === 0) {
    return {
      total_inflow: 0,
      total_outflow: 0,
      avg_monthly_inflow: 0,
      months_analyzed: 0,
      unique_senders: 0,
      transaction_count: 0,
      consistency_score: 0,
      monthly_breakdown: [],
    };
  }

  const inflows = transactions.filter((t) => t.type === 'credit');
  const outflows = transactions.filter((t) => t.type === 'debit');

  const total_inflow = inflows.reduce((s, t) => s + t.amount, 0);
  const total_outflow = outflows.reduce((s, t) => s + t.amount, 0);

  // Group inflows by month
  const monthMap = {};
  for (const t of inflows) {
    const key = `${t.year}-${String(t.month).padStart(2, '0')}`;
    if (!monthMap[key]) monthMap[key] = 0;
    monthMap[key] += t.amount;
  }

  const monthlyValues = Object.values(monthMap);
  const months_analyzed = monthlyValues.length || 1;
  const avg_monthly_inflow = parseFloat((total_inflow / months_analyzed).toFixed(2));

  // Unique senders
  const senders = new Set(inflows.map((t) => t.counterparty).filter(Boolean));
  const unique_senders = senders.size;

  // Consistency score: % of months with inflows above 50% of avg
  const consistency_score = computeConsistency(monthlyValues, avg_monthly_inflow);

  // Spending ratio (outflow / inflow)
  const spending_ratio = total_inflow > 0 ? parseFloat((total_outflow / total_inflow).toFixed(3)) : 0;

  const monthly_breakdown = Object.entries(monthMap).map(([month, amount]) => ({ month, amount }));

  return {
    total_inflow: parseFloat(total_inflow.toFixed(2)),
    total_outflow: parseFloat(total_outflow.toFixed(2)),
    avg_monthly_inflow,
    months_analyzed,
    unique_senders,
    transaction_count: transactions.length,
    consistency_score,
    spending_ratio,
    monthly_breakdown,
  };
};

// ── Transaction extraction ─────────────────────────────────────
const extractTransactions = (lines) => {
  const transactions = [];

  // Common date patterns: DD/MM/YYYY, DD-MM-YYYY, DD MMM YYYY, MMM DD YYYY
  const dateRe = /(\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{2,4})/i;
  // Amount patterns: ₹1,234.56 or Rs.1234 or 1,234.56 Cr/Dr
  const amountRe = /(?:₹|Rs\.?|INR)?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:Cr|Dr|CR|DR)?/;
  const creditRe = /\b(credit|credited|received|cr\b|inflow|deposit|refund|cashback)\b/i;
  const debitRe = /\b(debit|debited|sent|paid|dr\b|outflow|payment|transfer|withdrawal)\b/i;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const dateMatch = line.match(dateRe);
    if (!dateMatch) continue;

    const parsedDate = parseDate(dateMatch[0]);
    if (!parsedDate) continue;

    // Gather context from adjacent lines
    const context = [lines[i - 1] || '', line, lines[i + 1] || '', lines[i + 2] || ''].join(' ');
    const amounts = extractAmounts(context);
    if (amounts.length === 0) continue;

    const amount = amounts[0];
    let type = 'debit';
    if (creditRe.test(context)) type = 'credit';
    else if (debitRe.test(context)) type = 'debit';
    // Fallback: look for Cr/Dr suffix directly in amount strings
    else if (/\d\s*Cr\b/i.test(context)) type = 'credit';
    else if (/\d\s*Dr\b/i.test(context)) type = 'debit';

    const counterparty = extractCounterparty(context);

    transactions.push({
      date: dateMatch[0],
      month: parsedDate.month,
      year: parsedDate.year,
      amount,
      type,
      counterparty,
    });
  }

  // Deduplicate: same date + amount + type within 3-line window
  const seen = new Set();
  return transactions.filter((t) => {
    const key = `${t.date}-${t.amount}-${t.type}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

const extractAmounts = (text) => {
  const re = /(?:₹|Rs\.?|INR)?\s*([\d,]+(?:\.\d{1,2})?)/g;
  const results = [];
  let m;
  while ((m = re.exec(text)) !== null) {
    const val = parseFloat(m[1].replace(/,/g, ''));
    if (val >= 1 && val <= 10000000) results.push(val); // ₹1 – ₹1Cr
  }
  return results;
};

const extractCounterparty = (text) => {
  // UPI ID pattern: anything@anything
  const upiRe = /([a-zA-Z0-9._-]+@[a-zA-Z0-9]+)/;
  const m = text.match(upiRe);
  if (m) return m[1];

  // "From:" or "To:" followed by name
  const fromRe = /(?:from|to|by)\s+([A-Za-z][A-Za-z\s]{2,30})/i;
  const m2 = text.match(fromRe);
  if (m2) return m2[1].trim();

  return 'unknown';
};

const parseDate = (str) => {
  // DD/MM/YYYY or DD-MM-YYYY
  let m = str.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (m) {
    const year = m[3].length === 2 ? 2000 + parseInt(m[3]) : parseInt(m[3]);
    return { day: parseInt(m[1]), month: parseInt(m[2]), year };
  }
  // DD MMM YYYY
  const months = { Jan:1,Feb:2,Mar:3,Apr:4,May:5,Jun:6,Jul:7,Aug:8,Sep:9,Oct:10,Nov:11,Dec:12 };
  m = str.match(/(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{4})/i);
  if (m) {
    return { day: parseInt(m[1]), month: months[m[2].slice(0,3)], year: parseInt(m[3]) };
  }
  return null;
};

const computeConsistency = (monthlyValues, avg) => {
  if (monthlyValues.length === 0) return 0;
  const threshold = avg * 0.5;
  const consistentMonths = monthlyValues.filter((v) => v >= threshold).length;
  return parseFloat(((consistentMonths / monthlyValues.length) * 100).toFixed(1));
};

module.exports = { parseUpiPdf };
