import * as fs from 'fs';
import * as path from 'path';

const SOURCE_EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs']);

const DEFAULT_IGNORE_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'coverage',
  '.next',
  '.nuxt',
  'out',
  '.cache',
  'vendor',
  'public',
  '.turbo',
  '.vercel',
]);

const TEST_PATTERN = /\.(test|spec)\.[jt]sx?$|__tests__[\\/]/;

export interface ScannedFile {
  absolutePath: string;
  relativePath: string;
  isTest: boolean;
  extension: string;
}

/**
 * Recursively walk a directory and return all JS/TS source files.
 */
export function scanDirectory(dirPath: string, extraIgnore: string[] = []): ScannedFile[] {
  const resolved = path.resolve(dirPath);

  if (!fs.existsSync(resolved)) {
    throw new Error(`Path does not exist: ${resolved}`);
  }

  const stat = fs.statSync(resolved);
  if (stat.isFile()) {
    // Single-file mode
    const ext = path.extname(resolved);
    if (!SOURCE_EXTENSIONS.has(ext)) {
      throw new Error(`File type not supported: ${ext}`);
    }
    return [
      {
        absolutePath: resolved,
        relativePath: path.basename(resolved),
        isTest: TEST_PATTERN.test(resolved),
        extension: ext,
      },
    ];
  }

  const ignoreDirs = new Set([...DEFAULT_IGNORE_DIRS, ...extraIgnore]);
  const files: ScannedFile[] = [];

  function walk(currentPath: string): void {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(currentPath, { withFileTypes: true });
    } catch {
      return; // skip unreadable directories
    }

    for (const entry of entries) {
      const fullPath = path.join(currentPath, entry.name);

      if (entry.isDirectory()) {
        if (!ignoreDirs.has(entry.name) && !entry.name.startsWith('.')) {
          walk(fullPath);
        }
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name);
        if (SOURCE_EXTENSIONS.has(ext)) {
          files.push({
            absolutePath: fullPath,
            relativePath: path.relative(resolved, fullPath),
            isTest: TEST_PATTERN.test(fullPath),
            extension: ext,
          });
        }
      }
    }
  }

  walk(resolved);

  // Sort: source files first, then test files
  return files.sort((a, b) => Number(a.isTest) - Number(b.isTest));
}

/** Count non-blank lines in a string */
export function countLines(source: string): number {
  return source.split('\n').filter((l) => l.trim().length > 0).length;
}

/** Safely read a file, returning null on error */
export function readFile(filePath: string): string | null {
  try {
    return fs.readFileSync(filePath, 'utf-8');
  } catch {
    return null;
  }
}
