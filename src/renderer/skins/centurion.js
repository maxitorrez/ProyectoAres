// Centurión: lorica de bandas, casco con cresta transversal, escudo rectangular y pilum.
import { warrior, eyes, mouth, neck, face } from './builder.js';

const palette = {
  armor: ['#f4f4f6', '#a9abb3', '#4b4d55'],
  armorDark: ['#e6b65c', '#8a5a1c'],
  trim: ['#e2342a', '#7a0b0b'],
  cape: ['#c01c16', '#5a0606'],
  skin: ['#e3a77a', '#b8754a'],
  metal: ['#8d9298', '#eef1f4', '#6c7178'],
  aura: '#ffb02e',
  eye: '#ffb22e',
  shield: ['#e2342a', '#a3140f', '#4a0606'],
  line: '#2a2a30',
  leather: '#7a4a24',
  stud: '#e6b65c',
  boot: '#3b2410',
  mouth: '#5a1a10',
  hair: '#2a1a10',
  wood: '#5b3a1e',
};

const pilum = (p) => `
  <rect x="166" y="70" width="5" height="178" rx="2" fill="${p.wood}"/>
  <rect x="164.5" y="64" width="8" height="10" rx="3" fill="url(#armorDark)"/>
  <rect x="167.5" y="16" width="2" height="50" fill="url(#metal)"/>
  <path d="M168.5 0 L172.5 17 L164.5 17 Z" fill="url(#metal)" stroke="${p.line}" stroke-width=".6"/>
  <circle id="spear-glow" cx="168.5" cy="12" r="16" fill="url(#eyeGlow)" opacity="0"/>`;

const head = (p) => `
  ${neck}
  <g id="crest">
    <path d="M76 50 C80 26 96 14 110 14 C124 14 140 26 144 50 C132 42 122 40 110 40 C98 40 88 42 76 50 Z" fill="url(#trim)" stroke="#4a0606" stroke-width="1"/>
    <g stroke="#ff6a55" stroke-width=".9" opacity=".5" fill="none">
      <path d="M84 44 C88 30 98 20 108 17"/><path d="M136 44 C132 30 122 20 112 17"/><path d="M110 38 L110 16"/>
    </g>
    <path d="M86 46 Q110 36 134 46" stroke="url(#armorDark)" stroke-width="4" fill="none" stroke-linecap="round"/>
  </g>
  ${face(p)}
  <path d="M95 56 Q110 50 125 56 L124 60 Q110 56 96 60 Z" fill="${p.hair}"/>
  <path d="M88 66 C88 50 98 42 110 42 C122 42 132 50 132 66 L126 64 C122 56 116 53 110 53 C104 53 98 56 94 64 Z" fill="url(#armor)" stroke="${p.line}" stroke-width="1.4"/>
  <path d="M90 60 Q110 51 130 60" stroke="url(#armorDark)" stroke-width="3" fill="none"/>
  <path d="M89 64 L94 64 L98 88 Q94 92 90 88 Z M131 64 L126 64 L122 88 Q126 92 130 88 Z" fill="url(#armor)" stroke="${p.line}" stroke-width="1"/>
  ${eyes(p)}
  ${mouth(p)}`;

const scutum = (p) => `
  <rect x="38" y="104" width="56" height="92" rx="10" fill="url(#shieldGrad)" stroke="#3a0606" stroke-width="2"/>
  <rect x="42.5" y="108.5" width="47" height="83" rx="8" fill="none" stroke="url(#armorDark)" stroke-width="2.5"/>
  <path d="M62 118 L71 118 L65 132 L73 132 L58 146 L63 134 L56 134 Z" fill="url(#armorDark)"/>
  <path d="M70 182 L61 182 L67 168 L59 168 L74 154 L69 166 L76 166 Z" fill="url(#armorDark)"/>
  <path d="M46 150 Q54 142 56 150 M86 150 Q78 142 76 150" stroke="url(#armorDark)" stroke-width="2" fill="none"/>
  <circle cx="66" cy="150" r="9" fill="url(#metal)" stroke="${p.line}" stroke-width="1"/>`;

export default warrior({
  palette,
  weapon: pilum,
  head,
  shield: scutum,
  torso: 'bands',
  shoulders: 'round',
  cape: 'full',
});
