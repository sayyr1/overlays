// Keeps event and team colours legible on air, whatever the operator picked.
const hex = /^#[a-f\d]{6}$/i;
const channels = color => [1, 3, 5].map(index => parseInt(color.slice(index, index + 2), 16));
const luminance = rgb => {
  const [r, g, b] = rgb.map(value => { const v = value / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  return .2126 * r + .7152 * g + .0722 * b;
};
const ratio = (a, b) => (Math.max(a, b) + .05) / (Math.min(a, b) + .05);

export const teamColor = (team, fallback) => hex.test(team?.primaryColor || '') ? team.primaryColor : fallback;

// Text over a colour picked by the operator.
export const textOn = (color, fallback = '#101c2a') => {
  if (!hex.test(color || '')) return fallback;
  const base = luminance(channels(color));
  return ratio(base, luminance([16, 28, 42])) >= ratio(base, 1) ? '#101c2a' : '#ffffff';
};

// Lightens a colour only as much as it needs to stand out from the plate behind it.
export const visibleOn = (color, background, minimum = 3) => {
  if (!hex.test(color || '')) return color;
  const back = luminance(channels(hex.test(background || '') ? background : '#101c2a'));
  const toward = back > .4 ? 0 : 255;
  const rgb = channels(color);
  for (let step = 0; step <= 10; step += 1) {
    const mixed = rgb.map(value => Math.round(value + (toward - value) * step / 10));
    if (ratio(luminance(mixed), back) >= minimum) return `#${mixed.map(value => value.toString(16).padStart(2, '0')).join('')}`;
  }
  return toward ? '#ffffff' : '#000000';
};
