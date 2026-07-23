/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.test.ts'],
  clearMocks: true,
  // Reporters and CLI option handling are covered by tests too: excluding them
  // is what let a broken `--output all` ship unnoticed.
  collectCoverageFrom: ['src/**/*.ts', '!src/cli/index.ts', '!src/types/**'],
  coverageProvider: 'v8',
  coverageDirectory: 'coverage',
};
