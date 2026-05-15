#!/usr/bin/env node

import { Command } from 'commander';
import chalk from 'chalk';
import * as path from 'path';
import * as fs from 'fs';
import { audit } from '../index';
import { renderCLI } from '../reporters/cli-reporter';
import { writeJSONReport } from '../reporters/json-reporter';
import { writeHTMLReport } from '../reporters/html-reporter';
import { writeSARIFReport } from '../reporters/sarif-reporter';
import { writeMarkdownReport } from '../reporters/markdown-reporter';
import { writeFixPromptReport } from '../reporters/fix-prompt-reporter';
import { computeExitCode, parseRisk } from './exitPolicy';

const packageJson = JSON.parse(fs.readFileSync(path.join(__dirname, '../../package.json'), 'utf-8'));
const version = packageJson.version;

const program = new Command();

program
  .name('code-audit')
  .description(
    chalk.bold('code-audit') +
    ' — Static audit tool for AI-generated code.\n' +
    '  Detects hardcoded data, hallucinations, weak tests, and fragile logic.',
  )
  .version(version, '-v, --version');

// ─── scan command ─────────────────────────────────────────────────────────────

program
  .command('scan [path]', { isDefault: true })
  .description('Scan a directory or file and generate a trust report')
  .option(
    '-o, --output <formats>',
    'Output formats: cli, json, html, sarif, markdown, fix-prompt, all  (comma-separated)',
    'cli',
  )
  .option(
    '-d, --output-dir <dir>',
    'Directory to write json/html/sarif/markdown/fix-prompt reports into',
    './audit-reports',
  )
  .option(
    '--ignore <dirs>',
    'Comma-separated directory names to ignore (in addition to defaults)',
    '',
  )
  .option(
    '--ignore-rules <rules>',
    'Comma-separated issue types to suppress for this run',
    '',
  )
  .option(
    '--config <file>',
    'Path to code-audit.config.json',
    '',
  )
  .option(
    '--top <count>',
    'Show only the top N ranked issues in CLI issue details',
    '',
  )
  .option('--verbose', 'Show full CLI details, groups, hotspots, and recommendations')
  .option(
    '--fail-on <risk>',
    'CI gate: fail when risk is at or above low, medium, or high',
    '',
  )
  .option(
    '--max-issues <count>',
    'CI gate: fail when total active issues are greater than count',
    '',
  )
  .option(
    '--min-score <score>',
    'CI gate: fail when trust score is below score',
    '',
  )
  .option('--no-color', 'Disable color output')
  .option('--json', 'Shorthand for --output json')
  .option('--html', 'Shorthand for --output html')
  .option('--markdown', 'Shorthand for --output markdown')
  .option('--fix-prompt', 'Shorthand for --output fix-prompt')
  .option('--all', 'Shorthand for --output all')
  .action(async (scanPath: string | undefined, opts) => {
    const targetPath = scanPath
      ? path.resolve(scanPath)
      : process.cwd();

    // Validate path
    if (!fs.existsSync(targetPath)) {
      console.error(chalk.red(`\n  ✗ Path not found: ${targetPath}\n`));
      process.exit(1);
    }

    // Resolve output formats
    let outputFormats: string[];
    if (opts.all)  outputFormats = ['cli', 'json', 'html', 'sarif', 'markdown', 'fix-prompt'];
    else if (opts.json) outputFormats = ['json'];
    else if (opts.html) outputFormats = ['html'];
    else if (opts.markdown) outputFormats = ['markdown'];
    else if (opts.fixPrompt) outputFormats = ['fix-prompt'];
    else {
      outputFormats = (opts.output as string)
        .split(',')
        .map((f: string) => f.trim().toLowerCase())
        .filter(Boolean);
    }

    // Always include CLI unless explicitly suppressed
    if (!outputFormats.includes('cli') &&
        !outputFormats.includes('json') &&
        !outputFormats.includes('html') &&
        !outputFormats.includes('sarif') &&
        !outputFormats.includes('markdown') &&
        !outputFormats.includes('fix-prompt')) {
      outputFormats = ['cli'];
    }

    // If only machine-readable formats are requested, skip the full CLI report
    const showCLI = outputFormats.includes('cli') ||
                    outputFormats.includes('all') ||
                    (!outputFormats.includes('json') && !outputFormats.includes('html') && !outputFormats.includes('sarif') &&
                     !outputFormats.includes('markdown') && !outputFormats.includes('fix-prompt'));

    const ignoreList = opts.ignore
      ? (opts.ignore as string).split(',').map((s: string) => s.trim()).filter(Boolean)
      : [];
    const ignoreRules = opts.ignoreRules
      ? (opts.ignoreRules as string).split(',').map((s: string) => s.trim()).filter(Boolean)
      : [];
    const top = opts.top === ''
      ? undefined
      : Number.parseInt(opts.top as string, 10);
    if (top !== undefined && (!Number.isInteger(top) || top < 0)) {
      console.error(chalk.red(`\n  ✗ --top must be a non-negative integer\n`));
      process.exit(1);
    }

    const failOn = opts.failOn === ''
      ? undefined
      : parseRisk(opts.failOn as string);
    if (opts.failOn !== '' && !failOn) {
      console.error(chalk.red(`\n  ✗ --fail-on must be one of: low, medium, high\n`));
      process.exit(1);
    }

    const maxIssues = opts.maxIssues === ''
      ? undefined
      : Number.parseInt(opts.maxIssues as string, 10);
    if (maxIssues !== undefined && (!Number.isInteger(maxIssues) || maxIssues < 0)) {
      console.error(chalk.red(`\n  ✗ --max-issues must be a non-negative integer\n`));
      process.exit(1);
    }

    const minScore = opts.minScore === ''
      ? undefined
      : Number.parseInt(opts.minScore as string, 10);
    if (minScore !== undefined && (!Number.isInteger(minScore) || minScore < 0 || minScore > 100)) {
      console.error(chalk.red(`\n  ✗ --min-score must be an integer from 0 to 100\n`));
      process.exit(1);
    }

    console.log(chalk.gray(`\n  Scanning ${chalk.white(targetPath)} …`));

    let result;
    try {
      result = await audit({
        path: targetPath,
        ignore: ignoreList,
        ignoreRules,
        configPath: opts.config || undefined,
      });
    } catch (err: any) {
      console.error(chalk.red(`\n  ✗ Scan failed: ${err.message}\n`));
      process.exit(1);
    }

    // ── Output ─────────────────────────────────────────────────
    if (showCLI || outputFormats.includes('cli') || outputFormats.includes('all')) {
      renderCLI(result, {
        top,
        mode: opts.all || outputFormats.includes('all')
          ? 'summary'
          : opts.verbose
            ? 'full'
            : 'concise',
      });
    }

    const outputDir = path.resolve(opts.outputDir as string);

    if (outputFormats.includes('json') || outputFormats.includes('all')) {
      const jsonPath = writeJSONReport(result, outputDir);
      console.log(chalk.green(`  ✓ JSON report written to: `) + chalk.cyan(jsonPath));
    }

    if (outputFormats.includes('html') || outputFormats.includes('all')) {
      const htmlPath = writeHTMLReport(result, outputDir);
      console.log(chalk.green(`  ✓ HTML report written to: `) + chalk.cyan(htmlPath));
      console.log(chalk.gray(`    Open in browser: `) + chalk.white(`file://${htmlPath}`));
    }

    if (outputFormats.includes('sarif') || outputFormats.includes('all')) {
      const sarifPath = writeSARIFReport(result, outputDir);
      console.log(chalk.green(`  ✓ SARIF report written to: `) + chalk.cyan(sarifPath));
    }

    if (outputFormats.includes('markdown') || outputFormats.includes('all')) {
      const markdownPath = writeMarkdownReport(result, outputDir);
      console.log(chalk.green(`  ✓ Markdown report written to: `) + chalk.cyan(markdownPath));
    }

    if (outputFormats.includes('fix-prompt') || outputFormats.includes('all')) {
      const fixPromptPath = writeFixPromptReport(result, outputDir);
      console.log(chalk.green(`  ✓ Fix prompt written to: `) + chalk.cyan(fixPromptPath));
    }

    console.log();

    process.exit(computeExitCode(result, { failOn: failOn ?? undefined, maxIssues, minScore }));
  });

