// Ares oscuro: armadura de obsidiana agrietada por brasas, casco con cuernos, espada.
import { warrior, eyes, mouth, neck } from './builder.js';

const palette = {
  armor: ['#5c5c6c', '#26262e', '#0b0b10'],
  armorDark: ['#3a3a44', '#121216'],
  trim: ['#ffb02e', '#d2280a'],
  cape: ['#2a0808', '#050101'],
  skin: ['#8a7470', '#5a4844'],
  metal: ['#4a4a52', '#a9acb4', '#2a2a30'],
  aura: '#ff3a00',
  eye: '#ff3a1a',
  shield: ['#55555f', '#26262e', '#08080a'],
  line: '#050506',
  leather: '#1c1c22',
  stud: '#ff7a1a',
  boot: '#08080a',
  mouth: '#ff5a1a',
  arm: 'armorDark',
  legs: 'armorDark',
};

const sword = (p) => `
  <path d="M164 136 L164 30 L168.5 12 L173 30 L173 136 Z" fill="url(#metal)" stroke="${p.line}" stroke-width=".8"/>
  <path d="M168.5 30 L168.5 132" stroke="url(#trim)" stroke-width="1.6"/>
  <path d="M152 134 L185 134 L182 141 L155 141 Z" fill="url(#armorDark)" stroke="url(#trim)" stroke-width=".8"/>
  <rect x="165.5" y="141" width="6" height="16" fill="#1a0a06"/>
  <circle cx="168.5" cy="160" r="4" fill="url(#trim)"/>
  <circle id="spear-glow" cx="168.5" cy="24" r="16" fill="url(#eyeGlow)" opacity="0"/>`;

const head = (p) => `
  ${neck}
  <g id="crest">
    <path d="M90 56 C78 50 70 36 74 16 C78 32 86 40 96 46 Z" fill="#d8cfc0" stroke="${p.line}" stroke-width="1"/>
    <path d="M130 56 C142 50 150 36 146 16 C142 32 134 40 124 46 Z" fill="#d8cfc0" stroke="${p.line}" stroke-width="1"/>
  </g>
  <path d="M86 70 C86 52 96 42 110 42 C124 42 134 52 134 70 L132 92 Q126 96 120 92 L120 78 L100 78 L100 92 Q94 96 88 92 Z" fill="url(#armor)" stroke="${p.line}" stroke-width="1.6"/>
  <path d="M93 62 h34 v7 h-34 Z" fill="#050203"/>
  <path d="M106.5 69 h7 v22 h-7 Z" fill="#050203"/>
  <path d="M92 58 Q110 52 128 58" stroke="url(#trim)" stroke-width="1.4" fill="none"/>
  <path d="M110 44 L110 56" stroke="url(#trim)" stroke-width="1.2"/>
  ${eyes(p)}
  ${mouth(p)}`;

const spikedShield = (p) => `
  <path d="M60 117 L66 104 L72 117 Z M60 183 L66 196 L72 183 Z M33 144 L20 150 L33 156 Z M99 144 L112 150 L99 156 Z" fill="url(#armorDark)" stroke="url(#trim)" stroke-width=".8"/>
  <circle cx="66" cy="150" r="34" fill="url(#shieldGrad)" stroke="${p.line}" stroke-width="2"/>
  <circle cx="66" cy="150" r="29" fill="none" stroke="url(#trim)" stroke-width="2.5"/>
  <path d="M48 134 l8 8 l-3 7 l9 6 M84 136 l-7 9 l4 6 l-8 8 M64 176 l3 -9 l-4 -6" fill="none" stroke="url(#trim)" stroke-width="1.4" stroke-linejoin="round"/>
  <circle cx="66" cy="150" r="8" fill="url(#armorDark)" stroke="${p.line}" stroke-width="1"/>
  <circle cx="66" cy="150" r="3" fill="url(#trim)"/>`;

export default warrior({
  palette,
  weapon: sword,
  head,
  shield: spikedShield,
  torso: 'obsidian',
  shoulders: 'spiked',
  cape: 'ember',
});
