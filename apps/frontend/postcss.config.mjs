import { fileURLToPath } from 'node:url';

/** @type {import('postcss-load-config').Config} */
const config = {
  plugins: {
    [fileURLToPath(new URL('./local-fonts.cjs', import.meta.url))]: {},
    tailwindcss: {},
  },
};

export default config;
