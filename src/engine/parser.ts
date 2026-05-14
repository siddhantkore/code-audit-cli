import { parse, ParserOptions } from '@babel/parser';
import * as t from '@babel/types';

export type ParsedAST = t.File;

const COMMON_PLUGINS: NonNullable<ParserOptions['plugins']> = [
  'asyncGenerators',
  'bigInt',
  'classPrivateMethods',
  'classPrivateProperties',
  'classProperties',
  'classStaticBlock',
  'decimal',
  'decorators-legacy',
  'doExpressions',
  'dynamicImport',
  'exportDefaultFrom',
  'exportNamespaceFrom',
  'functionBind',
  'functionSent',
  'importAssertions',
  'importMeta',
  'logicalAssignment',
  'moduleStringNames',
  'nullishCoalescingOperator',
  'numericSeparator',
  'objectRestSpread',
  'optionalCatchBinding',
  'optionalChaining',
  'partialApplication',
  'placeholders',
  'privateIn',
  'throwExpressions',
  'topLevelAwait',
];

/**
 * Parse a source string into a Babel AST.
 * Supports .js, .jsx, .ts, .tsx, .mjs, .cjs
 */
export function parseSource(source: string, filePath: string): ParsedAST | null {
  const isTS = /\.[cm]?tsx?$/.test(filePath);
  const isJSX = /\.[jt]sx$/.test(filePath);

  const plugins: NonNullable<ParserOptions['plugins']> = [...COMMON_PLUGINS];

  if (isTS) {
    plugins.push('typescript');
  } else {
    plugins.push('flow');
  }

  if (isJSX) {
    plugins.push('jsx');
  }

  try {
    return parse(source, {
      sourceType: 'module',
      allowImportExportEverywhere: true,
      allowReturnOutsideFunction: true,
      allowUndeclaredExports: true,
      errorRecovery: true,
      plugins,
    });
  } catch {
    // Try again as script
    try {
      return parse(source, {
        sourceType: 'script',
        allowReturnOutsideFunction: true,
        errorRecovery: true,
        plugins,
      });
    } catch {
      return null;
    }
  }
}

/** Extract a code snippet from source lines around a given line number */
export function getSnippet(source: string, line: number, context = 3): string {
  const lines = source.split('\n');
  const start = Math.max(0, line - 1 - context);
  const end = Math.min(lines.length, line + context);
  return lines.slice(start, end).join('\n').trim();
}