// ─── info command ─────────────────────────────────────────────────────────────

program
  .command('info')
  .description('Show what code-audit checks for')
  .action(() => {
    console.log(`
${chalk.bold('code-audit — Detection Capabilities')}

${chalk.cyan('Static Analysis')}
  ${chalk.yellow('hardcoded-data')}       Functions / variables that always return literal values
  ${chalk.yellow('hallucination-pattern')} Synthetic data: user1/user2, test@example.com, sequential IDs
  ${chalk.yellow('dead-logic')}           if(true), if(false), unreachable code after return
  ${chalk.yellow('constant-condition')}   Ternaries and loops with constant boolean conditions
  ${chalk.yellow('side-effect')}          Global state mutation, window/global assignments, eval()
  ${chalk.yellow('high-complexity')}      Branch-heavy functions and deep nesting
  ${chalk.yellow('missing-error-handling')} Unhandled JSON/I/O/network/database failure paths
  ${chalk.yellow('unguarded-input')}      Function parameters used without null/type guards
  ${chalk.yellow('secret-risk')}          Hardcoded secrets and injection-prone query construction
  ${chalk.yellow('dependency-risk')}      Circular dependencies and high import fan-in
  ${chalk.yellow('duplicate-logic')}      Repeated source blocks across files

${chalk.cyan('Test Analysis')}
  ${chalk.yellow('fake-test')}            assert(true), expect(true).toBe(true)
  ${chalk.yellow('no-assertion')}         Test body with no assertion calls
  ${chalk.yellow('empty-test')}           Completely empty it()/test() blocks
  ${chalk.yellow('weak-assertion')}       expect() called with a literal value
  ${chalk.yellow('missing-test-coverage')} Exported/multi-function source files without tests

${chalk.cyan('Scoring')}
  Trust Score: 0–100 (Low Risk ≥75 · Medium Risk ≥45 · High Risk <45)
  Sub-scores: Data Integrity · Test Reliability · Logic Robustness · Side-Effect Safety

${chalk.cyan('Suppressions')}
  Inline: // code-audit-ignore-next-line
  Inline by rule: // code-audit-ignore-next-line: hardcoded-data
  CLI: --ignore-rules hardcoded-data,duplicate-logic
  Config: code-audit.config.json with ignoreRules, ignoreTypes, ignoreFiles, ignoreFingerprints
`);
  });

program.parse(process.argv);
