// Every colour and dimension the renderer uses. Text colours are checked
// against their backgrounds for WCAG AA in test/contrast.test.mjs.
export const THEME = Object.freeze({
  width: 1808,
  margin: 64,
  columns: 3,
  gap: 24,
  card: { width: 544, height: 228, radius: 18, padding: 24, logo: 60, icon: 30 },
  colors: {
    bg: '#0a0e1a',
    bgGlow: '#1b1540',
    card: '#121829',
    cardBorder: '#232c45',
    logoTile: '#0c1120',
    text: '#eef1f8',
    muted: '#a3aec6',
    faint: '#7f8aa3',
    rule: '#232c45',
    brand: '#a78bfa',
    launched: '#34d399',
    active: '#34d399',
    pending: '#fbbf24',
    fallbackAccent: '#8b9cff',
  },
  font: {
    family: 'Inter',
    files: {
      400: 'fonts/Inter-Regular.ttf',
      500: 'fonts/Inter-Medium.ttf',
      600: 'fonts/Inter-SemiBold.ttf',
      700: 'fonts/Inter-Bold.ttf',
    },
  },
  type: {
    title: { size: 46, weight: 700 },
    subtitle: { size: 19, weight: 400 },
    legend: { size: 16, weight: 500 },
    section: { size: 28, weight: 700 },
    sectionSub: { size: 16, weight: 400 },
    pill: { size: 14, weight: 600 },
    name: { size: 23, weight: 700 },
    meta: { size: 14, weight: 500 },
    headline: { size: 17, weight: 500 },
    url: { size: 14, weight: 600 },
    footer: { size: 14, weight: 400 },
  },
});

export const STATUS_LABEL = Object.freeze({
  active: 'Launched, in active development',
  launched: 'Launched',
  pending: 'Pending',
});
