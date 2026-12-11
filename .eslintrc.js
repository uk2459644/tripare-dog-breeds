module.exports = {
  root: true,
  extends: '@react-native',
  overrides: [
    {
      files: ['*.ts', '*.tsx'],
      rules: {
        '@typescript-eslint/no-explicit-any': 'error',
        'react-native/no-inline-styles': 'off',
        'no-bitwise': 'off', // string hash function
        'no-void': 'off', // intentional fire-and-forget (`void promise`)
      },
    },
  ],
  ignorePatterns: ['node_modules/', 'android/', 'ios/', 'scripts/'],
};
