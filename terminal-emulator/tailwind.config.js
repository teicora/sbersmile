export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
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
          primary: '#159E4C',
          dark: '#0E6E36',
          soft: '#EAF7EF',
          border: '#C6EBD4',
        },
        surface: {
          canvas: '#F2F4F7',
          card: '#FFFFFF',
          subtle: '#F6F8FA',
        },
      },
      boxShadow: {
        'card-soft': '0 1px 2px rgba(16, 24, 40, 0.03), 0 4px 14px rgba(16, 24, 40, 0.025)',
        floating: '0 8px 28px rgba(16, 24, 40, 0.1)',
      },
    },
  },
  plugins: [],
};
