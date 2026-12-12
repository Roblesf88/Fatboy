// Ilustraciones SVG generadas: el "retrato" de cada burger-personaje y el logo.
// Cuando haya fotos reales, se puede agregar `image` al ítem del menú y
// usarla en lugar de este dibujo.

export function burgerSvg({ color = '#ff3fa4', patties = 2, size = 160 } = {}) {
  const n = Math.max(1, Math.min(3, patties || 1));
  const pattyH = 18;
  const gap = 9;
  const topY = 20;
  const bunTopH = 46;
  const lettuceY = topY + bunTopH - 2;
  const parts = [];
  // pan de arriba
  parts.push(
    `<path d="M14 ${lettuceY + 2} q12 -8 24 0 t24 0 t24 0 t24 0 t24 0 t24 0 t24 0" fill="none" stroke="#5fd34a" stroke-width="7" stroke-linecap="round"/>`,
    `<path d="M20 ${topY + bunTopH} Q20 ${topY} 100 ${topY} Q180 ${topY} 180 ${topY + bunTopH} Z" fill="#e8922f" stroke="#1a0d05" stroke-width="4"/>`,
    `<ellipse cx="70" cy="${topY + 16}" rx="5" ry="3" fill="#fff3d6"/>`,
    `<ellipse cx="100" cy="${topY + 10}" rx="5" ry="3" fill="#fff3d6"/>`,
    `<ellipse cx="130" cy="${topY + 16}" rx="5" ry="3" fill="#fff3d6"/>`,
  );
  const firstY = lettuceY + 8;
  for (let i = 0; i < n; i++) {
    const y = firstY + i * (pattyH + gap);
    // medallón y, encima, el cheddar derretido chorreando
    parts.push(
      `<rect x="16" y="${y}" width="168" height="${pattyH}" rx="9" fill="#5a2d14" stroke="#1a0d05" stroke-width="4"/>`,
      `<path d="M22 ${y - 3} h156 v6 h-14 l-6 9 l-6 -9 h-40 l-7 12 l-7 -12 h-46 l-6 8 l-6 -8 h-18 Z" fill="#ffc21a" stroke="#1a0d05" stroke-width="2.5" stroke-linejoin="round"/>`,
    );
  }
  const bottomY = firstY + n * (pattyH + gap) - gap + 4;
  parts.push(
    `<path d="M22 ${bottomY} h156 q0 22 -20 22 h-116 q-20 0 -20 -22 Z" fill="#e8922f" stroke="#1a0d05" stroke-width="4"/>`,
  );
  const h = bottomY + 30;
  return `<svg class="burger-art" viewBox="0 0 200 ${h}" width="${size}" style="--glow:${color}" role="img" aria-hidden="true">${parts.join('')}</svg>`;
}

export function logoSvg(size = 320) {
  const star = (cx, cy, r) => {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const a = (Math.PI / 5) * i - Math.PI / 2;
      const rr = i % 2 === 0 ? r : r * 0.45;
      pts.push(`${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`);
    }
    return `<polygon points="${pts.join(' ')}" fill="#fff"/>`;
  };
  return `
  <svg class="logo" viewBox="0 0 300 300" width="${size}" role="img" aria-label="FATBOY Burgers, Top Quality, American Style">
    <defs>
      <path id="arcTop" d="M60 150 A90 90 0 0 1 240 150"/>
      <path id="arcBottom" d="M52 160 A98 98 0 0 0 248 160"/>
    </defs>
    <circle cx="150" cy="150" r="146" fill="#fff"/>
    <circle cx="150" cy="150" r="136" fill="#0b0b0f"/>
    <circle cx="150" cy="150" r="126" fill="none" stroke="#fff" stroke-width="3"/>
    <text font-family="Anton, Impact, 'Arial Black', sans-serif" font-size="22" fill="#fff" letter-spacing="4"><textPath href="#arcTop" startOffset="50%" text-anchor="middle">BURGERS</textPath></text>
    ${star(118, 104, 12)}${star(150, 96, 15)}${star(182, 104, 12)}
    <text x="150" y="168" text-anchor="middle" font-family="Anton, Impact, 'Arial Black', sans-serif" font-size="62" fill="#fff" letter-spacing="1">FATBOY</text>
    <line x1="78" y1="186" x2="222" y2="186" stroke="#fff" stroke-width="3"/>
    <text x="150" y="208" text-anchor="middle" font-family="'Brush Script MT', 'Segoe Script', cursive" font-style="italic" font-size="24" fill="#fff">Top Quality</text>
    <text font-family="Anton, Impact, 'Arial Black', sans-serif" font-size="18" fill="#fff" letter-spacing="3"><textPath href="#arcBottom" startOffset="50%" text-anchor="middle" dominant-baseline="hanging">AMERICAN STYLE</textPath></text>
  </svg>`;
}
