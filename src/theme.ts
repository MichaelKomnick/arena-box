export const colors = {
  bg: '#0f1115',
  surface: '#191c23',
  surface2: '#232733',
  border: '#2e3342',
  text: '#eef0f5',
  muted: '#9097a8',
  accent: '#ff5a36',
  good: '#3ccf7a',
  warn: '#f4b740',
  bad: '#ef4b5b',
};

export const formatPrice = (n?: number) => (n == null ? '—' : `$${n.toFixed(2)}`);
