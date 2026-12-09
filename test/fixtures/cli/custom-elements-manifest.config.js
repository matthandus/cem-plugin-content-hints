import { contentHintsPlugin } from '../../../index.js';

export default {
  globs: ['src/**/*.ts'],
  litelement: true,
  plugins: [contentHintsPlugin()]
};
