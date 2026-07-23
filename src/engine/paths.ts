import * as path from 'path';

/**
 * Convert an absolute file path into a project-relative POSIX path.
 *
 * A plain `file.replace(projectPath, '')` is not safe: it removes the first
 * occurrence of the project path anywhere in the string, and it leaves
 * platform-specific separators behind. Reports, fingerprints, suppression
 * globs, and SARIF locations all depend on this being stable.
 */
export function toRelative(projectPath: string, file: string): string {
  if (!file) return '';

  let relative: string;
  try {
    relative = path.relative(projectPath, file);
  } catch {
    relative = file;
  }

  // Outside the project (or unrelated path): fall back to the original value
  // rather than emitting a chain of `../` segments.
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    relative = path.isAbsolute(file) ? path.basename(file) : file;
  }

  return toPosix(relative);
}

/** Normalise separators so reports look identical on every platform. */
export function toPosix(value: string): string {
  return value.split(path.sep).join('/').replace(/\\/g, '/');
}
