import { ParsedAST } from '../engine/parser';
import { Issue } from '../types';
import { analyzeHardcodedData } from './static/hardcoded';
import { analyzeHallucinationPatterns } from './static/hallucination';
import { analyzeDeadLogic } from './static/deadLogic';
import { analyzeSideEffects } from './static/sideEffects';
import { analyzeComplexity } from './static/complexity';
import { analyzeRobustness } from './static/robustness';
import { analyzeSecurity } from './static/security';
import { analyzeExecutionAwareness } from './static/executionAwareness';
import { analyzeFakeTests } from './test/fakeTest';

export interface AnalyzerContext {
  ast: ParsedAST;
  filePath: string;
  source: string;
  isTest: boolean;
}

/**
 * Run all applicable analyzers for a single file.
 * Test files get the test analyzer; source files get the static analyzers.
 */
export function runAnalyzers(ctx: AnalyzerContext): Issue[] {
  const issues: Issue[] = [];

  // Always run static analyzers (source + test files both benefit)
  issues.push(...analyzeHardcodedData(ctx.ast, ctx.filePath, ctx.source));
  issues.push(...analyzeHallucinationPatterns(ctx.ast, ctx.filePath, ctx.source));
  issues.push(...analyzeDeadLogic(ctx.ast, ctx.filePath, ctx.source));
  issues.push(...analyzeSideEffects(ctx.ast, ctx.filePath, ctx.source));
  issues.push(...analyzeComplexity(ctx.ast, ctx.filePath, ctx.source));
  issues.push(...analyzeRobustness(ctx.ast, ctx.filePath, ctx.source));
  issues.push(...analyzeSecurity(ctx.ast, ctx.filePath, ctx.source));
  issues.push(...analyzeExecutionAwareness(ctx.ast, ctx.filePath, ctx.source));

  // Run test-specific analyzers on test files
  if (ctx.isTest) {
    issues.push(...analyzeFakeTests(ctx.ast, ctx.filePath, ctx.source));
  }

  // Sort by line number for readable output
  return issues.sort((a, b) => a.line - b.line);
}
