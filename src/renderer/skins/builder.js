// Constructor de apariencias. Todas comparten la anatomía de la Hoplita
// (mismas coordenadas de cabeza, ojos, boca y brazos) y las mismas piezas con
// id, para que las animaciones de styles.css sirvan para cualquiera.
// Los diseños son originales; solo evocan géneros (espartano, armadura celeste…).

const grad = (id, stops, attrs = 'x1="0" y1="0" x2="0" y2="1"') =>
  `<linearGradient id="${id}" ${attrs}>${stops
    .map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;

function defs(p) {
  return `<defs>
    ${grad('armor', [[0, p.armor[0]], ['.45', p.armor[1]], [1, p.armor[2]]], 'x1="0" y1="0" x2="1" y2="1"')}
    ${grad('armorDark', [[0, p.armorDark[0]], [1, p.armorDark[1]]])}
    ${grad('trim', [[0, p.trim[0]], [1, p.trim[1]]])}
    ${grad('cape', [[0, p.cape[0]], [1, p.cape[1]]])}
    ${grad('skin', [[0, p.skin[0]], [1, p.skin[1]]])}
    ${grad('metal', [[0, p.metal[0]], ['.5', p.metal[1]], [1, p.metal[2]]], 'x1="0" y1="0" x2="1" y2="0"')}
    <radialGradient id="auraGrad">
      <stop offset="0" stop-color="${p.aura}" stop-opacity=".55"/>
      <stop offset="1" stop-color="${p.aura}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="eyeGlow">
      <stop offset="0" stop-color="#fff6cf"/>
      <stop offset=".45" stop-color="${p.eye}"/>
      <stop offset="1" stop-color="${p.eye}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="shieldGrad" cx=".35" cy=".3" r=".8">
      <stop offset="0" stop-color="${p.shield[0]}"/>
      <stop offset=".5" stop-color="${p.shield[1]}"/>
      <stop offset="1" stop-color="${p.shield[2]}"/>
    </radialGradient>
  </defs>`;
}

/* ---------- Piezas comunes ---------- */

export const eyes = (p) => `<g id="eyes">
  <circle cx="99.5" cy="66" r="7" fill="url(#eyeGlow)" class="eye-glow"/>
  <circle cx="120.5" cy="66" r="7" fill="url(#eyeGlow)" class="eye-glow"/>
  <ellipse class="eye-core" cx="99.5" cy="66" rx="3.2" ry="2.2" fill="${p.eye}"/>
  <ellipse class="eye-core" cx="120.5" cy="66" rx="3.2" ry="2.2" fill="${p.eye}"/>
