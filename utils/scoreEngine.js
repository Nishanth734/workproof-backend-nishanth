const Groq = require('groq-sdk');

const client = new Groq({ apiKey: process.env.GROQ_API_KEY });

// ── Grade bands ────────────────────────────────────────────────
const getGrade = (score) => {
  if (score >= 750) return 'A+';
  if (score >= 650) return 'A';
  if (score >= 550) return 'B+';
  if (score >= 450) return 'B';
  if (score >= 350) return 'C';
  return 'D';
};

// ── Max per sub-score = 170 ────────────────────────────────────
const clamp = (val, min = 0, max = 170) => Math.round(Math.max(min, Math.min(max, val)));

/**
 * Main entry: calculates all 5 sub-scores, total, grade, and AI explanations.
 * @param {Object} worker - DB worker row
 * @param {Object} summary - parsedSummary from UPI upload
 * @returns {Object} full score object
 */
const calculateWorkProofScore = async (worker, summary) => {
  const income_regularity = scoreIncomeRegularity(summary);
  const spending_discipline = scoreSpendingDiscipline(summary);
  const savings_proxy = scoreSavingsProxy(summary);
  const network_trust = scoreNetworkTrust(summary);
  const reputation = scoreReputation(worker);

  const total_score = income_regularity + spending_discipline + savings_proxy + network_trust + reputation;
  const grade = getGrade(total_score);

  const subScores = { income_regularity, spending_discipline, savings_proxy, network_trust, reputation };

  // Generate AI explanations in all 5 languages
  const explanations = await generateExplanations(worker, summary, subScores, total_score, grade);

  return {
    income_regularity,
    spending_discipline,
    savings_proxy,
    network_trust,
    reputation,
    total_score,
    grade,
    explanations,
  };
};

// ── Sub-score 1: Income Regularity (0–170) ────────────────────
// Based on: months with inflows, consistency score, transaction frequency
const scoreIncomeRegularity = (summary) => {
  const { months_analyzed = 0, consistency_score = 0, transaction_count = 0 } = summary;

  // Months with activity (max 12 considered, 170 points)
  const monthScore = Math.min(months_analyzed / 12, 1) * 80;

  // Consistency % → 0–60
  const consistencyScore = (consistency_score / 100) * 60;

  // Transaction frequency (>30 transactions = full points)
  const freqScore = Math.min(transaction_count / 30, 1) * 30;

  return clamp(monthScore + consistencyScore + freqScore);
};

// ── Sub-score 2: Spending Discipline (0–170) ──────────────────
// Based on: spending_ratio (lower = better), essential vs impulse proxy
const scoreSpendingDiscipline = (summary) => {
  const { spending_ratio = 1, total_outflow = 0, total_inflow = 1 } = summary;

  // spending_ratio = outflow/inflow, lower is better
  // 0.0 = no spending (100%), 1.0 = spending = inflow (0%)
  // We reward keeping spending below 80% of inflow
  let base = 0;
  if (spending_ratio <= 0.5) base = 170;
  else if (spending_ratio <= 0.7) base = 130;
  else if (spending_ratio <= 0.85) base = 100;
  else if (spending_ratio <= 1.0) base = 70;
  else base = 30; // spending > income

  return clamp(base);
};

// ── Sub-score 3: Savings Proxy (0–170) ───────────────────────
// Based on: money retained = total_inflow - total_outflow
const scoreSavingsProxy = (summary) => {
  const { total_inflow = 0, total_outflow = 0, avg_monthly_inflow = 0 } = summary;
  const retained = Math.max(0, total_inflow - total_outflow);

  if (total_inflow === 0) return 0;

  const retentionRatio = retained / total_inflow;

  // retentionRatio: 0 = nothing saved, 1 = nothing spent
  let base = 0;
  if (retentionRatio >= 0.4) base = 170;
  else if (retentionRatio >= 0.25) base = 130;
  else if (retentionRatio >= 0.15) base = 100;
  else if (retentionRatio >= 0.05) base = 70;
  else base = 30;

  // Bonus: absolute savings > ₹5000/month
  const monthlyRetained = retained / Math.max(summary.months_analyzed || 1, 1);
  if (monthlyRetained > 5000) base = Math.min(base + 20, 170);

  return clamp(base);
};

// ── Sub-score 4: Network Trust (0–170) ───────────────────────
// Based on: number of unique senders (clients/employers)
const scoreNetworkTrust = (summary) => {
  const { unique_senders = 0 } = summary;

  // 1 sender = basic, 10+ senders = strong network
  const score = Math.min(unique_senders / 10, 1) * 140 + (unique_senders >= 1 ? 30 : 0);
  return clamp(score);
};

