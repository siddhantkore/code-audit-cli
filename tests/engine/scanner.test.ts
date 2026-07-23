import * as path from 'path';
import { parseSource } from '../../src/engine/parser';
import { countLines, readFile, scanDirectory } from '../../src/engine/scanner';
import { createTempProject } from '../helpers/tempProject';

describe('scanner engine', () => {
  /**
   * Method: verify source discovery rules without relying on repository files.
   * This protects extension filtering, default ignores, custom ignores, and test-file classification.
   */
  it('discovers supported source files, ignores generated folders, and marks tests', () => {
    const project = createTempProject();
    try {
      project.write('src/index.ts', 'export const ok = true;\n');
      project.write('src/index.test.ts', 'test("ok", () => expect(true).toBe(true));\n');
      project.write('src/ignore.md', '# ignored\n');
      project.write('node_modules/pkg/index.js', 'module.exports = {};\n');
      project.write('fixtures/mock.ts', 'export const mock = true;\n');

      const files = scanDirectory(project.root, ['fixtures']);
      const relativePaths = files.map((file) => file.relativePath).sort();

      expect(relativePaths).toEqual(['src/index.test.ts', 'src/index.ts'].sort());
      expect(files.find((file) => file.relativePath === 'src/index.test.ts')?.isTest).toBe(true);
      expect(files.find((file) => file.relativePath === 'src/index.ts')?.isTest).toBe(false);
    } finally {
      project.cleanup();
    }
  });

  /**
   * Method: verify single-file scanning because CLI users can scan an individual file.
   * This catches regressions in path resolution and unsupported extension handling.
   */
  it('supports single-file scans and rejects unsupported files', () => {
    const project = createTempProject();
    try {
      const sourcePath = project.write('service.js', 'module.exports = 1;\n');
      const unsupportedPath = project.write('notes.txt', 'not source\n');

      expect(scanDirectory(sourcePath)).toEqual([
        {
          absolutePath: path.resolve(sourcePath),
          relativePath: 'service.js',
          isTest: false,
          extension: '.js',
        },
      ]);
      expect(() => scanDirectory(unsupportedPath)).toThrow('File type not supported');
    } finally {
      project.cleanup();
    }
  });

  /**
   * Method: verify small scanner helpers used by the audit orchestrator.
   * These helpers should be predictable and safe on missing files.
   */
  it('counts non-blank lines and safely reads files', () => {
    const project = createTempProject();
    try {
      const sourcePath = project.write('src/file.ts', '\nconst a = 1;\n\nconst b = 2;\n');

      expect(countLines('\nconst a = 1;\n\nconst b = 2;\n')).toBe(2);
      expect(readFile(sourcePath)).toContain('const a = 1');
      expect(readFile(path.join(project.root, 'missing.ts'))).toBeNull();
    } finally {
      project.cleanup();
    }
  });

  /**
   * Method: verify parser fallback behavior for script-style files and invalid syntax.
   * This keeps scanner-adjacent parsing behavior predictable for CommonJS projects and broken files.
   */
  it('parses script-style source and returns null for unrecoverable syntax', () => {
    expect(parseSource('return 1;', 'script.cjs')).not.toBeNull();
    expect(parseSource('function broken( {', 'broken.js')).toBeNull();
  });
});
