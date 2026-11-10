// Espartano exiliado: guerrero curtido, pecho cruzado por correas, hachas gemelas.
import { warrior, eyes, mouth, neck, leftHand } from './builder.js';

const palette = {
  armor: ['#e9c07a', '#a8742f', '#5a3a14'],
  armorDark: ['#8a5a26', '#3e2610'],
  trim: ['#9a2a1e', '#4a0c08'],
  cape: ['#6e1410', '#2a0504'],
  skin: ['#d29a6c', '#9a6038'],
  metal: ['#8d9298', '#e4e8ec', '#6c7178'],
  aura: '#ff4a1a',
  eye: '#ffb22e',
  shield: ['#e9c07a', '#a8742f', '#5a3a14'],
  line: '#3a2210',
  leather: '#5e3a1e',
  stud: '#d6a95a',
  boot: '#2e1c0e',
  mouth: '#4a120c',
  hair: '#1f150e',
  wood: '#4a2e18',
  greaves: false,
};

const axeRight = (p) => `
  <rect x="166" y="58" width="5" height="104" rx="2" fill="${p.wood}"/>
  <path d="M171 62 C186 56 196 66 196 80 C196 94 186 102 171 96 C177 90 178 70 171 62 Z" fill="url(#metal)" stroke="${p.line}" stroke-width="1"/>
  <path d="M166 72 L156 78 L166 84 Z" fill="url(#metal)" stroke="${p.line}" stroke-width=".8"/>
  <path d="M189 65 C195 72 195 88 189 96" stroke="#ffffff" stroke-width="1" opacity=".5" fill="none"/>
  <circle id="spear-glow" cx="186" cy="80" r="16" fill="url(#eyeGlow)" opacity="0"/>`;

const axeLeft = (p) => `
  <rect x="63.5" y="58" width="5" height="104" rx="2" fill="${p.wood}"/>
  <path d="M63.5 62 C48.5 56 38.5 66 38.5 80 C38.5 94 48.5 102 63.5 96 C57.5 90 56.5 70 63.5 62 Z" fill="url(#metal)" stroke="${p.line}" stroke-width="1"/>
  <path d="M68.5 72 L78.5 78 L68.5 84 Z" fill="url(#metal)" stroke="${p.line}" stroke-width=".8"/>
  ${leftHand(p)}`;

const head = (p) => `
  ${neck}
  <g id="crest">
    <path d="M118 44 C134 40 142 56 138 74 C136 88 130 96 126 100 C130 86 130 72 124 60 C122 54 118 50 114 48 Z" fill="${p.hair}"/>
    <ellipse cx="114" cy="41" rx="7" ry="5" fill="${p.hair}"/>
    <rect x="110.5" y="44" width="7" height="3" rx="1" fill="#8a2a1e"/>
  </g>
  <path d="M90 64 C90 48 98 42 110 42 C122 42 130 48 130 64 C130 80 124 92 110 94 C96 92 90 80 90 64 Z" fill="url(#skin)" stroke="${p.line}" stroke-width="1"/>
  <path d="M89 64 C86 44 98 36 110 36 C123 36 134 44 131 64 C128 54 124 50 118 49 C110 52 100 52 94 52 C91 56 90 60 89 64 Z" fill="${p.hair}"/>
  <ellipse cx="99.5" cy="66" rx="5.5" ry="3.4" fill="#2a1408"/>
  <ellipse cx="120.5" cy="66" rx="5.5" ry="3.4" fill="#2a1408"/>
  <path d="M93 59 L106 63 M127 59 L114 63" stroke="${p.hair}" stroke-width="3" stroke-linecap="round"/>
  <path d="M110 67 L107 76 L112 77" stroke="${p.line}" stroke-width="1.2" fill="none"/>
  <path d="M92 73 L101 82" stroke="#a8473a" stroke-width="1.5" stroke-linecap="round"/>
  <path d="M90 70 C92 92 100 106 110 108 C120 106 128 92 130 70 C126 80 120 84 110 84 C100 84 94 80 90 70 Z" fill="${p.hair}"/>
  <path d="M100 82 Q110 78 120 82 Q110 84.5 100 82 Z" fill="${p.hair}"/>
  ${eyes(p)}
  ${mouth(p)}`;

export default warrior({
  palette,
  weapon: axeRight,
  head,
  shield: axeLeft,
  torso: 'straps',
  shoulders: 'strap',
  cape: 'torn',
});
