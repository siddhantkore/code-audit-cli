/**
 * CLI option resolution.
 *
 * Kept separate from the command wiring so the rules below are unit-tested:
 * this logic previously lived inline in the action handler and silently dropped
 * `--output all`, which produced a run that wrote no report files at all.
 */

export const FILE_FORMATS = ['json', 'html', 'sarif', 'markdown', 'fix-prompt'] as const;
export const OUTPUT_FORMATS = ['cli', ...FILE_FORMATS] as const;

export type OutputFormat = (typeof OUTPUT_FORMATS)[number];
export type CLIMode = 'summary' | 'concise' | 'full';

export interface RawOutputOptions {
  output?: string;
  all?: boolean;
  json?: boolean;
  html?: boolean;
  markdown?: boolean;
  sarif?: boolean;
  fixPrompt?: boolean;
  verbose?: boolean;
}

export interface ResolvedOutput {
  /** File formats to write, in a stable order and de-duplicated. */
  formats: OutputFormat[];
  /** Whether a console report is rendered. */
  showCLI: boolean;
  /** How much the console report prints. */
  mode: CLIMode;
  /** Formats the user asked for that do not exist. */
  unknown: string[];
}

const ALIASES: Record<string, OutputFormat> = {
  cli: 'cli',
  console: 'cli',
  terminal: 'cli',
  json: 'json',
  html: 'html',
  sarif: 'sarif',
  md: 'markdown',
  markdown: 'markdown',
  'fix-prompt': 'fix-prompt',
  fixprompt: 'fix-prompt',
  prompt: 'fix-prompt',
};

export function resolveOutput(opts: RawOutputOptions): ResolvedOutput {
  const requested: string[] = [];
  const unknown: string[] = [];
  let wantsAll = Boolean(opts.all);

  if (opts.json) requested.push('json');
  if (opts.html) requested.push('html');
  if (opts.sarif) requested.push('sarif');
  if (opts.markdown) requested.push('markdown');
  if (opts.fixPrompt) requested.push('fix-prompt');

  for (const raw of (opts.output ?? '').split(',')) {
    const token = raw.trim().toLowerCase();
    if (!token) continue;
    if (token === 'all') {
      wantsAll = true;
      continue;
    }
    const format = ALIASES[token];
    if (format) requested.push(format);
    else unknown.push(token);
  }

  let formats: OutputFormat[];
  if (wantsAll) {
    formats = ['cli', ...FILE_FORMATS];
  } else if (requested.length > 0) {
    formats = OUTPUT_FORMATS.filter((format) => requested.includes(format));
  } else {
    formats = ['cli'];
  }

  // `--json` on its own means "give me the file, not a wall of terminal text",
  // while `--all` still prints a short console summary.
  const showCLI = formats.includes('cli');
  const mode: CLIMode = wantsAll ? 'summary' : opts.verbose ? 'full' : 'concise';

  return { formats, showCLI, mode, unknown };
}

export interface NumericOptionResult {
  value?: number;
  error?: string;
}

/** Parse an optional integer CLI option with an inclusive range check. */
export function parseIntegerOption(
  raw: string | undefined,
  name: string,
  { min = 0, max = Number.MAX_SAFE_INTEGER }: { min?: number; max?: number } = {}
): NumericOptionResult {
  if (raw === undefined || raw === '') return {};

  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    const range =
      max === Number.MAX_SAFE_INTEGER ? `an integer >= ${min}` : `an integer ${min}-${max}`;
    return { error: `${name} must be ${range}` };
  }
  return { value };
}
