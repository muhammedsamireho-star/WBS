import React, { useRef, useState } from 'react';
import { Check, Crosshair, Download, FileCode2 } from 'lucide-react';
import {
  ElHamraLogoSvg,
  LogoThemeVariant,
  renderLogoToPngDataUrl,
} from './ElHamraLogoSvg';

interface LogoRedesignStudioProps {
  variant: LogoThemeVariant;
  onChangeVariant: (v: LogoThemeVariant) => void;
}

type PreviewBackdrop = 'white' | 'grid' | 'dark';

export const LogoRedesignStudio: React.FC<LogoRedesignStudioProps> = ({
  variant,
  onChangeVariant,
}) => {
  const logoSvgRef = useRef<SVGSVGElement | null>(null);
  const [backdrop, setBackdrop] = useState<PreviewBackdrop>('white');
  const [showCenterGuide, setShowCenterGuide] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState<string | null>(null);
  const [lastDownloadLink, setLastDownloadLink] = useState<{
    url: string;
    filename: string;
  } | null>(null);

  const triggerDownload = (url: string, filename: string, statusLabel: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setLastDownloadLink({ url, filename });
    setDownloadStatus(statusLabel);
    window.setTimeout(() => setDownloadStatus(null), 2600);
  };

  const handleDownloadPng = async (transparent: boolean) => {
    const svg = logoSvgRef.current;
    if (!svg) return;
    try {
      const dataUrl = await renderLogoToPngDataUrl(
        svg,
        2048,
        transparent ? null : '#FFFFFF'
      );
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const suffix = transparent ? 'Transparent' : 'WhiteBG';
      triggerDownload(
        blobUrl,
        `El_Hamra_Oil_Logo_${variant}_${suffix}_2048px.png`,
        transparent ? 'Transparent PNG Saved' : 'White-BG PNG Saved'
      );
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    } catch (err) {
      console.error('Logo PNG export failed:', err);
    }
  };

  const handleDownloadSvg = () => {
    const svg = logoSvgRef.current;
    if (!svg) return;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', '800');
    clone.setAttribute('height', '920');
    const svgText = new XMLSerializer().serializeToString(clone);
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    triggerDownload(
      blobUrl,
      `El_Hamra_Oil_Logo_${variant}_Vector.svg`,
      'Vector SVG Saved'
    );
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
  };

  const backdropStyle =
    backdrop === 'dark'
      ? 'bg-[#0F172A]'
      : backdrop === 'grid'
      ? 'bg-[radial-gradient(#CBD5E1_1px,transparent_1px)] [background-size:16px_16px] bg-slate-50'
      : 'bg-white';

  return (
    <div className="space-y-6">
      {/* Action & Export Toolbar */}
      <div className="bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            El Hamra Oil — Official Crest Redesign
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Symmetric vector emblem · Dead-center Arabic &amp; English typography · Auto-synced to A4 Sketch &amp; Excel
            {lastDownloadLink && (
              <>
                {' · '}
                <a
                  href={lastDownloadLink.url}
                  download={lastDownloadLink.filename}
                  className="text-emerald-700 dark:text-emerald-400 underline font-medium"
                >
                  Save {lastDownloadLink.filename}
                </a>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleDownloadPng(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-emerald-800 hover:bg-emerald-900 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {downloadStatus === 'Transparent PNG Saved' ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>
              {downloadStatus === 'Transparent PNG Saved'
                ? 'Transparent PNG Saved'
                : 'PNG Transparent (2048px)'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleDownloadPng(false)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {downloadStatus === 'White-BG PNG Saved' ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>PNG White BG</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadSvg}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {downloadStatus === 'Vector SVG Saved' ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <FileCode2 className="w-3.5 h-3.5" />
            )}
            <span>Vector SVG</span>
          </button>
        </div>
      </div>

      {/* Main 12-Column Split: Redesigned Emblem Showcase (7) + Comparison & Spec Panel (5) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Large Redesigned Logo Stage */}
        <div className="lg:col-span-7 bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden flex flex-col">
          <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            {/* Palette Variant Switcher */}
            <div
              className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800/80 rounded-md border border-slate-200 dark:border-slate-700"
              role="group"
              aria-label="Logo Palette Variant"
            >
              <button
                type="button"
                onClick={() => onChangeVariant('heritage')}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  variant === 'heritage'
                    ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Heritage Cream &amp; Gold
              </button>
              <button
                type="button"
                onClick={() => onChangeVariant('executive')}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  variant === 'executive'
                    ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Executive Pearl &amp; Silver
              </button>
            </div>

            {/* Preview Surface & Center-Axis Guide Controls */}
            <div className="flex items-center gap-2">
              <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800/80 rounded-md border border-slate-200 dark:border-slate-700">
                {(
                  [
                    { id: 'white', label: 'Light' },
                    { id: 'grid', label: 'Grid' },
                    { id: 'dark', label: 'Dark' },
                  ] as const
                ).map((bg) => (
                  <button
                    key={bg.id}
                    type="button"
                    onClick={() => setBackdrop(bg.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      backdrop === bg.id
                        ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {bg.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowCenterGuide((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showCenterGuide
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-transparent text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>Center Axis</span>
              </button>
            </div>
          </div>

          {/* Logo Presentation Canvas */}
          <div
            className={`relative flex-1 min-h-[460px] flex items-center justify-center p-8 sm:p-12 transition-colors ${backdropStyle}`}
          >
            <div className="relative w-full max-w-[330px]">
              <ElHamraLogoSvg
                variant={variant}
                svgRef={logoSvgRef}
                idPrefix="eho-studio"
                className="w-full h-auto drop-shadow-sm"
              />

              {/* Optional Symmetry Verification Axis Line */}
              {showCenterGuide && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-px border-l border-dashed border-blue-600"
                >
                  <span className="absolute -top-6 left-1/2 -translate-x-1/2 text-[10px] font-mono text-blue-700 dark:text-blue-400 whitespace-nowrap bg-white/90 dark:bg-slate-900/90 px-1.5 py-0.5 rounded border border-blue-200 dark:border-blue-800">
                    Axis x = 50%
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: Before vs After Comparison & Redesign Audit */}
        <div className="lg:col-span-5 bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-lg flex flex-col">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Before vs. After Redesign
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Optical centering, symmetric heraldry, and crisp vector reconstruction
            </p>
          </div>

          <div className="p-5 flex-1 flex flex-col gap-5">
            {/* Side-by-Side Comparison Strip */}
            <div className="grid grid-cols-2 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden divide-x divide-slate-200 dark:divide-slate-800">
              <div className="p-4 bg-slate-50/60 dark:bg-slate-900/40 flex flex-col items-center">
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mb-3">
                  Original Draft
                </span>
                <div className="w-28 h-32 flex items-center justify-center bg-white rounded border border-slate-200 p-1.5">
                  <img
                    src="/assets/aistudio/image_cad07d7b.png"
                    alt="Original El Hamra Oil Logo"
                    referrerPolicy="no-referrer"
                    className="max-w-full max-h-full object-contain"
                  />
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-2.5 text-center">
                  Off-center Arabic · Low-res scan
                </span>
              </div>

              <div className="p-4 bg-white dark:bg-[#0D111A] flex flex-col items-center">
                <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 font-medium mb-3">
                  Redesigned Vector
                </span>
                <div className="w-28 h-32 flex items-center justify-center bg-white rounded border border-emerald-200 p-1.5">
                  <ElHamraLogoSvg
                    variant={variant}
                    idPrefix="eho-compare"
                    className="max-w-full max-h-full"
                  />
                </div>
                <span className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-2.5 text-center font-medium">
                  ✓ Centered · Infinite Vector
                </span>
              </div>
            </div>

            {/* Design Upgrades Checklist */}
            <div className="divide-y divide-slate-200/80 dark:divide-slate-800 text-xs">
              {[
                {
                  title: 'Dead-Center Typography Alignment',
                  detail:
                    'Centered "الحمرا أويل" (Cairo ExtraBold) and "EL HAMRA OIL" (Plus Jakarta Sans) mathematically on the shield vertical axis (x = 200).',
                },
                {
                  title: 'Symmetric Heraldic Shield Geometry',
                  detail:
                    'Rebuilt the outer crest with mirrored cubic Bezier curves, clean outer border, and metallic gold/silver pinstripe — removing scan artifacts.',
                },
                {
                  title: 'Vector Storage Tank, Oil Drop & Globe',
                  detail:
                    'Replaced the pixelated photo tank with a brushed-steel vector storage tank, weld seams, vent valve, and centered cobalt oil droplet with Earth globe.',
                },
                {
                  title: 'Auto-Synced Across Well AL-54 Deliverables',
                  detail:
                    'Your selected palette automatically updates the crest inside the A4 Proposed Wellbore Sketch and the exported Excel (.xlsx) workbook.',
                },
              ].map((item) => (
                <div key={item.title} className="py-3 first:pt-0 last:pb-0">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    ✓ {item.title}
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
