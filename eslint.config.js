import js from '@eslint/js';
import globals from 'globals';

export default [
    { ignores: ['dist/'] },
    js.configs.recommended,
    { files: ['src/**/*.js'], languageOptions: { globals: globals.browser } },
    { files: ['server/**/*.js', 'scripts/**/*.js', 'tests/**/*.js', '*.config.js'], languageOptions: { globals: { ...globals.node } } },
    { files: ['tests/e2e/**/*.js', 'scripts/images.js'], languageOptions: { globals: { ...globals.node, ...globals.browser } } }
];
