/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '"SB Sans Text"',
          'Inter',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          'sans-serif',
        ],
      },
      colors: {
        brand: {
          primary: '#08A652',
          dark: '#067A3C',
          vibrant: '#10D876',
          mint: '#7CE8C8',
          ice: '#CBEFF7',
          ink: '#0A2E1A',
          soft: '#E6F9EE',
        },
        surface: {
          canvas: '#F4F7F9',
          card: '#FFFFFF',
          border: '#E6EDF3',
        },
        gold: {
          primary: '#FFB800',
          deep: '#FF8A00',
          soft: '#FEF9E7',
          text: '#B45309',
        },
        playful: {
          violet: '#5B35E5',
          soft: '#EFEAFF',
        },
      },
      boxShadow: {
        'card-soft': '0 4px 16px rgba(15, 23, 42, 0.05)',
        floating: '0 8px 28px rgba(15, 23, 42, 0.12)',
        'brand-glow': '0 6px 20px rgba(8, 166, 82, 0.28)',
      },
      borderRadius: {
        '2xl': '16px',
        '3xl': '22px',
        '4xl': '28px',
      },
    },
  },
  plugins: [],
};
