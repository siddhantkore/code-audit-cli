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
import { parseIntegerOption, resolveOutput } from './options';

const packageJson = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../package.json'), 'utf-8')
);
const version = packageJson.version;

const program = new Command();

program
  .name('code-audit')
  .description(
    chalk.bold('code-audit') +
      ' — Static audit tool for AI-generated code.\n' +
      '  Detects hardcoded data, hallucinations, weak tests, and fragile logic.'
  )
  .version(version, '-v, --version');

// ─── scan command ─────────────────────────────────────────────────────────────

program
  .command('scan [path]', { isDefault: true })
  .description('Scan a directory or file and generate a trust report')
  .option(
    '-o, --output <formats>',
    'Output formats: cli, json, html, sarif, markdown, fix-prompt, all  (comma-separated)',
    'cli'
  )
  .option(
    '-d, --output-dir <dir>',
    'Directory to write json/html/sarif/markdown/fix-prompt reports into',
    './audit-reports'
  )
  .option(
    '--ignore <dirs>',
    'Comma-separated directory names to ignore (in addition to defaults)',
    ''
  )
  .option('--ignore-rules <rules>', 'Comma-separated issue types to suppress for this run', '')
  .option('--config <file>', 'Path to code-audit.config.json', '')
  .option('--top <count>', 'Show only the top N ranked issues in CLI issue details', '')
  .option('--verbose', 'Show full CLI details, groups, hotspots, and recommendations')
  .option('--fail-on <risk>', 'CI gate: fail when risk is at or above low, medium, or high', '')
  .option(
    '--max-issues <count>',
    'CI gate: fail when total active issues are greater than count',
    ''
  )
  .option('--min-score <score>', 'CI gate: fail when trust score is below score', '')
  .option('--strict', 'Report every finding without file-role calibration')
  .option('--no-color', 'Disable color output')
  .option('--json', 'Shorthand for --output json')
  .option('--html', 'Shorthand for --output html')
  .option('--sarif', 'Shorthand for --output sarif')
  .option('--markdown', 'Shorthand for --output markdown')
  .option('--fix-prompt', 'Shorthand for --output fix-prompt')
  .option('--all', 'Shorthand for --output all')
  .action(async (scanPath: string | undefined, opts) => {
    if (opts.color === false) chalk.level = 0;

    const targetPath = scanPath ? path.resolve(scanPath) : process.cwd();

    const fail = (message: string): void => {
      console.error(chalk.red(`\n  ✗ ${message}\n`));
      process.exitCode = 1;
    };

    if (!fs.existsSync(targetPath)) {
      fail(`Path not found: ${targetPath}`);
      return;
    }

    const output = resolveOutput(opts);
    if (output.unknown.length > 0) {
      fail(
        `Unknown output format(s): ${output.unknown.join(', ')}. ` +
          `Valid formats: cli, json, html, sarif, markdown, fix-prompt, all`
      );
      return;
    }

    const splitList = (value: string | undefined): string[] =>
      (value ?? '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);

    const ignoreList = splitList(opts.ignore);
    const ignoreRules = splitList(opts.ignoreRules);

    const top = parseIntegerOption(opts.top, '--top');
    const maxIssues = parseIntegerOption(opts.maxIssues, '--max-issues');
    const minScore = parseIntegerOption(opts.minScore, '--min-score', { max: 100 });
    const numericError = top.error ?? maxIssues.error ?? minScore.error;
    if (numericError) {
      fail(numericError);
      return;
    }

    const failOn = opts.failOn === '' ? undefined : parseRisk(opts.failOn as string);
    if (opts.failOn !== '' && !failOn) {
      fail('--fail-on must be one of: low, medium, high');
      return;
    }

    console.log(chalk.gray(`\n  Scanning ${chalk.white(targetPath)} …`));

    let result;
    try {
      result = await audit({
        path: targetPath,
        ignore: ignoreList,
        ignoreRules,
        configPath: opts.config || undefined,
        strict: Boolean(opts.strict),
      });
    } catch (err: any) {
      fail(`Scan failed: ${err.message}`);
      return;
    }

    // ── Output ─────────────────────────────────────────────────
    if (output.showCLI) {
      renderCLI(result, { top: top.value, mode: output.mode });
    }

    const outputDir = path.resolve(opts.outputDir as string);

    if (output.formats.includes('json')) {
      const jsonPath = writeJSONReport(result, outputDir);
      console.log(chalk.green(`  ✓ JSON report written to: `) + chalk.cyan(jsonPath));
    }

    if (output.formats.includes('html')) {
      const htmlPath = writeHTMLReport(result, outputDir);
      console.log(chalk.green(`  ✓ HTML report written to: `) + chalk.cyan(htmlPath));
      console.log(chalk.gray(`    Open in browser: `) + chalk.white(`file://${htmlPath}`));
    }

    if (output.formats.includes('sarif')) {
      const sarifPath = writeSARIFReport(result, outputDir);
      console.log(chalk.green(`  ✓ SARIF report written to: `) + chalk.cyan(sarifPath));
    }

    if (output.formats.includes('markdown')) {
      const markdownPath = writeMarkdownReport(result, outputDir);
      console.log(chalk.green(`  ✓ Markdown report written to: `) + chalk.cyan(markdownPath));
    }

    if (output.formats.includes('fix-prompt')) {
      const fixPromptPath = writeFixPromptReport(result, outputDir);
      console.log(chalk.green(`  ✓ Fix prompt written to: `) + chalk.cyan(fixPromptPath));
    }

    for (const note of result.notes) {
      console.log(chalk.yellow(`  ! ${note}`));
    }

    console.log();

    // Set the exit code instead of calling process.exit(): an immediate exit
    // truncates piped or redirected stdout, which is exactly how CI reads this.
    process.exitCode = computeExitCode(result, {
      failOn: failOn ?? undefined,
      maxIssues: maxIssues.value,
      minScore: minScore.value,
    });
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

${chalk.cyan('Calibration')}
  Every finding carries a rule id such as ${chalk.yellow('side-effect/console-call')}.
  Findings that are expected for a file's role are reported as calibrated away:
  console output in CLI/logger/script files, sample data in fixtures and tests,
  and structural findings in generated or declaration files.
  Use ${chalk.yellow('--strict')} to report everything without calibration.

${chalk.cyan('Suppressions')}
  Inline: // code-audit-ignore-next-line
  Inline by rule: // code-audit-ignore-next-line: hardcoded-data
  Inline by rule id: // code-audit-ignore-next-line: side-effect/console-call
  CLI: --ignore-rules hardcoded-data,duplicate-logic
  Config: code-audit.config.json with ignoreRules, ignoreTypes, ignoreFiles, ignoreFingerprints
`);
  });

program.parse(process.argv);
