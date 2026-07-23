import { AuditResult, Risk } from '../types';

export interface ExitPolicyOptions {
  failOn?: Risk;
  maxIssues?: number;
  minScore?: number;
}

const RISK_ORDER: Record<Risk, number> = {
  low: 1,
  medium: 2,
  high: 3,
};

function riskExitCode(risk: Risk): number {
  if (risk === 'high') return 2;
  if (risk === 'medium') return 1;
  return 0;
}

function failsRiskThreshold(actual: Risk, threshold: Risk): boolean {
  return RISK_ORDER[actual] >= RISK_ORDER[threshold];
}

export function computeExitCode(result: AuditResult, options: ExitPolicyOptions = {}): number {
  const hasCustomPolicy =
    options.failOn !== undefined ||
    options.maxIssues !== undefined ||
    options.minScore !== undefined;

  if (!hasCustomPolicy) return riskExitCode(result.risk);

  let exitCode = 0;

  if (options.failOn !== undefined && failsRiskThreshold(result.risk, options.failOn)) {
    exitCode = Math.max(exitCode, riskExitCode(result.risk) || 1);
  }

  if (options.maxIssues !== undefined && result.summary.totalIssues > options.maxIssues) {
    exitCode = Math.max(exitCode, 1);
  }

  if (options.minScore !== undefined && result.score < options.minScore) {
    exitCode = Math.max(exitCode, result.risk === 'high' ? 2 : 1);
  }

  return exitCode;
}

export function parseRisk(value: string): Risk | null {
  const normalized = value.toLowerCase();
  if (normalized === 'low' || normalized === 'medium' || normalized === 'high') return normalized;
  return null;
}