</g>`;

export const mouth = (p) => `<ellipse id="mouth" cx="110" cy="85" rx="3.4" ry="1.4" fill="${p.mouth}"/>`;

export const neck = '<rect x="101" y="86" width="18" height="12" rx="4" fill="url(#skin)"/>';

// Rostro descubierto (para cascos abiertos o sin casco).
export const face = (p) =>
  `<path d="M93 66 C93 53 100 48 110 48 C120 48 127 53 127 66 C127 80 121 91 110 93 C99 91 93 80 93 66 Z" fill="url(#skin)" stroke="${p.line}" stroke-width=".8"/>
   <path d="M110 67 L107.5 76 L112 77" stroke="${p.line}" stroke-width="1" fill="none" opacity=".7"/>`;

const rightArm = (p) => `
  <path d="M138 100 C150 108 158 124 164 142" stroke="url(#${p.arm ?? 'skin'})" stroke-width="14" stroke-linecap="round" fill="none"/>
  <rect x="152" y="126" width="16" height="12" rx="3" fill="url(#armorDark)" transform="rotate(28 160 132)"/>
  <circle cx="168" cy="148" r="8" fill="url(#${p.arm ?? 'skin'})" stroke="${p.line}" stroke-width="1"/>`;

const leftArm = (p) =>
  `<path d="M84 102 C72 112 66 128 66 144" stroke="url(#${p.arm ?? 'skin'})" stroke-width="14" stroke-linecap="round" fill="none"/>`;

export const leftHand = (p) =>
  `<circle cx="66" cy="146" r="8" fill="url(#${p.arm ?? 'skin'})" stroke="${p.line}" stroke-width="1"/>`;

function legs(p) {
  const shins = p.greaves === false
    ? `<g stroke="${p.leather}" stroke-width="2.2">
         <path d="M92 212 h14 M92 219 h14 M92 226 h14 M92 233 h14 M114 212 h14 M114 219 h14 M114 226 h14 M114 233 h14"/>
       </g>`
    : `<path d="M91 208 h16 v28 q-8 4 -16 0 Z" fill="url(#armor)" stroke="${p.line}" stroke-width="1"/>
       <path d="M113 208 h16 v28 q-8 4 -16 0 Z" fill="url(#armor)" stroke="${p.line}" stroke-width="1"/>`;
  return `
  <rect x="92" y="196" width="14" height="44" rx="5" fill="url(#${p.legs ?? 'skin'})"/>
  <rect x="114" y="196" width="14" height="44" rx="5" fill="url(#${p.legs ?? 'skin'})"/>
  ${shins}
  <path d="M88 240 h20 v6 h-20 Z M112 240 h20 v6 h-20 Z" fill="${p.boot}"/>`;
}

const skirt = (p) => `
  <g fill="${p.leather}" stroke="${p.line}" stroke-width="1">
    <rect x="84" y="170" width="9" height="32" rx="2"/>
    <rect x="94" y="172" width="9" height="34" rx="2"/>
    <rect x="104" y="172" width="12" height="35" rx="2"/>
    <rect x="117" y="172" width="9" height="34" rx="2"/>
    <rect x="127" y="170" width="9" height="32" rx="2"/>
  </g>
  <g fill="${p.stud}">
    <circle cx="88.5" cy="198" r="1.6"/><circle cx="98.5" cy="202" r="1.6"/><circle cx="110" cy="203" r="1.6"/>
    <circle cx="121.5" cy="202" r="1.6"/><circle cx="131.5" cy="198" r="1.6"/>
  </g>`;

const TORSO_SHAPE = 'M82 96 Q110 88 138 96 L135 170 Q110 178 85 170 Z';

const torsos = {
  straps: (p) => `
    <path d="${TORSO_SHAPE}" fill="url(#skin)" stroke="${p.line}" stroke-width="1"/>
    <g fill="none" stroke="${p.line}" stroke-width="1.4" stroke-linecap="round" opacity=".55">
      <path d="M92 116 Q101 124 110 116 Q119 124 128 116"/><path d="M110 120 L110 158"/>
      <path d="M100 134 h20 M101 146 h18"/>
    </g>
    <path d="M124 106 L96 124" stroke="#f0c9a6" stroke-width="1.2" opacity=".7"/>
    <path d="M86 98 L136 166" stroke="${p.leather}" stroke-width="9"/>
    <path d="M86 98 L136 166" stroke="${p.line}" stroke-width="1" stroke-dasharray="3 4"/>
    <circle cx="111" cy="132" r="6" fill="url(#armor)" stroke="${p.line}" stroke-width="1"/>`,

  plate: (p) => `
    <path d="${TORSO_SHAPE}" fill="url(#armor)" stroke="${p.line}" stroke-width="1.5"/>
    <path d="M85 99 L110 127 L135 99" fill="none" stroke="url(#armorDark)" stroke-width="5" stroke-linejoin="round"/>
    <path d="M90 142 Q110 151 130 142 M92 156 Q110 164 128 156" fill="none" stroke="url(#armorDark)" stroke-width="2"/>
    <path d="M110 117 l7 9 l-7 9 l-7 -9 Z" fill="url(#trim)" stroke="#ffffff" stroke-width=".8"/>`,

  bands: (p) => `
    <path d="${TORSO_SHAPE}" fill="url(#armor)" stroke="${p.line}" stroke-width="1.5"/>
    <g fill="none" stroke="${p.line}" stroke-width="1.4">
      <path d="M83 114 Q110 120 137 114"/><path d="M83 126 Q110 132 137 126"/>
      <path d="M84 138 Q110 144 136 138"/><path d="M84 150 Q110 156 136 150"/>
    </g>
    <path d="M86 98 Q110 92 134 98 L134 110 Q110 104 86 110 Z" fill="url(#armorDark)" stroke="${p.line}" stroke-width="1"/>
    <g fill="${p.stud}"><circle cx="92" cy="104" r="1.5"/><circle cx="128" cy="104" r="1.5"/><circle cx="110" cy="101" r="1.5"/></g>`,

  obsidian: (p) => `
    <path d="${TORSO_SHAPE}" fill="url(#armor)" stroke="${p.line}" stroke-width="1.5"/>
    <g fill="none" stroke="url(#trim)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
      <path d="M96 106 l6 10 l-4 8 l8 12"/><path d="M126 108 l-5 12 l6 6 l-4 14"/><path d="M110 140 l-3 9 l4 7"/>
    </g>
    <g fill="none" stroke="${p.line}" stroke-width="1.2" opacity=".9">
      <path d="M92 118 Q101 126 110 118 Q119 126 128 118"/><path d="M110 120 L110 160"/>
    </g>`,
};

const belt = (p) => `
  <path d="M85 164 Q110 172 135 164 L135 172 Q110 180 85 172 Z" fill="url(#trim)"/>
  <circle cx="110" cy="171" r="4" fill="url(#armor)" stroke="${p.line}" stroke-width="1"/>`;

const shoulders = {
  round: (p) => `
    <ellipse cx="84" cy="100" rx="12" ry="9" fill="url(#armor)" stroke="${p.line}" stroke-width="1"/>
    <ellipse cx="136" cy="100" rx="12" ry="9" fill="url(#armor)" stroke="${p.line}" stroke-width="1"/>`,
  layered: (p) => `
    <ellipse cx="82" cy="98" rx="15" ry="10" fill="url(#armor)" stroke="${p.line}" stroke-width="1"/>
    <ellipse cx="82" cy="104" rx="12" ry="7" fill="url(#armorDark)" stroke="${p.line}" stroke-width="1"/>
    <ellipse cx="138" cy="98" rx="15" ry="10" fill="url(#armor)" stroke="${p.line}" stroke-width="1"/>
    <ellipse cx="138" cy="104" rx="12" ry="7" fill="url(#armorDark)" stroke="${p.line}" stroke-width="1"/>`,
  spiked: (p) => `
    <path d="M74 96 L64 82 L82 92 Z M146 96 L156 82 L138 92 Z" fill="url(#armorDark)" stroke="${p.line}" stroke-width="1"/>
    <ellipse cx="84" cy="100" rx="13" ry="10" fill="url(#armor)" stroke="${p.line}" stroke-width="1"/>
    <ellipse cx="136" cy="100" rx="13" ry="10" fill="url(#armor)" stroke="${p.line}" stroke-width="1"/>
    <path d="M76 104 Q84 98 92 104 M128 104 Q136 98 144 104" stroke="url(#trim)" stroke-width="1.2" fill="none"/>`,
  strap: (p) => `
    <ellipse cx="84" cy="100" rx="11" ry="8" fill="${p.leather}" stroke="${p.line}" stroke-width="1"/>
    <ellipse cx="136" cy="100" rx="9" ry="7" fill="url(#skin)"/>`,
};

const capes = {
  full: () => '<path id="cape-shape" d="M80 94 C70 140 62 190 56 236 C72 230 84 240 98 234 C112 242 124 232 138 238 C150 232 158 238 166 236 C158 190 150 140 140 94 Z" fill="url(#cape)"/>',
  torn: () => '<path id="cape-shape" d="M80 94 C70 140 64 180 60 214 L70 204 L76 222 L88 206 L96 226 L106 208 L116 228 L126 206 L136 224 L144 204 L152 218 L160 210 C154 170 150 130 140 94 Z" fill="url(#cape)"/>',
  ember: () => '<path id="cape-shape" d="M80 94 C68 140 58 190 50 240 L64 232 L74 246 L88 234 L100 248 L112 236 L124 248 L136 234 L148 246 L158 232 L172 240 C162 190 152 140 140 94 Z" fill="url(#cape)" stroke="url(#trim)" stroke-width="1.5"/>',
  wings: () => `<path id="cape-shape" d="M84 100 C60 80 30 70 14 78 C30 84 40 92 44 100 C30 100 20 108 16 120 C30 114 42 114 50 118 C40 124 34 134 34 146 C48 134 62 128 80 128 Z
      M136 100 C160 80 190 70 206 78 C190 84 180 92 176 100 C190 100 200 108 204 120 C190 114 178 114 170 118 C180 124 186 134 186 146 C172 134 158 128 140 128 Z"
      fill="url(#cape)" stroke="url(#armorDark)" stroke-width="1.2"/>`,
};

/* ---------- Ensamblado ---------- */

// o = { palette, weapon, head, shield, torso, shoulders, cape, capeBehindWeapon }
export function warrior(o) {
  const p = o.palette;
  const cape = capes[o.cape](p);
  return `
  ${defs(p)}
  <circle id="aura" cx="110" cy="140" r="104" fill="url(#auraGrad)"/>
  <ellipse class="shadow" cx="110" cy="252" rx="56" ry="7" fill="#000" opacity=".35"/>
  <g id="figure" class="hit">
    ${o.capeBehindWeapon ? cape : ''}
    <g id="spear-arm">
      ${o.weapon(p)}
      ${rightArm(p)}
    </g>
    ${o.capeBehindWeapon ? '' : cape}
    <g id="body">
      ${legs(p)}
      ${skirt(p)}
      ${torsos[o.torso](p)}
      ${belt(p)}
      ${shoulders[o.shoulders](p)}
      <g id="head">
        ${o.head(p)}
      </g>
      <g id="shield-arm">
        ${leftArm(p)}
        ${o.shield(p)}
      </g>
    </g>
  </g>`;
}
