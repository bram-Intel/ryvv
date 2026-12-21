/**
 * inDrive-inspired Editorial Ink + Kinetic RYVV Electric-Blue Slash SVG Illustrations.
 * Ultra-lightweight inline SVG (< 2KB each), adapts cleanly to both Light & Dark themes,
 * with smooth GPU-composited kinetic motion on road paths & accents.
 */

export function CityRidesIllustration() {
  return (
    <svg
      viewBox="0 0 220 150"
      fill="none"
      className="h-36 w-52 shrink-0"
      aria-hidden="true"
    >
      {/* Kinetic Electric-Blue Angular Slashes (RYVV brand signature) */}
      <polygon points="18,44 176,18 194,88 32,124" fill="#18A0FB" fillOpacity="0.22" />
      <polygon points="36,56 164,34 176,94 46,118" fill="#0B4FD9" fillOpacity="0.88" />
      <polygon points="14,104 198,86 192,108 8,124" fill="#18A0FB" />

      {/* Animated Velocity Road Dashes */}
      <path
        d="M24 113 L188 97"
        stroke="#FFFFFF"
        strokeWidth="3.5"
        strokeLinecap="round"
        className="animate-ryvv-dash"
      />

      {/* Crisp Editorial Ink Car Cabin & Steering Frame */}
      <g className="stroke-ink-primary dark:stroke-white" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
        {/* Stylized sleek sedan silhouette */}
        <path
          d="M44 88 C52 62, 74 44, 108 44 C138 44, 158 58, 170 76 L186 80 C192 82, 194 90, 188 96 L38 98 C34 94, 38 89, 44 88 Z"
          className="fill-white dark:fill-[#0A1224]"
        />
        {/* Cabin glass line */}
        <path d="M68 74 L86 54 L132 54 L152 74 Z" fill="#EBF3FF" className="dark:fill-[#101B33]" />
        <path d="M110 54 L110 74" />
        {/* Driver & passenger friendly editorial ink silhouettes */}
        <circle cx="93" cy="64" r="5" className="fill-ink-primary dark:fill-white" />
        <circle cx="131" cy="64" r="4.5" className="fill-ink-primary dark:fill-white" />
        {/* Wheels */}
        <circle cx="72" cy="98" r="13" className="fill-white dark:fill-[#040814]" />
        <circle cx="72" cy="98" r="5" fill="#0B4FD9" stroke="none" />
        <circle cx="156" cy="96" r="13" className="fill-white dark:fill-[#040814]" />
        <circle cx="156" cy="96" r="5" fill="#18A0FB" stroke="none" />
      </g>

      {/* Kinetic speed streak */}
      <path d="M14 68 H36 M8 80 H28" stroke="#18A0FB" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}

export function AirportIntercityIllustration() {
  return (
    <svg
      viewBox="0 0 220 150"
      fill="none"
      className="h-36 w-52 shrink-0"
      aria-hidden="true"
    >
      {/* Kinetic Electric-Blue Geometric Slabs */}
      <polygon points="36,24 188,36 172,118 24,104" fill="#18A0FB" fillOpacity="0.2" />
      <polygon points="56,34 170,42 162,102 48,94" fill="#0B4FD9" fillOpacity="0.9" />
      {/* Curved highway ribbon */}
      <path
        d="M32 132 C74 114, 128 112, 188 128"
        stroke="#18A0FB"
        strokeWidth="10"
        strokeLinecap="round"
      />
      <path
        d="M36 132 C76 115, 128 113, 184 127"
        stroke="#FFFFFF"
        strokeWidth="2.5"
        strokeLinecap="round"
        className="animate-ryvv-dash"
      />

      {/* Editorial Ink Pin + Route Arc + Suitcase */}
      <g className="stroke-ink-primary dark:stroke-white" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
        {/* Route Pin A */}
        <path
          d="M78 86 C78 86, 60 66, 60 52 C60 42, 68 34, 78 34 C88 34, 96 42, 96 52 C96 66, 78 86, 78 86 Z"
          className="fill-white dark:fill-[#0A1224]"
        />
        <circle cx="78" cy="52" r="5.5" fill="#0B4FD9" stroke="none" />

        {/* Animated flight / highway connecting arc */}
        <path
          d="M96 48 C118 26, 144 26, 162 46"
          stroke="#38BDF8"
          strokeWidth="3"
          className="animate-ryvv-dash"
        />

        {/* Sleek travel suitcase */}
        <rect
          x="126"
          y="58"
          width="40"
          height="50"
          rx="8"
          className="fill-white dark:fill-[#0A1224]"
        />
        <path d="M138 58 V48 C138 45, 140 44, 146 44 C152 44, 154 45, 154 48 V58" />
        <path d="M136 72 H156 M136 84 H156" stroke="#18A0FB" strokeWidth="2.8" />
      </g>
    </svg>
  );
}

export function SafetyShieldIllustration() {
  return (
    <svg
      viewBox="0 0 220 150"
      fill="none"
      className="h-36 w-52 shrink-0"
      aria-hidden="true"
    >
      <polygon points="34,30 184,18 194,106 42,126" fill="#0B4FD9" fillOpacity="0.16" />
      <polygon points="54,40 168,30 176,100 62,114" fill="#18A0FB" fillOpacity="0.88" />

      <g className="stroke-ink-primary dark:stroke-white" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
        {/* Shield emblem */}
        <path
          d="M110 24 L152 40 V74 C152 100, 134 118, 110 128 C86 118, 68 100, 68 74 V40 L110 24 Z"
          className="fill-white dark:fill-[#0A1224]"
        />
        {/* Checkmark */}
        <path d="M93 75 L105 87 L130 60" stroke="#0B4FD9" strokeWidth="5" />
      </g>

      {/* PIN pill tag */}
      <rect x="134" y="96" width="66" height="28" rx="14" fill="#040814" />
      <text
        x="167"
        y="114"
        textAnchor="middle"
        fill="#38BDF8"
        fontSize="11"
        fontWeight="700"
        fontFamily="monospace"
      >
        PIN 4829
      </text>
    </svg>
  );
}
