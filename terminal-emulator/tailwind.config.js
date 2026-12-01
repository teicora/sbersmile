export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        sber: {
          bg: '#070B12',
          card: '#101824',
          green: '#21A038',
          glow: '#2CE651',
        },
        ice: {
          cyan: '#38BDF8',
        },
      },
      boxShadow: {
        'sber-glow': '0 0 36px rgba(44, 230, 81, 0.28)',
      },
    },
  },
  plugins: [],
};
