import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-jakarta)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      colors: {
        obsidian: '#0d0b09',
        slatecard: '#171310',
        copper: '#ea6d2f',
        mint: '#34d399',
        gold: '#f59e0b',
        emerald: '#34d399',
      },
    },
  },
  plugins: [],
};

export default config;
