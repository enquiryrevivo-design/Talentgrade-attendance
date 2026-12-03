import React from 'react';
import { ArrowUpRight, Award, Calendar, Download, History, TrendingUp } from 'lucide-react';
import { SalaryHistoryRecord } from '../types/hr';
import { exportToCsv, formatMoney } from '../lib/hrService';
import { CompanyBadge } from './CompanyBadge';

interface SalaryHistoryPanelProps {
  records: SalaryHistoryRecord[];
  loading?: boolean;
  allowExport?: boolean;
  emptyMessage?: string;
  title?: string;
  subtitle?: string;
}

export function SalaryHistoryPanel({
  records,
  loading = false,
  allowExport = false,
  emptyMessage = 'No salary revisions or promotion salary changes have been activated yet.',
  title = 'Compensation & Salary History',
  subtitle = 'Chronological record of approved and activated salary revisions and promotions',
}: SalaryHistoryPanelProps) {
  const handleExportCsv = () => {
    if (records.length === 0) return;
    const headers = [
      'Employee Code',
      'Employee Name',
      'Company',
      'Type',
      'Effective Date',
      'Currency',
      'Previous Salary',
      'Revised Salary',
      'Increment Amount',
      'Increment %',
      'Previous Designation',
      'New Designation',
      'Previous Department',
      'New Department',
      'Reason',
      'Approved By',
      'Request Ref',
    ];
    const rows = records.map((r) => [
      r.employeeCode,
      r.employeeName,
      r.companyId,
      r.requestType === 'promotion' ? 'Promotion' : 'Salary Increment',
      r.effectiveDate,
      r.currency,
      r.previousSalary,
      r.revisedSalary,
      r.incrementAmount,
      `${r.incrementPercentage}%`,
      r.previousDesignation,
      r.newDesignation,
      r.previousDepartment,
      r.newDepartment,
      r.reason,
      r.approvedByName,
      r.requestId,
    ]);
    exportToCsv(`salary-history-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  if (loading) {
    return (
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-20 rounded-xl tg-shimmer" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100 flex items-center gap-2">
            <History className="w-4 h-4 text-[#B5121B]" />
            {title}
          </h3>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">{subtitle}</p>
        </div>
        {allowExport && records.length > 0 && (
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[36px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        )}
      </div>

      {records.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-200 dark:border-zinc-800 p-6 text-center space-y-1.5">
          <TrendingUp className="w-6 h-6 text-zinc-300 dark:text-zinc-700 mx-auto" />
          <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">No revision history yet</p>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{emptyMessage}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Chronological Timeline Cards */}
          <div className="relative pl-4 border-l-2 border-zinc-200 dark:border-zinc-800 space-y-3">
            {records.map((rec) => {
              const isPromo = rec.requestType === 'promotion';
              const isPositive = rec.incrementAmount >= 0;
              return (
                <div
                  key={rec.id}
                  className="relative bg-zinc-50/70 dark:bg-zinc-950/70 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-2.5"
                >
                  <span
                    className={`absolute -left-[21px] top-5 w-2.5 h-2.5 rounded-full ring-4 ring-white dark:ring-zinc-900 ${
                      isPromo ? 'bg-[#B5121B]' : 'bg-emerald-600'
                    }`}
                  />

                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide ${
                          isPromo
                            ? 'bg-red-50 text-[#B5121B] dark:bg-red-950/40 dark:text-red-300'
                            : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                        }`}
                      >
                        {isPromo ? <Award className="w-3 h-3" /> : <TrendingUp className="w-3 h-3" />}
                        {isPromo ? 'Promotion & Revision' : 'Salary Revision'}
                      </span>
                      <CompanyBadge companyId={rec.companyId} />
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                        <Calendar className="w-3 h-3" />
                        Effective {rec.effectiveDate}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-zinc-400">Ref: {rec.requestId}</span>
                  </div>

                  <div className="grid sm:grid-cols-3 gap-3 text-xs">
                    <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-lg p-2.5">
                      <div className="text-[10px] text-zinc-500 uppercase">Previous Salary</div>
                      <div className="font-mono font-semibold text-zinc-700 dark:text-zinc-300 mt-0.5">
                        {formatMoney(rec.previousSalary, rec.currency)}
                      </div>
                    </div>
                    <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-lg p-2.5">
                      <div className="text-[10px] text-zinc-500 uppercase">Revised Salary</div>
                      <div className="font-mono font-bold text-zinc-950 dark:text-zinc-100 mt-0.5">
                        {formatMoney(rec.revisedSalary, rec.currency)}
                      </div>
                    </div>
                    <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-lg p-2.5">
                      <div className="text-[10px] text-zinc-500 uppercase">Increment</div>
                      <div
                        className={`font-mono font-semibold mt-0.5 inline-flex items-center gap-1 ${
                          isPositive
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-[#B5121B] dark:text-red-400'
                        }`}
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        {isPositive ? '+' : ''}
                        {formatMoney(rec.incrementAmount, rec.currency)} ({isPositive ? '+' : ''}
                        {rec.incrementPercentage}%)
                      </div>
                    </div>
                  </div>

                  {(rec.previousDesignation !== rec.newDesignation ||
                    rec.previousDepartment !== rec.newDepartment) && (
                    <div className="text-[11px] text-zinc-700 dark:text-zinc-300 bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-lg px-3 py-2 flex flex-wrap gap-x-4 gap-y-1">
                      <span>
                        Role:{' '}
                        <span className="text-zinc-500">{rec.previousDesignation}</span>
                        {' -> '}
                        <span className="font-semibold text-zinc-950 dark:text-zinc-100">
                          {rec.newDesignation}
                        </span>
                      </span>
                      <span>
                        Dept:{' '}
                        <span className="text-zinc-500">{rec.previousDepartment}</span>
                        {' -> '}
                        <span className="font-semibold text-zinc-950 dark:text-zinc-100">
                          {rec.newDepartment}
                        </span>
                      </span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400 pt-0.5">
                    <span>
                      Reason: <span className="text-zinc-800 dark:text-zinc-200">{rec.reason}</span>
                    </span>
                    <span>Approved by {rec.approvedByName}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
