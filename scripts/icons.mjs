// Génère les icônes PNG de la PWA depuis le monogramme (N suivi d'un point carré).
// Usage : node scripts/icons.mjs
import sharp from "sharp";

const N = '<path d="M20 78V22h16l22 31V22h14v56H57L34 46v32z" fill="#0B0D0C"/><rect x="76" y="64" width="14" height="14" fill="#0B0D0C"/>';
const tile = (rx) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="${rx}" fill="#B6FF2E"/>${N}</svg>`;
// Masquable : le dessin tient dans la zone sûre (80 %).
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#B6FF2E"/><g transform="translate(10 10) scale(.8)">${N}</g></svg>`;

const out = [
  ["public/icons/icon-192.png", tile(22), 192],
  ["public/icons/icon-512.png", tile(22), 512],
  ["public/icons/maskable-512.png", maskable, 512],
  ["public/icons/apple-touch-icon.png", tile(0), 180],
];
for (const [file, svg, size] of out) await sharp(Buffer.from(svg)).resize(size, size).png().toFile(file);
await sharp(Buffer.from(tile(22))).resize(32, 32).png().toFile("public/favicon.png");
console.log("icônes générées");
