// Parametric SVG product illustrations used for the locally generated catalog
// images. Every drawing sits in a 1000x1000 box centred on (500, 500).
// No third-party artwork: everything here is drawn from primitives.

export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16)
  let r = (n >> 16) & 255
  let g = (n >> 8) & 255
  let b = n & 255
  const t = amt < 0 ? 0 : 255
  const p = Math.abs(amt)
  r = Math.round((t - r) * p + r)
  g = Math.round((t - g) * p + g)
  b = Math.round((t - b) * p + b)
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`
}

let uid = 0
const id = (p) => `${p}${++uid}`

function lin(c1, c2, x2 = 0, y2 = 1) {
  const g = id('g')
  return {
    id: g,
    def: `<linearGradient id="${g}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>`,
  }
}
function rad(c1, c2, cx = 0.35, cy = 0.3) {
  const g = id('r')
  return {
    id: g,
    def: `<radialGradient id="${g}" cx="${cx}" cy="${cy}" r="0.8"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></radialGradient>`,
  }
}

const floor = (y, w = 300, o = 0.22) =>
  `<ellipse cx="500" cy="${y}" rx="${w}" ry="${w * 0.12}" fill="#0f1530" opacity="${o}" filter="url(#soft)"/>`

export const drawings = {
  sneaker({ color, accent = '#ffffff' }) {
    const up = lin(shade(color, 0.18), shade(color, -0.18))
    return {
      defs: up.def,
      body: `${floor(735, 360)}
<g transform="translate(120 330)">
  <path d="M30 330 Q18 388 82 396 L700 396 Q772 392 764 334 Z" fill="#f4f4f2" stroke="#d9d9d4" stroke-width="4"/>
  <path d="M34 360 L760 360" stroke="#d1d1cb" stroke-width="5"/>
  <path d="M40 330 L70 170 Q90 112 170 104 L290 96 Q330 30 420 46 Q470 58 520 150 Q640 196 730 236 Q778 262 764 334 Z" fill="url(#${up.id})"/>
  <path d="M520 150 Q640 196 730 236 Q778 262 764 334 L600 334 Q610 240 520 150 Z" fill="${shade(color, -0.12)}"/>
  <path d="M60 300 Q300 250 520 300 Q620 320 700 300" stroke="${accent}" stroke-width="18" fill="none" stroke-linecap="round" opacity=".9"/>
  <path d="M300 96 Q330 40 420 50 L470 150 Q400 170 330 150 Z" fill="${shade(color, -0.25)}" opacity=".5"/>
  ${[0, 1, 2, 3, 4].map((i) => `<path d="M${350 + i * 34} ${118 + i * 14} l40 -22" stroke="#fff" stroke-width="10" stroke-linecap="round"/>`).join('')}
  <path d="M70 170 Q90 112 170 104 L200 104 Q150 150 140 330 L40 330 Z" fill="${shade(color, -0.2)}"/>
  <circle cx="130" cy="240" r="9" fill="${accent}"/>
</g>`,
    }
  },

  babouche({ color, accent = '#e9b949' }) {
    const g = lin(shade(color, 0.2), shade(color, -0.2))
    const one = (dx, dy, s) => `<g transform="translate(${dx} ${dy}) scale(${s})">
  <path d="M40 210 Q30 260 90 268 L560 268 Q640 262 640 210 Q640 170 560 160 L140 150 Q50 150 40 210 Z" fill="${shade(color, -0.35)}"/>
  <path d="M60 205 Q70 60 300 40 Q560 30 620 200 Q600 238 540 238 L110 238 Q60 236 60 205 Z" fill="url(#${g.id})"/>
  <path d="M120 190 Q260 70 420 70 Q560 80 600 190" stroke="${accent}" stroke-width="10" fill="none" stroke-dasharray="2 16" stroke-linecap="round"/>
  <path d="M300 60 L330 120 L360 60 L390 120 L420 60" stroke="${accent}" stroke-width="7" fill="none"/>
</g>`
    return {
      defs: g.def,
      body: `${floor(760, 380)}${one(140, 330, 1)}${one(220, 470, 1)}`,
    }
  },

  kaftan({ color, accent = '#e9b949' }) {
    const g = lin(shade(color, 0.15), shade(color, -0.22), 1, 1)
    return {
      defs: g.def,
      body: `${floor(920, 260, 0.16)}
<path d="M430 110 Q500 150 570 110 L690 170 L840 470 L760 510 L680 360 L700 900 L300 900 L320 360 L240 510 L160 470 L310 170 Z" fill="url(#${g.id})"/>
<path d="M430 110 Q500 150 570 110 L560 135 Q500 175 440 135 Z" fill="${shade(color, -0.4)}"/>
<path d="M500 160 L500 900" stroke="${accent}" stroke-width="16"/>
${Array.from({ length: 14 }, (_, i) => `<circle cx="500" cy="${190 + i * 50}" r="9" fill="${shade(accent, 0.3)}"/>`).join('')}
<path d="M300 880 L700 880" stroke="${accent}" stroke-width="26"/>
<path d="M160 470 L240 510" stroke="${accent}" stroke-width="22" stroke-linecap="round"/>
<path d="M840 470 L760 510" stroke="${accent}" stroke-width="22" stroke-linecap="round"/>
<path d="M440 135 Q500 200 560 135" stroke="${accent}" stroke-width="10" fill="none"/>`,
    }
  },

  headphones({ color, accent = '#2a2f45' }) {
    const g = lin(shade(color, 0.25), shade(color, -0.2))
    const cup = (x, flip) => `<g transform="translate(${x} 520)${flip ? ' scale(-1 1)' : ''}">
  <rect x="-70" y="-150" width="140" height="300" rx="70" fill="url(#${g.id})"/>
  <rect x="-40" y="-120" width="110" height="240" rx="55" fill="${accent}"/>
  <rect x="-20" y="-100" width="80" height="200" rx="40" fill="${shade(accent, 0.15)}"/>
  <rect x="-92" y="-40" width="26" height="80" rx="12" fill="${shade(color, -0.3)}"/>
</g>`
    return {
      defs: g.def,
      body: `${floor(760, 300)}
<path d="M250 470 Q250 170 500 170 Q750 170 750 470" stroke="${shade(color, -0.15)}" stroke-width="44" fill="none" stroke-linecap="round"/>
<path d="M280 440 Q285 210 500 210 Q715 210 720 440" stroke="${accent}" stroke-width="22" fill="none" stroke-linecap="round"/>
${cup(275, false)}${cup(725, true)}`,
    }
  },

  earbuds({ color }) {
    const g = lin(shade(color, 0.35), shade(color, -0.1))
    return {
      defs: g.def,
      body: `${floor(780, 260)}
<rect x="300" y="420" width="400" height="340" rx="150" fill="url(#${g.id})" stroke="${shade(color, -0.2)}" stroke-width="6"/>
<path d="M300 540 L700 540" stroke="${shade(color, -0.2)}" stroke-width="5"/>
<circle cx="500" cy="640" r="10" fill="#36c48f"/>
<g transform="translate(360 250) rotate(-18)"><ellipse cx="0" cy="0" rx="70" ry="62" fill="${shade(color, 0.4)}" stroke="${shade(color, -0.25)}" stroke-width="6"/><rect x="-22" y="40" width="44" height="160" rx="22" fill="${shade(color, 0.3)}" stroke="${shade(color, -0.25)}" stroke-width="6"/><circle cx="-10" cy="-8" r="26" fill="#30344a"/></g>
<g transform="translate(640 270) rotate(20)"><ellipse cx="0" cy="0" rx="70" ry="62" fill="${shade(color, 0.4)}" stroke="${shade(color, -0.25)}" stroke-width="6"/><rect x="-22" y="40" width="44" height="160" rx="22" fill="${shade(color, 0.3)}" stroke="${shade(color, -0.25)}" stroke-width="6"/><circle cx="10" cy="-8" r="26" fill="#30344a"/></g>`,
    }
  },

  phone({ color, accent = '#5b7cfa' }) {
    const scr = lin(accent, shade(accent, -0.5), 1, 1)
    return {
      defs: scr.def,
      body: `${floor(900, 230)}
<g transform="rotate(-8 500 500)">
<rect x="320" y="90" width="360" height="760" rx="56" fill="${shade(color, -0.25)}"/>
<rect x="330" y="100" width="340" height="740" rx="48" fill="${color}"/>
<rect x="346" y="116" width="308" height="708" rx="38" fill="url(#${scr.id})"/>
<rect x="455" y="132" width="90" height="26" rx="13" fill="#0b0f1e"/>
<circle cx="500" cy="420" r="120" fill="#fff" opacity=".14"/>
<circle cx="560" cy="360" r="70" fill="#fff" opacity=".12"/>
${[0, 1, 2, 3].map((i) => `<rect x="${372 + i * 72}" y="730" width="52" height="52" rx="14" fill="#fff" opacity=".55"/>`).join('')}
<rect x="676" y="260" width="10" height="90" rx="5" fill="${shade(color, -0.3)}"/>
</g>`,
    }
  },

  smartwatch({ color, accent = '#ff8a3d' }) {
    const band = lin(shade(color, 0.12), shade(color, -0.2))
    return {
      defs: band.def,
      body: `${floor(900, 200)}
<rect x="400" y="40" width="200" height="320" rx="40" fill="url(#${band.id})"/>
<rect x="400" y="640" width="200" height="320" rx="40" fill="url(#${band.id})"/>
${[0, 1, 2, 3, 4].map((i) => `<circle cx="500" cy="${700 + i * 50}" r="10" fill="${shade(color, -0.35)}"/>`).join('')}
<rect x="330" y="290" width="340" height="420" rx="96" fill="#2a2e3d"/>
<rect x="350" y="310" width="300" height="380" rx="80" fill="#0b0f1e"/>
<rect x="670" y="420" width="22" height="90" rx="10" fill="#3a3f52"/>
<circle cx="500" cy="500" r="110" fill="none" stroke="${accent}" stroke-width="22" stroke-dasharray="520 200" stroke-linecap="round" transform="rotate(-90 500 500)"/>
<circle cx="500" cy="500" r="76" fill="none" stroke="#4cd6a1" stroke-width="18" stroke-dasharray="330 200" stroke-linecap="round" transform="rotate(-90 500 500)"/>
<circle cx="500" cy="500" r="20" fill="#fff"/>`,
    }
  },

  watch({ color, accent = '#c9a25b' }) {
    const band = lin(shade(color, 0.1), shade(color, -0.25))
    const face = rad('#ffffff', '#e8e4da')
    return {
      defs: band.def + face.def,
      body: `${floor(900, 200)}
<path d="M410 60 L590 60 L575 330 L425 330 Z" fill="url(#${band.id})"/>
<path d="M425 670 L575 670 L590 950 L410 950 Z" fill="url(#${band.id})"/>
${[0, 1, 2, 3].map((i) => `<path d="M425 ${110 + i * 55} L575 ${110 + i * 55}" stroke="${shade(color, -0.35)}" stroke-width="3"/>`).join('')}
<circle cx="500" cy="500" r="210" fill="${accent}"/>
<circle cx="500" cy="500" r="190" fill="${shade(accent, -0.25)}"/>
<circle cx="500" cy="500" r="176" fill="url(#${face.id})"/>
${Array.from({ length: 12 }, (_, i) => `<rect x="496" y="340" width="8" height="${i % 3 === 0 ? 34 : 18}" rx="4" fill="#232633" transform="rotate(${i * 30} 500 500)"/>`).join('')}
<rect x="494" y="400" width="12" height="110" rx="6" fill="#232633" transform="rotate(-50 500 500)"/>
<rect x="496" y="370" width="8" height="140" rx="4" fill="#232633" transform="rotate(60 500 500)"/>
<rect x="498" y="360" width="4" height="160" rx="2" fill="#d7341a" transform="rotate(150 500 500)"/>
<circle cx="500" cy="500" r="14" fill="#232633"/>
<rect x="706" y="480" width="34" height="40" rx="8" fill="${accent}"/>`,
    }
  },

  teapot({ color = '#c9cdd6' }) {
    const g = lin(shade(color, 0.45), shade(color, -0.35), 1, 0.4)
    return {
      defs: g.def,
      body: `${floor(830, 280)}
<path d="M300 790 Q260 820 330 830 L670 830 Q740 820 700 790 Z" fill="${shade(color, -0.3)}"/>
<path d="M330 800 Q250 640 330 520 Q380 450 500 450 Q620 450 670 520 Q750 640 670 800 Z" fill="url(#${g.id})"/>
<path d="M670 560 Q790 520 860 360 Q870 340 850 350 Q780 470 690 500" fill="${shade(color, -0.1)}" stroke="${shade(color, -0.3)}" stroke-width="6"/>
<path d="M340 520 Q190 530 220 650 Q240 720 330 720" stroke="${shade(color, -0.25)}" stroke-width="30" fill="none"/>
<path d="M380 450 Q390 380 500 370 Q610 380 620 450 Z" fill="${shade(color, 0.1)}"/>
<path d="M500 370 L500 300" stroke="${shade(color, -0.2)}" stroke-width="16"/>
<circle cx="500" cy="285" r="26" fill="${shade(color, 0.2)}"/>
<path d="M350 610 Q500 660 650 610" stroke="${shade(color, -0.3)}" stroke-width="6" fill="none"/>
${Array.from({ length: 7 }, (_, i) => `<path d="M${385 + i * 38} 650 l14 -30 l14 30" stroke="${shade(color, -0.35)}" stroke-width="5" fill="none"/>`).join('')}
<path d="M360 560 Q380 500 430 480" stroke="#fff" stroke-width="16" fill="none" opacity=".6" stroke-linecap="round"/>`,
    }
  },

  tajine({ color = '#b5502f', accent = '#f3e3c3' }) {
    const g = lin(shade(color, 0.25), shade(color, -0.25), 1, 0.6)
    return {
      defs: g.def,
      body: `${floor(800, 340)}
<ellipse cx="500" cy="740" rx="330" ry="60" fill="${shade(color, -0.3)}"/>
<path d="M170 720 Q500 780 830 720 L800 690 Q500 740 200 690 Z" fill="${shade(color, -0.1)}"/>
<path d="M210 700 Q260 560 400 430 Q460 330 480 230 L520 230 Q540 330 600 430 Q740 560 790 700 Q500 760 210 700 Z" fill="url(#${g.id})"/>
<ellipse cx="500" cy="220" rx="44" ry="22" fill="${shade(color, 0.15)}"/>
<path d="M270 640 Q500 690 730 640" stroke="${accent}" stroke-width="14" fill="none"/>
<path d="M330 540 Q500 580 670 540" stroke="${accent}" stroke-width="8" fill="none" stroke-dasharray="20 14"/>
${Array.from({ length: 6 }, (_, i) => `<circle cx="${380 + i * 48}" cy="600" r="9" fill="${accent}"/>`).join('')}
<path d="M300 650 Q330 560 400 480" stroke="#fff" stroke-width="16" fill="none" opacity=".35" stroke-linecap="round"/>`,
    }
  },

  lantern({ color = '#c9a25b', accent = '#ffcf6b' }) {
    const glow = rad(shade(accent, 0.5), accent, 0.5, 0.5)
    return {
      defs: glow.def,
      body: `${floor(920, 220)}
<path d="M500 30 L500 120" stroke="${shade(color, -0.3)}" stroke-width="10"/>
<circle cx="500" cy="130" r="22" fill="none" stroke="${color}" stroke-width="10"/>
<path d="M420 160 L580 160 L620 230 L380 230 Z" fill="${color}"/>
<path d="M380 230 L620 230 L700 520 L620 820 L380 820 L300 520 Z" fill="url(#${glow.id})"/>
<path d="M380 230 L620 230 L700 520 L620 820 L380 820 L300 520 Z" fill="none" stroke="${shade(color, -0.2)}" stroke-width="16"/>
<path d="M500 230 L500 820 M300 520 L700 520" stroke="${shade(color, -0.2)}" stroke-width="10"/>
${Array.from({ length: 5 }, (_, i) => `<path d="M${360 + i * 70} 300 l20 40 l20 -40" stroke="${shade(color, -0.2)}" stroke-width="6" fill="none"/>`).join('')}
${Array.from({ length: 4 }, (_, i) => `<circle cx="${410 + i * 60}" cy="660" r="14" fill="none" stroke="${shade(color, -0.2)}" stroke-width="6"/>`).join('')}
<path d="M360 820 L640 820 L600 880 L400 880 Z" fill="${color}"/>`,
    }
  },

  perfume({ color = '#e8a3b5', accent = '#c9a25b' }) {
    const g = lin(shade(color, 0.45), shade(color, -0.1), 1, 1)
    return {
      defs: g.def,
      body: `${floor(870, 230)}
<rect x="320" y="380" width="360" height="480" rx="60" fill="url(#${g.id})" opacity=".95"/>
<rect x="350" y="420" width="300" height="420" rx="44" fill="${shade(color, -0.12)}" opacity=".55"/>
<rect x="410" y="560" width="180" height="120" rx="12" fill="#fff" opacity=".85"/>
<rect x="440" y="595" width="120" height="12" rx="6" fill="${accent}"/>
<rect x="460" y="625" width="80" height="10" rx="5" fill="${shade(accent, 0.3)}"/>
<rect x="450" y="300" width="100" height="90" rx="10" fill="${accent}"/>
<rect x="420" y="180" width="160" height="130" rx="28" fill="${shade(accent, -0.25)}"/>
<path d="M350 430 Q360 600 380 780" stroke="#fff" stroke-width="18" fill="none" opacity=".55" stroke-linecap="round"/>`,
    }
  },

  creamjar({ color = '#7fd2c9', accent = '#ffffff' }) {
    const g = lin(shade(color, 0.2), shade(color, -0.2))
    return {
      defs: g.def,
      body: `${floor(800, 300)}
<rect x="240" y="470" width="520" height="320" rx="60" fill="${accent}"/>
<rect x="240" y="470" width="520" height="320" rx="60" fill="${shade(accent, -0.08)}" opacity=".4"/>
<rect x="300" y="580" width="400" height="110" rx="16" fill="url(#${g.id})"/>
<rect x="230" y="360" width="540" height="140" rx="44" fill="url(#${g.id})"/>
<path d="M260 400 L740 400" stroke="#fff" stroke-width="10" opacity=".4"/>
<g transform="translate(690 230) rotate(18)"><rect x="-40" y="0" width="80" height="260" rx="20" fill="${shade(color, -0.25)}"/><rect x="-30" y="-90" width="60" height="100" rx="16" fill="${accent}"/></g>`,
    }
  },

  handbag({ color, accent = '#c9a25b' }) {
    const g = lin(shade(color, 0.2), shade(color, -0.22))
    return {
      defs: g.def,
      body: `${floor(870, 330)}
<path d="M360 420 Q360 220 500 220 Q640 220 640 420" stroke="${shade(color, -0.3)}" stroke-width="36" fill="none"/>
<path d="M210 430 L790 430 L840 850 L160 850 Z" fill="url(#${g.id})"/>
<path d="M210 430 L790 430 L770 560 Q500 620 230 560 Z" fill="${shade(color, -0.12)}"/>
<rect x="465" y="560" width="70" height="60" rx="10" fill="${accent}"/>
<path d="M200 600 L815 600" stroke="${shade(color, -0.3)}" stroke-width="4" stroke-dasharray="10 10"/>
<circle cx="360" cy="430" r="18" fill="${accent}"/><circle cx="640" cy="430" r="18" fill="${accent}"/>`,
    }
  },

  backpack({ color, accent = '#f5b301' }) {
    const g = lin(shade(color, 0.2), shade(color, -0.25))
    return {
      defs: g.def,
      body: `${floor(900, 280)}
<path d="M420 170 Q420 100 500 100 Q580 100 580 170" stroke="${shade(color, -0.35)}" stroke-width="30" fill="none"/>
<rect x="250" y="160" width="500" height="720" rx="140" fill="url(#${g.id})"/>
<rect x="320" y="530" width="360" height="300" rx="60" fill="${shade(color, -0.12)}"/>
<path d="M320 610 L680 610" stroke="${accent}" stroke-width="12"/>
<rect x="470" y="590" width="60" height="40" rx="8" fill="${accent}"/>
<path d="M320 300 Q500 240 680 300" stroke="${shade(color, -0.35)}" stroke-width="8" fill="none"/>
<rect x="300" y="380" width="400" height="16" rx="8" fill="${shade(color, -0.3)}"/>`,
    }
  },

  sunglasses({ color = '#1f2433', accent = '#3d5bd9' }) {
    const lens = lin(shade(accent, 0.25), shade(accent, -0.45), 1, 1)
    return {
      defs: lens.def,
      body: `${floor(700, 330, 0.15)}
<path d="M150 450 Q140 380 220 380 L430 380 Q470 380 470 430 Q470 610 320 610 Q170 610 150 450 Z" fill="url(#${lens.id})" stroke="${color}" stroke-width="22"/>
<path d="M850 450 Q860 380 780 380 L570 380 Q530 380 530 430 Q530 610 680 610 Q830 610 850 450 Z" fill="url(#${lens.id})" stroke="${color}" stroke-width="22"/>
<path d="M470 420 Q500 395 530 420" stroke="${color}" stroke-width="22" fill="none"/>
<path d="M150 410 L80 400 M850 410 L920 400" stroke="${color}" stroke-width="22" stroke-linecap="round"/>
<path d="M210 420 Q230 400 290 400" stroke="#fff" stroke-width="14" opacity=".5" fill="none" stroke-linecap="round"/>
<path d="M600 420 Q620 400 680 400" stroke="#fff" stroke-width="14" opacity=".5" fill="none" stroke-linecap="round"/>`,
    }
  },

  speaker({ color, accent = '#f5b301' }) {
    const g = lin(shade(color, 0.2), shade(color, -0.25))
    return {
      defs: g.def,
      body: `${floor(830, 300)}
<rect x="230" y="300" width="540" height="500" rx="120" fill="url(#${g.id})"/>
<rect x="260" y="330" width="480" height="440" rx="100" fill="${shade(color, -0.15)}"/>
${Array.from({ length: 9 }, (_, r) => Array.from({ length: 11 }, (_, c) => `<circle cx="${300 + c * 40}" cy="${380 + r * 42}" r="7" fill="${shade(color, -0.4)}"/>`).join('')).join('')}
<rect x="430" y="270" width="140" height="40" rx="20" fill="${accent}"/>
<path d="M330 260 Q330 170 500 170 Q670 170 670 260" stroke="${shade(color, -0.3)}" stroke-width="26" fill="none"/>`,
    }
  },
}

export const zellige = (
  bg,
  ink,
) => `<pattern id="zl" width="160" height="160" patternUnits="userSpaceOnUse">
<rect width="160" height="160" fill="${bg}"/>
<g fill="none" stroke="${ink}" stroke-width="3" opacity=".18">
<path d="M80 20 L96 64 L140 80 L96 96 L80 140 L64 96 L20 80 L64 64 Z"/>
<rect x="52" y="52" width="56" height="56" transform="rotate(45 80 80)"/>
<rect x="52" y="52" width="56" height="56"/>
</g></pattern>`
