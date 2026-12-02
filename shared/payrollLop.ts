export const LOP_CALCULATION_BASIS_LABEL =
  'Fixed Monthly Gross (Basic + HRA + Other Allowances)';

export interface LopSalaryConfigLike {
  basicSalary?: number;
  hra?: number;
  otherEarnings?: Array<{ label?: string; amount?: number }>;
}

export interface ResolvedLopSalaryBasis {
  monthlySalary: number;
  source: 'salary_config' | 'payroll_form';
  basisLabel: string;
}

export interface LopCalculationResult {
  configuredMonthlySalary: number;
  workingDaysInMonth: number;
  lopDays: number;
  dailySalaryRate: number;
  calculatedLopAmount: number;
}

export function roundCurrency2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatLopDaysLabel(lopDays: number): string {
  const safe = Number.isFinite(lopDays) ? Math.max(0, roundCurrency2(lopDays)) : 0;
  return Number.isInteger(safe) ? String(safe) : String(safe);
}

export function sumSalaryFixedEarnings(
  basicSalary?: number,
  hra?: number,
  otherEarnings?: Array<{ amount?: number }>
): number {
  const basic = Number.isFinite(Number(basicSalary)) && Number(basicSalary) > 0 ? Number(basicSalary) : 0;
  const housing = Number.isFinite(Number(hra)) && Number(hra) > 0 ? Number(hra) : 0;
  const allowances = Array.isArray(otherEarnings)
    ? otherEarnings.reduce((sum, item) => {
        const amt = Number(item?.amount ?? 0);
        return sum + (Number.isFinite(amt) && amt > 0 ? amt : 0);
      }, 0)
    : 0;
  return roundCurrency2(basic + housing + allowances);
}

/**
 * Resolves the configured monthly salary basis for Loss of Pay (LOP) calculation.
 * Consistently includes fixed monthly earnings components:
 * Basic Salary + HRA + Other Allowances (excluding variable Bonus / Incentives).
 * Uses the employee's saved Salary Configuration when present (> 0),
 * and falls back to the Monthly Payroll form's fixed earnings if no Salary Config exists.
 */
export function resolveConfiguredMonthlySalaryBasis(params: {
  salaryConfig?: LopSalaryConfigLike | null;
  fallbackBasicSalary?: number;
  fallbackHra?: number;
  fallbackOtherEarnings?: Array<{ amount?: number }>;
}): ResolvedLopSalaryBasis {
  const configTotal = params.salaryConfig
    ? sumSalaryFixedEarnings(
        params.salaryConfig.basicSalary,
        params.salaryConfig.hra,
        params.salaryConfig.otherEarnings
      )
    : 0;

  if (configTotal > 0) {
    return {
      monthlySalary: configTotal,
      source: 'salary_config',
      basisLabel: LOP_CALCULATION_BASIS_LABEL,
    };
  }

  const formTotal = sumSalaryFixedEarnings(
    params.fallbackBasicSalary,
    params.fallbackHra,
    params.fallbackOtherEarnings
  );

  return {
    monthlySalary: formTotal,
    source: 'payroll_form',
    basisLabel: LOP_CALCULATION_BASIS_LABEL,
  };
}

export function calculateLopMetrics(params: {
  configuredMonthlySalary: number;
  workingDaysInMonth: number;
  lopDays: number;
}): LopCalculationResult {
  const salary =
    Number.isFinite(params.configuredMonthlySalary) && params.configuredMonthlySalary > 0
      ? params.configuredMonthlySalary
      : 0;
  const workingDays =
    Number.isFinite(params.workingDaysInMonth) && params.workingDaysInMonth > 0
      ? params.workingDaysInMonth
      : 0;
  const lopDays =
    Number.isFinite(params.lopDays) && params.lopDays > 0 ? roundCurrency2(params.lopDays) : 0;

  if (workingDays <= 0 || salary <= 0) {
    return {
      configuredMonthlySalary: roundCurrency2(salary),
      workingDaysInMonth: workingDays,
      lopDays,
      dailySalaryRate: 0,
      calculatedLopAmount: 0,
    };
  }

  const exactDailyRate = salary / workingDays;
  const dailySalaryRate = roundCurrency2(exactDailyRate);
  const calculatedLopAmount = lopDays > 0 ? roundCurrency2(exactDailyRate * lopDays) : 0;

  return {
    configuredMonthlySalary: roundCurrency2(salary),
    workingDaysInMonth: workingDays,
    lopDays,
    dailySalaryRate,
    calculatedLopAmount,
  };
}

export function hasDuplicateLopDeductionLabel(
  deductions?: Array<{ label?: string; amount?: number }>
): boolean {
  if (!Array.isArray(deductions)) return false;
  return deductions.some((item) => {
    const label = String(item?.label || '').trim();
    const amount = Number(item?.amount ?? 0);
    if (!label || !Number.isFinite(amount) || amount <= 0) return false;
    return /\blop\b|loss\s+of\s+pay/i.test(label);
  });
}

export function validateLopInputs(params: {
  lopDays: number;
  workingDaysInMonth: number;
  finalLopAmount: number;
  deductions?: Array<{ label?: string; amount?: number }>;
}): string | null {
  const { lopDays, workingDaysInMonth, finalLopAmount, deductions } = params;

  if (!Number.isFinite(lopDays) || lopDays < 0) {
    return 'Loss of Pay (LOP) days cannot be negative.';
  }
  if (!Number.isFinite(workingDaysInMonth) || workingDaysInMonth < 0 || workingDaysInMonth > 31) {
    return 'Payroll working days must be between 0 and 31.';
  }
  if (workingDaysInMonth === 0 && lopDays > 0) {
    return 'LOP days cannot be greater than 0 when payroll working days is 0.';
  }
  if (lopDays > workingDaysInMonth) {
    return `LOP days (${lopDays}) cannot exceed payroll working days (${workingDaysInMonth}).`;
  }
  if (!Number.isFinite(finalLopAmount) || finalLopAmount < 0) {
    return 'LOP deduction amount cannot be negative.';
  }
  if (hasDuplicateLopDeductionLabel(deductions)) {
    return 'Other Deductions includes an LOP line item. Use the dedicated Loss of Pay (LOP) field to avoid duplicate deductions.';
  }
  return null;
}
