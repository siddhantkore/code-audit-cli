import { parseIntegerOption, resolveOutput } from '../../src/cli/options';

describe('CLI output resolution', () => {
  /**
   * Method: resolve `--output all` and `--all` the way the command wires them.
   * This protects the documented "write every report" mode, which previously
   * fell through to a CLI-only run and silently produced no files.
   */
  it('expands all into every report format', () => {
    for (const opts of [{ output: 'all' }, { all: true }, { output: 'cli,all' }]) {
      const resolved = resolveOutput(opts);

      expect(resolved.formats).toEqual(['cli', 'json', 'html', 'sarif', 'markdown', 'fix-prompt']);
      expect(resolved.showCLI).toBe(true);
      expect(resolved.mode).toBe('summary');
      expect(resolved.unknown).toEqual([]);
    }
  });

  /**
   * Method: combine shorthand flags and a comma list.
   * This protects users who ask for several formats at once from losing all
   * but the first one.
   */
  it('combines shorthand flags with --output values and de-duplicates', () => {
    const resolved = resolveOutput({ json: true, html: true, output: 'json,md' });

    expect(resolved.formats).toEqual(['json', 'html', 'markdown']);
    expect(resolved.showCLI).toBe(false);
    expect(resolved.mode).toBe('concise');
  });

  /**
   * Method: request a format that does not exist.
   * This protects against typos being silently ignored.
   */
  it('reports unknown formats instead of ignoring them', () => {
    const resolved = resolveOutput({ output: 'json,pdf,xml' });

    expect(resolved.formats).toEqual(['json']);
    expect(resolved.unknown).toEqual(['pdf', 'xml']);
  });

  /**
   * Method: resolve with no output options and with --verbose.
   * This protects the default terminal experience and the opt-in detail mode.
   */
  it('defaults to a concise CLI report and honours --verbose', () => {
    expect(resolveOutput({})).toEqual(
      expect.objectContaining({ formats: ['cli'], showCLI: true, mode: 'concise' })
    );
    expect(resolveOutput({ verbose: true }).mode).toBe('full');
  });
});

describe('CLI numeric options', () => {
  /**
   * Method: parse valid, empty, and invalid numeric options.
   * This protects CI gates from accepting nonsense values such as `--top abc`.
   */
  it('parses integers and rejects out-of-range or non-numeric values', () => {
    expect(parseIntegerOption('5', '--top')).toEqual({ value: 5 });
    expect(parseIntegerOption('', '--top')).toEqual({});
    expect(parseIntegerOption(undefined, '--top')).toEqual({});
    expect(parseIntegerOption('-1', '--top').error).toContain('--top');
    expect(parseIntegerOption('abc', '--max-issues').error).toContain('--max-issues');
    expect(parseIntegerOption('101', '--min-score', { max: 100 }).error).toContain('0-100');
    expect(parseIntegerOption('2.5', '--top').error).toBeDefined();
  });
});
