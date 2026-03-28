/**
 * Govt Scheme Eligibility Rules (as per PRD):
 *
 * PM SVANidhi:   occupation=street_vendor, score≥300, state=urban
 * MUDRA Shishu:  any occupation, score≥500, loan up to ₹50,000
 * MUDRA Kishore: any occupation, score≥650, loan ₹50K–₹5L
 * PMEGP:         score≥600, years_active≥2, loan up to ₹25L
 */

// Urban states / UTs (non-exhaustive — can be expanded)
const URBAN_STATES = new Set([
  'delhi', 'mumbai', 'maharashtra', 'karnataka', 'tamil nadu', 'telangana',
  'gujarat', 'rajasthan', 'west bengal', 'andhra pradesh', 'uttar pradesh',
  'kerala', 'haryana', 'punjab', 'goa',
]);

const isUrban = (state) => {
  if (!state) return true; // default to eligible if not specified
  return URBAN_STATES.has(state.toLowerCase().trim());
};

/**
 * Returns an array of matched scheme objects.
 * @param {Object} worker - DB worker row
 * @param {number} totalScore - calculated WorkProof score (0–850)
 * @returns {Array} list of matched scheme objects
 */
const matchSchemes = (worker, totalScore) => {
  const matched = [];
  const occupation = (worker.occupation || '').toLowerCase().trim();
  const years_active = parseInt(worker.years_active) || 0;
  const state = worker.state || '';

  // ── PM SVANidhi ──────────────────────────────────────────────
  if (occupation === 'street_vendor' && totalScore >= 300 && isUrban(state)) {
    matched.push({
      scheme_name: 'PM SVANidhi',
      scheme_key: 'pm_svanidhi',
      loan_amount: '₹10,000 – ₹50,000',
      how_to_apply:
        'Visit your nearest Urban Local Body (ULB) office or apply online at pmsvanidhi.mohua.gov.in with your Aadhaar card and this WorkProof document.',
      eligible: true,
    });
  }

  // ── MUDRA Shishu ─────────────────────────────────────────────
  if (totalScore >= 500) {
    matched.push({
      scheme_name: 'MUDRA Shishu Loan',
      scheme_key: 'mudra_shishu',
      loan_amount: 'Up to ₹50,000',
      how_to_apply:
        'Visit any bank, MFI, or NBFC and apply under PM Mudra Yojana. Carry your Aadhaar, phone number, and this WorkProof Financial Identity document.',
      eligible: true,
    });
  }

  // ── MUDRA Kishore ─────────────────────────────────────────────
  if (totalScore >= 650) {
    matched.push({
      scheme_name: 'MUDRA Kishore Loan',
      scheme_key: 'mudra_kishore',
      loan_amount: '₹50,000 – ₹5,00,000',
      how_to_apply:
        'Apply at a scheduled commercial bank or Small Finance Bank under MUDRA Kishore category. Your WorkProof score of ' +
        totalScore +
        ' qualifies you for this tier.',
      eligible: true,
    });
  }

  // ── PMEGP ────────────────────────────────────────────────────
  if (totalScore >= 600 && years_active >= 2) {
    matched.push({
      scheme_name: 'PMEGP (Prime Minister Employment Generation Programme)',
      scheme_key: 'pmegp',
      loan_amount: 'Up to ₹25,00,000',
      how_to_apply:
        'Apply online at kviconline.gov.in or visit your nearest Khadi and Village Industries Commission (KVIC) / District Industries Centre (DIC) office.',
      eligible: true,
    });
  }

  return matched;
};

module.exports = { matchSchemes };
