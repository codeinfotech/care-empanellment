/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // teal palette (original)
        'care-teal':          '#00A693',
        'care-teal-dark':     '#008577',
        'care-teal-light':    '#E6F7F6',

        // blue palette (new)
        'care-blue':          '#1A5FAD',
        'care-blue-dark':     '#0D3F82',
        'care-blue-light':    '#EEF4FB',

        // yellow (new)
        'care-yellow':        '#F5C500',
        'care-yellow-dark':   '#D4A900',

        // shared / overridden by new values
        'care-orange':        '#F47920',
        'care-sidebar':       '#0D2E6B',
        'care-sidebar-hover': '#1A4494',
        'care-bg':            '#F0F4FB',
        'care-border':        '#C8D9EF',
        'care-text':          '#0D1B2E',
        'care-muted':         '#5A6E8A',
      },
    },
  },
  plugins: [],
}
