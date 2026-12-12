// Australian tax estimates. Simplified on purpose: confirm with an accountant.
// Rules come from config/tax.json (year-stamped, checked against ato.gov.au).

function checkInputs({ principal, years, annualReturn, yieldPct = 0, frankingPct = 0, otherIncome = 0, saleIncome = 0 }) {
  if (!Number.isFinite(principal) || principal < 0) throw new Error('Amount cannot be negative.');
  if (!Number.isFinite(years) || years <= 0) throw new Error('Number of years must be more than 0.');
  if (years > 100) throw new Error('Number of years must be 100 or fewer.');
  if (!Number.isFinite(yieldPct) || yieldPct < 0 || yieldPct > 1) throw new Error('Distribution yield must be between 0% and 100%.');
  if (!Number.isFinite(frankingPct) || frankingPct < 0 || frankingPct > 1) throw new Error('Franked share must be between 0% and 100%.');
  if (!Number.isFinite(otherIncome) || otherIncome < 0 || !Number.isFinite(saleIncome) || saleIncome < 0) throw new Error('Income cannot be negative.');
  if (!Number.isFinite(annualReturn) || annualReturn <= -1) throw new Error('Return must be greater than -100%.');
}

function medicare(income, rules) {
  const lo = rules.medicare_low_threshold, hi = rules.medicare_full_threshold;
  if (income <= lo) return 0;
  if (income < hi) return (income - lo) * 0.10;     // phase-in: 10c per $ above the low threshold
  return income * rules.medicare;
}

export function incomeTax(taxable, rules) {
  if (!(taxable > 0)) return 0;
  let tax = 0, prev = 0;
  for (const b of rules.brackets) {
    const top = b.upTo === null ? Infinity : b.upTo;
    if (taxable > prev) tax += (Math.min(taxable, top) - prev) * b.rate;
    prev = top;
  }
  return tax + medicare(taxable, rules);
}

// Income tax without the Medicare levy: the yardstick for the 30% minimum.
const bracketTax = (taxable, rules) => incomeTax(taxable, { ...rules, medicare: 0, medicare_low_threshold: Infinity, medicare_full_threshold: Infinity });

// cgtRule 'current' = 50% discount after 12 months. 'indexed' = the law from 1 July 2027: cost base
// indexation plus a 30% minimum tax on the gain (assumes all of the gain accrues after that date).
// indexedCost and value are used when the cost was built up over time; otherwise the whole cost is indexed.
export function cgtOnSale(args, rules) {
  const { cgt_marginal, cgt_min_topup } = cgtParts(args, rules);
  return cgt_marginal + cgt_min_topup;
}

function cgtParts({ gain, heldMonths, otherIncome = 0, costBase = 0, cgtRule = 'current', cpi, indexedCost, value, incomeSupport = false }, rules) {
  const none = { taxable_gain: 0, cgt_marginal: 0, cgt_min_topup: 0 };
  if (!(gain > 0)) return none;
  let taxableGain;
  if (cgtRule === 'indexed') {
    const rate = cpi ?? rules.cpi_default;
    const years = heldMonths / 12;
    taxableGain = Math.max(0, indexedCost === undefined ? gain - costBase * (Math.pow(1 + rate, years) - 1) : value - indexedCost);
  } else {
    taxableGain = heldMonths >= rules.cgt_discount_months ? gain * (1 - rules.cgt_discount) : gain;
  }
  const marginal = incomeTax(otherIncome + taxableGain, rules) - incomeTax(otherIncome, rules);
  let topup = 0;
  if (cgtRule === 'indexed' && !incomeSupport) {
    const alreadyPaid = bracketTax(otherIncome + taxableGain, rules) - bracketTax(otherIncome, rules);
    topup = Math.max(0, Math.round((rules.cgt_reform.min_rate * taxableGain - alreadyPaid) * 100) / 100);   // to the cent
  }
  return { taxable_gain: taxableGain, cgt_marginal: marginal, cgt_min_topup: topup };
}

export function afterTaxOutcome({ principal, annualReturn, years, yieldPct = 0, frankingPct = 0, otherIncome = 0, saleIncome = otherIncome, cgtRule = 'current', cpi, incomeSupport = false }, rules) {
  checkInputs({ principal, years, annualReturn, yieldPct, frankingPct, otherIncome, saleIncome });
  let value = principal, cost = principal, taxDist = 0, left = years;
  const rate = cpi ?? rules.cpi_default;
  let indexed = principal * Math.pow(1 + rate, years);     // each later purchase is indexed only from its own date
  const corp = 0.30;
  while (left > 1e-9) {
    const dt = Math.min(1, left); left -= dt;
    const dist = value * yieldPct * dt;
    const credit = dist * (corp / (1 - corp)) * frankingPct;
    const assessable = dist + credit;
    const tax = incomeTax(otherIncome + assessable, rules) - incomeTax(otherIncome, rules) - credit;   // negative = refund
    taxDist += tax;
    value = value * Math.pow(1 + annualReturn, dt) - tax;
    cost += dist - tax;
    indexed += (dist - tax) * Math.pow(1 + rate, left);      // left = years still to run when it is reinvested
  }
  const gross = principal * Math.pow(1 + annualReturn, years);
  const parts = cgtParts({ gain: value - cost, heldMonths: years * 12, otherIncome: saleIncome, costBase: cost, cgtRule, cpi, indexedCost: indexed, value, incomeSupport }, rules);
  const cgt = parts.cgt_marginal + parts.cgt_min_topup;
  return { gross, tax_on_distributions: taxDist, value, cost, indexed_cost: indexed, real_gain: parts.taxable_gain,
    cgt_marginal: parts.cgt_marginal, cgt_min_topup: parts.cgt_min_topup, cgt, net: value - cgt };
}

// Super. Money from after-tax savings (non-concessional) pays no contributions tax; money salary-sacrificed
// from pre-tax pay (preTax: true) is taxed 15% on the way in. Earnings taxed 15% while saving, 0% once drawn after 60.
export function superOutcome({ principal, annualReturn, years, preTax = false }, rules) {
  checkInputs({ principal, years, annualReturn });
  const start = preTax ? principal * (1 - rules.super_contrib_tax) : principal;
  const net = start * Math.pow(1 + annualReturn * (1 - rules.super_earnings_tax), years);
  return { gross: principal * Math.pow(1 + annualReturn, years), net };
}

// Cash distributions on a holding for one year, with franking credits. taxPayable < 0 means a refund.
export function dividendIncome({ amount, yieldPct, frankingPct = 0, otherIncome = 0 }, rules) {
  if (!Number.isFinite(amount) || amount < 0) throw new Error('Amount cannot be negative.');
  checkInputs({ principal: amount, years: 1, annualReturn: 0, yieldPct, frankingPct, otherIncome });
  const cash = amount * yieldPct;
  const credit = cash * (0.30 / 0.70) * frankingPct;
  const taxPayable = incomeTax(otherIncome + cash + credit, rules) - incomeTax(otherIncome, rules) - credit;
  return { cash, credit, taxPayable, netCash: cash - taxPayable };
}
