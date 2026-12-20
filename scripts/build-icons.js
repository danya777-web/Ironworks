// Builds public/img/icons.svg – an SVG sprite with only the Lucide icons we use
// (ISC licence). Run: npm run icons
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ICONS = [
  'layout-dashboard', 'dumbbell', 'play', 'list-checks', 'history', 'trending-up', 'target', 'bell', 'settings', 'shield',
  'search', 'plus', 'x', 'check', 'chevron-right', 'chevron-left', 'chevron-down', 'chevron-up', 'ellipsis', 'trash-2',
  'pencil', 'copy', 'share-2', 'timer', 'clock', 'flame', 'trophy', 'calendar', 'log-out', 'menu', 'user', 'globe', 'lock',
  'external-link', 'sliders-horizontal', 'arrow-up', 'arrow-down', 'info', 'triangle-alert', 'refresh-cw', 'download',
  'book-open', 'zap', 'activity', 'circle-check', 'square-pen', 'skip-forward', 'pause', 'minus', 'flag', 'arrow-right', 'users', 'database',
];

const symbols = ICONS.map((name) => {
  const svg = fs.readFileSync(path.join(root, 'node_modules/lucide-static/icons', `${name}.svg`), 'utf8');
  const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/\s+/g, ' ').trim();
  return `<symbol id="${name}" viewBox="0 0 24 24">${inner}</symbol>`;
});
// Ironworks logo: a steel I-beam on a safety-yellow plate.
symbols.push(
  '<symbol id="logo" viewBox="0 0 32 32"><rect width="32" height="32" rx="4" fill="#FFC400"/><path d="M7 7h18v4h-6.5v10H25v4H7v-4h6.5V11H7z" fill="#121212"/></symbol>'
);
fs.writeFileSync(path.join(root, 'public/img/icons.svg'), `<svg xmlns="http://www.w3.org/2000/svg">\n${symbols.join('\n')}\n</svg>\n`);
console.log(`icons.svg: ${symbols.length} symbols`);
