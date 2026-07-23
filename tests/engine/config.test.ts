import { loadAuditConfig } from '../../src/engine/config';
import { createTempProject } from '../helpers/tempProject';

describe('config loader', () => {
  /**
   * Method: verify config auto-discovery and schema normalization.
   * The loader should tolerate missing fields and expose arrays for supported suppression keys.
   */
  it('loads code-audit.config.json from the scanned project root', () => {
    const project = createTempProject();
    try {
      project.write(
        'code-audit.config.json',
        JSON.stringify({
          ignoreRules: ['duplicate-logic'],
          ignoreTypes: ['missing-test-coverage'],
          ignoreFiles: ['fixtures/*'],
          ignoreFingerprints: ['abc123'],
        })
      );

      expect(loadAuditConfig(project.root)).toEqual({
        ignoreRules: ['duplicate-logic'],
        ignoreTypes: ['missing-test-coverage'],
        ignoreFiles: ['fixtures/*'],
        ignoreFingerprints: ['abc123'],
      });
    } finally {
      project.cleanup();
    }
  });

  /**
   * Method: verify explicit config paths for CI and monorepo users.
   * This keeps behavior stable when config is stored outside the scanned directory.
   */
  it('loads an explicit config path and returns empty config for invalid JSON', () => {
    const project = createTempProject();
    try {
      const configPath = project.write(
        'config/custom.json',
        JSON.stringify({
          ignoreRules: ['hardcoded-data'],
        })
      );
      const invalidPath = project.write('config/broken.json', '{not-json');

      expect(loadAuditConfig(project.root, configPath)).toEqual({
        ignoreRules: ['hardcoded-data'],
        ignoreTypes: [],
        ignoreFiles: [],
        ignoreFingerprints: [],
      });
      expect(loadAuditConfig(project.root, invalidPath)).toEqual({});
    } finally {
      project.cleanup();
    }
  });
});
