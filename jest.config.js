module.exports = {
  preset: 'react-native',
  testMatch: ['<rootDir>/src/__tests__/**/*.test.(ts|tsx)'],
  setupFiles: ['<rootDir>/src/__tests__/helpers/jestSetup.ts'],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-navigation|@shopify/flash-list|@dr.pogodin/react-native-fs)/)',
  ],
};
