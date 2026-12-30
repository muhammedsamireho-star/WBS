import React from 'react';

export type LogoThemeVariant = 'heritage' | 'executive';

interface ElHamraLogoSvgProps {
  variant?: LogoThemeVariant;
  className?: string;
  svgRef?: React.Ref<SVGSVGElement>;
  idPrefix?: string;
}

/**
 * Mathematically symmetric, vector-grade El Hamra Oil Company heraldic shield emblem.
 * Features perfectly centered Arabic ("الحمرا أويل") and English ("EL HAMRA OIL") typography,
 * precision metallic storage tank, and cobalt oil droplet housing a stylized Earth globe.
 */
export const ElHamraLogoSvg: React.FC<ElHamraLogoSvgProps> = ({
  variant = 'heritage',
  className = 'w-full h-auto',
  svgRef,
  idPrefix = 'eho',
}) => {
  const isHeritage = variant === 'heritage';

  // Symmetric shield path centered exactly around x = 200 (viewBox 0 0 400 460)
  // Top peaks at (84, 34), center peak at (200, 18), right peak at (316, 34),
  // shoulders at (32, 74) and (368, 74), waist curving smoothly, bottom apex at (200, 442).
  const shieldPath =
    'M 200 18 ' +
    'C 162 42, 118 46, 84 28 ' +
    'C 64 52, 46 66, 30 78 ' +
    'C 60 124, 66 196, 52 268 ' +
    'C 40 332, 52 384, 114 406 ' +
    'C 156 420, 182 426, 200 444 ' +
    'C 218 426, 244 420, 286 406 ' +
    'C 348 384, 360 332, 348 268 ' +
    'C 334 196, 340 124, 370 78 ' +
    'C 354 66, 336 52, 316 28 ' +
    'C 282 46, 238 42, 200 18 Z';

  // Inner subtle accent pinstripe inset slightly for refined heraldic finish
  const innerShieldPath =
    'M 200 28 ' +
    'C 164 50, 122 54, 88 38 ' +
    'C 70 59, 54 72, 40 82 ' +
    'C 68 126, 74 196, 60 268 ' +
    'C 49 328, 60 376, 118 397 ' +
    'C 158 411, 183 417, 200 433 ' +
    'C 217 417, 242 411, 282 397 ' +
    'C 340 376, 351 328, 340 268 ' +
    'C 326 196, 332 126, 360 82 ' +
    'C 346 72, 330 59, 312 38 ' +
    'C 278 54, 236 50, 200 28 Z';

  const clipId = `${idPrefix}-shield-clip`;
  const globeClipId = `${idPrefix}-globe-clip`;
  const greenGradId = `${idPrefix}-green-grad`;
  const centerGradId = `${idPrefix}-center-grad`;
  const tankGradId = `${idPrefix}-tank-grad`;
  const tankRoofGradId = `${idPrefix}-tank-roof-grad`;
  const dropGradId = `${idPrefix}-drop-grad`;
  const oceanGradId = `${idPrefix}-ocean-grad`;
  const goldGradId = `${idPrefix}-gold-grad`;

  return (
    <svg
      ref={svgRef}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 400 460"
      className={className}
      role="img"
      aria-label="El Hamra Oil Company Official Redesigned Crest — الحمرا أويل"
    >
      <defs>
        <clipPath id={clipId}>
          <path d={shieldPath} />
        </clipPath>

        <clipPath id={globeClipId}>
          <circle cx="200" cy="242" r="31" />
        </clipPath>

        {/* Rich EHO Corporate Forest Green */}
        <linearGradient id={greenGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={isHeritage ? '#1B5E20' : '#14532D'} />
          <stop offset="55%" stopColor={isHeritage ? '#144B19' : '#0F3F22'} />
          <stop offset="100%" stopColor="#0A3014" />
        </linearGradient>

        {/* Center Band Surface */}
        <linearGradient id={centerGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={isHeritage ? '#FFFDE7' : '#FFFFFF'} />
          <stop offset="50%" stopColor={isHeritage ? '#FAF5CC' : '#F8FAFC'} />
          <stop offset="100%" stopColor={isHeritage ? '#F5EEB4' : '#F1F5F9'} />
        </linearGradient>

        {/* Brushed Stainless Metallic Storage Tank */}
        <linearGradient id={tankGradId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#64748B" />
          <stop offset="16%" stopColor="#CBD5E1" />
          <stop offset="34%" stopColor="#F8FAFC" />
          <stop offset="52%" stopColor="#E2E8F0" />
          <stop offset="76%" stopColor="#94A3B8" />
          <stop offset="92%" stopColor="#CBD5E1" />
          <stop offset="100%" stopColor="#475569" />
        </linearGradient>

        <linearGradient id={tankRoofGradId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#94A3B8" />
          <stop offset="40%" stopColor="#F8FAFC" />
          <stop offset="100%" stopColor="#64748B" />
        </linearGradient>

        {/* Deep Cobalt Oil Droplet */}
        <linearGradient id={dropGradId} x1="0.2" y1="0" x2="0.85" y2="1">
          <stop offset="0%" stopColor="#1E3A8A" />
          <stop offset="45%" stopColor="#1D4ED8" />
          <stop offset="100%" stopColor="#0F265C" />
        </linearGradient>

        {/* Globe Ocean Gradient */}
        <radialGradient id={oceanGradId} cx="38%" cy="34%" r="68%">
          <stop offset="0%" stopColor="#60A5FA" />
          <stop offset="55%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#1E3A8A" />
        </radialGradient>

        {/* Subtle Gold / Champagne Text & Trim */}
        <linearGradient id={goldGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={isHeritage ? '#FEF08A' : '#FFFFFF'} />
          <stop offset="100%" stopColor={isHeritage ? '#EAB308' : '#E2E8F0'} />
        </linearGradient>
      </defs>

      {/* Clipped Shield Interior */}
      <g clipPath={`url(#${clipId})`}>
        {/* Base Center Band Fill */}
        <rect x="0" y="0" width="400" height="460" fill={`url(#${centerGradId})`} />

        {/* Top Deep Forest Green Band */}
        <rect x="0" y="0" width="400" height="122" fill={`url(#${greenGradId})`} />
        <line
          x1="20"
          y1="122"
          x2="380"
          y2="122"
          stroke={isHeritage ? '#D4AF37' : '#94A3B8'}
          strokeWidth="2.4"
        />

        {/* Bottom Deep Forest Green Band */}
        <rect x="0" y="330" width="400" height="130" fill={`url(#${greenGradId})`} />
        <line
          x1="20"
          y1="330"
          x2="380"
          y2="330"
          stroke={isHeritage ? '#D4AF37' : '#94A3B8'}
          strokeWidth="2.4"
        />

        {/* ============================================================ */}
        {/* CENTER ARTWORK: STORAGE TANK + OIL DROPLET + EARTH GLOBE      */}
        {/* Centered dead-on at x = 200, y = 226                          */}
        {/* ============================================================ */}
        <g transform="translate(0, 2)">
          {/* Ground Shadow under Storage Tank */}
          <ellipse cx="200" cy="296" rx="94" ry="8" fill="#0F172A" fillOpacity="0.16" />

          {/* Concrete Foundation Plinth */}
          <rect
            x="110"
            y="286"
            width="180"
            height="9"
            rx="2"
            fill="#475569"
            stroke="#1E293B"
            strokeWidth="1.2"
          />

          {/* Cylindrical Storage Tank Roof Dome */}
          <path
            d="M 114 166 Q 200 144 286 166 Z"
            fill={`url(#${tankRoofGradId})`}
            stroke="#334155"
            strokeWidth="1.4"
          />
          {/* Top Roof Vent / Pressure Relief Valve */}
          <rect x="195" y="148" width="10" height="7" rx="1" fill="#475569" stroke="#1E293B" strokeWidth="1" />
          <rect x="192" y="145" width="16" height="3.5" rx="1" fill="#64748B" stroke="#1E293B" strokeWidth="0.9" />

          {/* Cylindrical Storage Tank Shell */}
          <rect
            x="114"
            y="166"
            width="172"
            height="120"
            fill={`url(#${tankGradId})`}
            stroke="#334155"
            strokeWidth="1.5"
          />

          {/* Horizontal Steel Course Weld Seams */}
          <line x1="114" y1="196" x2="286" y2="196" stroke="#475569" strokeWidth="0.8" strokeOpacity="0.45" />
          <line x1="114" y1="226" x2="286" y2="226" stroke="#475569" strokeWidth="0.8" strokeOpacity="0.45" />
          <line x1="114" y1="256" x2="286" y2="256" stroke="#475569" strokeWidth="0.8" strokeOpacity="0.45" />

          {/* Top Roof Rim Flange */}
          <line x1="112" y1="166" x2="288" y2="166" stroke="#1E293B" strokeWidth="2.2" />

          {/* Side Manway Hatch (Left Bottom) & Gauge Ladder Hint (Right) */}
          <circle cx="136" cy="272" r="9" fill="#94A3B8" stroke="#334155" strokeWidth="1.2" />
          <circle cx="136" cy="272" r="5.5" fill="#CBD5E1" stroke="#475569" strokeWidth="0.8" />
          <line x1="274" y1="168" x2="274" y2="285" stroke="#475569" strokeWidth="1.2" strokeOpacity="0.55" />
          <line x1="280" y1="168" x2="280" y2="285" stroke="#475569" strokeWidth="1.2" strokeOpacity="0.55" />

          {/* Anchor Bolt Chairs along Base */}
          {[122, 146, 170, 200, 230, 254, 278].map((bx) => (
            <rect
              key={bx}
              x={bx - 2.5}
              y="281"
              width="5"
              height="6"
              rx="0.8"
              fill="#1E293B"
            />
          ))}

          {/* Centered Cobalt Oil Droplet (Symmetric around x = 200) */}
          <path
            d="M 200 172 C 200 172, 238 214, 238 242 C 238 263.5, 221 280, 200 280 C 179 280, 162 263.5, 162 242 C 162 214, 200 172, 200 172 Z"
            fill={`url(#${dropGradId})`}
            stroke="#FFFFFF"
            strokeWidth="2.2"
          />

          {/* Earth Globe nestled cleanly inside the Oil Droplet */}
          <g clipPath={`url(#${globeClipId})`}>
            {/* Ocean Sphere */}
            <circle cx="200" cy="242" r="31" fill={`url(#${oceanGradId})`} />

            {/* Subtle Latitude / Longitude Arcs */}
            <ellipse
              cx="200"
              cy="242"
              rx="31"
              ry="11"
              fill="none"
              stroke="#93C5FD"
              strokeOpacity="0.32"
              strokeWidth="0.8"
            />
            <ellipse
              cx="200"
              cy="242"
              rx="14"
              ry="31"
              fill="none"
              stroke="#93C5FD"
              strokeOpacity="0.32"
              strokeWidth="0.8"
            />

            {/* Stylized Continents (Africa / MENA / Europe & Eurasia silhouettes) */}
            <path
              d="M 186 218 C 193 215, 207 216, 215 223 C 221 228, 226 232, 222 238 C 216 242, 213 249, 210 258 C 206 266, 199 268, 194 261 C 191 255, 189 246, 182 242 C 177 238, 179 224, 186 218 Z"
              fill="#4ADE80"
              fillOpacity="0.92"
            />
            <path
              d="M 218 220 C 224 218, 231 223, 232 232 C 231 239, 224 242, 220 237 C 217 233, 214 224, 218 220 Z"
              fill="#86EFAC"
              fillOpacity="0.85"
            />
            <path
              d="M 171 236 C 175 234, 178 242, 177 251 C 175 258, 169 258, 167 250 C 166 244, 168 238, 171 236 Z"
              fill="#4ADE80"
              fillOpacity="0.8"
            />

            {/* Soft Atmospheric Specular Highlight */}
            <ellipse
              cx="190"
              cy="228"
              rx="13"
              ry="8"
              transform="rotate(-24 190 228)"
              fill="#FFFFFF"
              fillOpacity="0.28"
            />
          </g>

          {/* Crisp Globe Rim */}
          <circle
            cx="200"
            cy="242"
            r="31"
            fill="none"
            stroke="#DBEAFE"
            strokeOpacity="0.7"
            strokeWidth="1.2"
          />

          {/* Subtle Droplet Tip Specular Highlight */}
          <path
            d="M 197 183 C 192 191, 185 201, 182 208"
            fill="none"
            stroke="#93C5FD"
            strokeOpacity="0.55"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </g>

        {/* ============================================================ */}
        {/* PERFECTLY CENTERED TOP ARABIC TYPOGRAPHY: "الحمرا أويل"       */}
        {/* ============================================================ */}
        <text
          x="200"
          y="96"
          textAnchor="middle"
          direction="rtl"
          unicodeBidi="embed"
          fontFamily='"Cairo", "Segoe UI", "Tahoma", sans-serif'
          fontSize="37"
          fontWeight="800"
          fill={`url(#${goldGradId})`}
        >
          الحمرا أويل
        </text>

        {/* ============================================================ */}
        {/* PERFECTLY CENTERED BOTTOM ENGLISH TYPOGRAPHY: "EL HAMRA OIL"  */}
        {/* ============================================================ */}
        <text
          x="200"
          y="376"
          textAnchor="middle"
          fontFamily='"Plus Jakarta Sans", "Segoe UI", Arial, sans-serif'
          fontSize="30"
          fontWeight="800"
          letterSpacing="2.4"
          fill={`url(#${goldGradId})`}
        >
          EL HAMRA OIL
        </text>

        {/* Subtle ornamental diamond beneath English wordmark at exact center */}
        <polygon
          points="200,394 205,399 200,404 195,399"
          fill={isHeritage ? '#D4AF37' : '#CBD5E1'}
          fillOpacity="0.9"
        />
      </g>

      {/* Inner Heraldic Pinstripe */}
      <path
        d={innerShieldPath}
        fill="none"
        stroke={isHeritage ? '#D4AF37' : '#CBD5E1'}
        strokeOpacity="0.65"
        strokeWidth="1.8"
      />

      {/* Crisp Outer Heraldic Shield Border */}
      <path
        d={shieldPath}
        fill="none"
        stroke="#0F172A"
        strokeWidth="8"
        strokeLinejoin="round"
      />
    </svg>
  );
};

/**
 * Rasterizes the live ElHamraLogoSvg element into a high-resolution PNG Data URL.
 */
export async function renderLogoToPngDataUrl(
  svgElement: SVGSVGElement,
  sizePx = 1024,
  backgroundColor: string | null = null
): Promise<string> {
  const clone = svgElement.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const aspectH = Math.round(sizePx * (460 / 400));
  clone.setAttribute('width', String(sizePx));
  clone.setAttribute('height', String(aspectH));

  const svgText = new XMLSerializer().serializeToString(clone);
  const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = sizePx;
        canvas.height = aspectH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Canvas context unavailable'));
          return;
        }
        if (backgroundColor) {
          ctx.fillStyle = backgroundColor;
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/png');
        URL.revokeObjectURL(url);
        resolve(dataUrl);
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}
