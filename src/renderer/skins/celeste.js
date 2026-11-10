// Armadura celeste: placas plateadas con oro, alas metálicas, escudo de constelaciones.
import { warrior, eyes, mouth, neck, face } from './builder.js';

const palette = {
  armor: ['#ffffff', '#d6e2f4', '#7b8db3'],
  armorDark: ['#f6d77a', '#a8781c'],
  trim: ['#7fd0ff', '#1d4fa8'],
  cape: ['#ffffff', '#9fc4f2'],
  skin: ['#f0c39b', '#c48a5e'],
  metal: ['#c9d6ea', '#ffffff', '#9aa9c4'],
  aura: '#6ab8ff',
  eye: '#8fdcff',
  shield: ['#ffffff', '#c3d3ec', '#5d6f96'],
  line: '#3c4a6e',
  leather: '#c3d3ec',
  stud: '#f6d77a',
  boot: '#5d6f96',
  mouth: '#7a2a24',
  hair: '#5a3a22',
};

const lance = (p) => `
  <rect x="166" y="34" width="5" height="214" rx="2" fill="url(#armorDark)"/>
  <path d="M168.5 4 L180 34 L168.5 46 L157 34 Z" fill="url(#metal)" stroke="${p.line}" stroke-width="1"/>
  <path d="M168.5 18 l4 7 l-4 7 l-4 -7 Z" fill="url(#trim)"/>
  <circle id="spear-glow" cx="168.5" cy="24" r="16" fill="url(#eyeGlow)" opacity="0"/>`;

const head = (p) => `
  ${neck}
  <g id="crest">
    <path d="M90 56 C78 50 70 38 72 24 C78 34 84 38 90 40 C84 32 82 24 86 16 C90 28 96 36 100 44 Z" fill="url(#armor)" stroke="${p.line}" stroke-width="1"/>
    <path d="M130 56 C142 50 150 38 148 24 C142 34 136 38 130 40 C136 32 138 24 134 16 C130 28 124 36 120 44 Z" fill="url(#armor)" stroke="${p.line}" stroke-width="1"/>
  </g>
  <path d="M90 60 C86 76 88 92 94 102 C94 86 96 74 97 62 Z M130 60 C134 76 132 92 126 102 C126 86 124 74 123 62 Z" fill="${p.hair}"/>
  ${face(p)}
  <path d="M88 70 C86 50 96 40 110 40 C124 40 134 50 132 70 L127 72 C126 60 120 54 110 54 C100 54 94 60 93 72 Z" fill="url(#armor)" stroke="${p.line}" stroke-width="1.4"/>
  <path d="M92 57 Q110 49 128 57" stroke="url(#armorDark)" stroke-width="4" fill="none" stroke-linecap="round"/>
  <path d="M110 43 l5 6 l-5 6 l-5 -6 Z" fill="url(#trim)" stroke="#ffffff" stroke-width=".7"/>
  ${eyes(p)}
  ${mouth(p)}`;

const constellationShield = (p) => `
  <circle cx="66" cy="150" r="36" fill="url(#shieldGrad)" stroke="${p.line}" stroke-width="2"/>
  <circle cx="66" cy="150" r="31" fill="none" stroke="url(#trim)" stroke-width="5"/>
  <circle cx="66" cy="150" r="24" fill="none" stroke="url(#armorDark)" stroke-width="1.4"/>
  <path d="M54 138 L62 146 L72 141 L78 154 L66 163 L57 158 L62 146" fill="none" stroke="#3c78c8" stroke-width=".9" opacity=".8"/>
  <g fill="#ffffff" stroke="#3c78c8" stroke-width=".6">
    <circle cx="54" cy="138" r="2"/><circle cx="62" cy="146" r="2.4"/><circle cx="72" cy="141" r="1.8"/>
    <circle cx="78" cy="154" r="2.2"/><circle cx="66" cy="163" r="1.8"/><circle cx="57" cy="158" r="1.6"/>
  </g>`;

export default warrior({
  palette,
  weapon: lance,
  head,
  shield: constellationShield,
  torso: 'plate',
  shoulders: 'layered',
  cape: 'wings',
  capeBehindWeapon: true,
});