// ── Sub-score 5: Reputation (0–170) ──────────────────────────
// Based on: years_active + gig_rating
const scoreReputation = (worker) => {
  const { years_active = 0, gig_rating = 0 } = worker;

  // Years active: each year = ~14 points, max 10 years = 140
  const yearsScore = Math.min(years_active / 10, 1) * 100;

  // Gig rating: 0–5 scale → 0–70 points
  const ratingScore = gig_rating > 0 ? (gig_rating / 5) * 70 : 0;

  return clamp(yearsScore + ratingScore);
};

// ── AI Explanations via Groq ─────────────────────────────────
const generateExplanations = async (worker, summary, subScores, total_score, grade) => {
  const prompt = buildExplanationPrompt(worker, summary, subScores, total_score, grade);

  try {
    const chatCompletion = await client.chat.completions.create({
      model: 'llama-3.3-70b-versatile',
      max_tokens: 2000,
      messages: [{ role: 'user', content: prompt }],
    });

    const rawText = chatCompletion.choices[0]?.message?.content || '';
    return parseExplanationResponse(rawText);
  } catch (err) {
    console.error('[scoreEngine] Groq API error:', err.message);
    return fallbackExplanations(worker, total_score, grade);
  }
};

const buildExplanationPrompt = (worker, summary, subScores, total_score, grade) => `
You are WorkProof, an AI that helps informal workers in India understand their financial identity score.

Worker Profile:
- Name: ${worker.name || 'Worker'}
- Occupation: ${worker.occupation || 'informal worker'}
- State: ${worker.state || 'India'}
- Years Active: ${worker.years_active || 0}

Score Summary:
- Total WorkProof Score: ${total_score}/850 (Grade: ${grade})
- Income Regularity: ${subScores.income_regularity}/170
- Spending Discipline: ${subScores.spending_discipline}/170
- Savings Proxy: ${subScores.savings_proxy}/170
- Network Trust: ${subScores.network_trust}/170
- Reputation: ${subScores.reputation}/170

UPI Summary:
- Average Monthly Income: ₹${summary.avg_monthly_inflow || 0}
- Months Analyzed: ${summary.months_analyzed || 0}
- Unique Senders (Clients): ${summary.unique_senders || 0}
- Income Consistency: ${summary.consistency_score || 0}%

Generate a short, encouraging 3-4 sentence explanation of the score in ALL 5 languages.
Use simple, warm language suitable for a low-income informal worker.
Focus on what the score means for their loan eligibility and what they can improve.

Return ONLY valid JSON in this exact format (no markdown, no extra text):
{
  "en": "English explanation here",
  "hi": "Hindi explanation here",
  "ta": "Tamil explanation here",
  "te": "Telugu explanation here",
  "kn": "Kannada explanation here"
}
`;

const parseExplanationResponse = (text) => {
  try {
    // Strip markdown fences if present
    const clean = text.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(clean);
    return {
      en: parsed.en || '',
      hi: parsed.hi || '',
      ta: parsed.ta || '',
      te: parsed.te || '',
      kn: parsed.kn || '',
    };
  } catch {
    return fallbackExplanations({}, 0, 'D');
  }
};

const fallbackExplanations = (worker, total_score, grade) => ({
  en: `Your WorkProof Score is ${total_score}/850 (Grade ${grade}). This score reflects your income patterns and financial habits. Keep transacting regularly to improve your score and unlock better loan options.`,
  hi: `आपका WorkProof स्कोर ${total_score}/850 (ग्रेड ${grade}) है। यह स्कोर आपकी आय और वित्तीय आदतों को दर्शाता है। बेहतर लोन विकल्पों के लिए नियमित लेनदेन करते रहें।`,
  ta: `உங்கள் WorkProof மதிப்பெண் ${total_score}/850 (தரம் ${grade}). இந்த மதிப்பெண் உங்கள் வருமான முறைகளை பிரதிபலிக்கிறது. சிறந்த கடன் வாய்ப்புகளுக்கு தொடர்ந்து பரிவர்த்தனை செய்யுங்கள்.`,
  te: `మీ WorkProof స్కోర్ ${total_score}/850 (గ్రేడ్ ${grade}). ఈ స్కోర్ మీ ఆదాయ నమూనాలను ప్రతిబింబిస్తుంది. మెరుగైన రుణ అవకాశాల కోసం క్రమం తప్పకుండా లావాదేవీలు చేయండి.`,
  kn: `ನಿಮ್ಮ WorkProof ಸ್ಕೋರ್ ${total_score}/850 (ಗ್ರೇಡ್ ${grade}). ಈ ಸ್ಕೋರ್ ನಿಮ್ಮ ಆದಾಯ ಮಾದರಿಗಳನ್ನು ಪ್ರತಿಬಿಂಬಿಸುತ್ತದೆ. ಉತ್ತಮ ಸಾಲ ಆಯ್ಕೆಗಳಿಗಾಗಿ ನಿಯಮಿತವಾಗಿ ವ್ಯವಹಾರ ಮಾಡಿ.`,
});

module.exports = { calculateWorkProofScore, getGrade };
