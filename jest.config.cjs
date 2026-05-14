/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.test.ts'],
  clearMocks: true,
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/cli/**',
    '!src/reporters/**',
    '!src/types/**',
  ],
  coverageProvider: 'v8',
  coverageDirectory: 'coverage',
};
