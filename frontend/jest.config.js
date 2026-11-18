const nextJest = require('next/jest');
const createJestConfig = nextJest({ dir: './' });

module.exports = createJestConfig({
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@emurgo/cardano-serialization-lib-asmjs$':
      '<rootDir>/src/tests/__mocks__/cardanoSerializationLibMock.ts',
    '\\.(css|less|scss|sass)$': 'identity-obj-proxy',
    '\\.(svg)$': '<rootDir>/src/tests/__mocks__/fileMock.ts',
  },
  modulePathIgnorePatterns: ['<rootDir>/.next/'],
  testEnvironment: 'jsdom',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
});
