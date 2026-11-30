export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        sber: {
          bg: '#070B12',
          card: '#101824',
          elevated: '#162030',
          green: '#21A038',
          glow: '#2CE651',
        },
        ice: {
          cyan: '#38BDF8',
          frost: '#BAE6FD',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          'sans-serif',
        ],
      },
      boxShadow: {
        'sber-glow': '0 0 24px rgba(44, 230, 81, 0.25)',
        'ice-glow': '0 0 24px rgba(56, 189, 248, 0.2)',
      },
    },
  },
  plugins: [],
};
