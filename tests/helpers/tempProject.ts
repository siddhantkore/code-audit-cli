import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

export interface TempProject {
  root: string;
  write(relativePath: string, contents: string): string;
  cleanup(): void;
}

/**
 * Creates an isolated temporary project tree for scanner and integration tests.
 * Tests use this helper so they do not depend on repository-local fixtures.
 */
export function createTempProject(prefix = 'code-audit-test-'): TempProject {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));

  return {
    root,
    write(relativePath: string, contents: string): string {
      const filePath = path.join(root, relativePath);
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, contents, 'utf-8');
      return filePath;
    },
    cleanup(): void {
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}
