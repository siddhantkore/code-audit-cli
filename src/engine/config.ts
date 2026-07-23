import * as fs from 'fs';
import * as path from 'path';
import { IssueType } from '../types';

export interface AuditConfig {
  ignoreRules?: string[];
  ignoreTypes?: IssueType[];
  ignoreFiles?: string[];
  ignoreFingerprints?: string[];
}

const CONFIG_NAMES = ['code-audit.config.json', '.code-audit.json'];

export function loadAuditConfig(projectPath: string, configPath?: string): AuditConfig {
  const candidates = configPath
    ? [path.resolve(configPath)]
    : CONFIG_NAMES.map((name) => path.join(projectPath, name));

  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;

    try {
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf-8'));
      return {
        ignoreRules: Array.isArray(parsed.ignoreRules) ? parsed.ignoreRules : [],
        ignoreTypes: Array.isArray(parsed.ignoreTypes) ? parsed.ignoreTypes : [],
        ignoreFiles: Array.isArray(parsed.ignoreFiles) ? parsed.ignoreFiles : [],
        ignoreFingerprints: Array.isArray(parsed.ignoreFingerprints)
          ? parsed.ignoreFingerprints
          : [],
      };
    } catch {
      return {};
    }
  }

  return {};
}
