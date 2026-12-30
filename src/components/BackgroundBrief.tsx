import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

const STANDARD_BRIEF = `Background
Well AL-54 was spud on 21 November & reached a total depth of 8,412’ MD (8,256’ TVD) in the Dolomite formation on 10 December using NDC-8 Rig, with 7” production casing cemented & pressure-tested on 22 December.

Key drilling & casing operations were summarized as follows:
• 12 1/4” Section: Drilled to 3,598’ MD; ran & cemented 9 5/8” surface casing with tested BOPs (Nov 21–27).
• 8 1/2” Section: Conducted 12.5 ppg EMW FIT, cured total mud losses at 3,753’ (plugged MWD) via Slick BHA LCM pills & L.C. cement plug (4,000’–3,400’), and drilled to TD at 8,412’ MD with one wiper trip at 6,610’ (30 klb overpull).
• Hole Conditioning & Logging: Freed stuck pipe at 6,544’ (2.0 hrs NPT) and resolved caved shale, tight spots & 400 bbl losses via heavy reaming and raising MW to 10.1 ppg, followed by MWD/LWD logging to TD (Dec 11–17).
• 7” Production Casing: Pulled out 1st run after holding up at 6,351’ for a conditioning trip; 2nd run (reamer shoe & RCT) reached 6,750’ (290 bbl RIH losses), cemented & pressure-tested (Dec 17–22).`;

const COMPACT_BRIEF = `Background
Well AL-54 was spudded on 21 November & reached a total depth of 8,412’ MD (8,256’ TVD) in the Dolomite formation on 10 December using NDC-8 Rig, with 7” production casing set and cemented at 6,750’ MD on 22 December.

The open-hole logs were processed by the EHO Exploration team and indicated hydrocarbon potential in:
• 8.5” Section: (Razzak Sand — perforated 6,492’ – 6,512’ MD, 20 ft).`;

export const BackgroundBrief: React.FC = () => {
  const [format, setFormat] = useState<'standard' | 'compact'>('standard');
  const [copied, setCopied] = useState(false);

  const activeText = format === 'standard' ? STANDARD_BRIEF : COMPACT_BRIEF;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback copy for restricted clipboard environments
      const textarea = document.createElement('textarea');
      textarea.value = activeText;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <section
      id="background-brief"
      className="bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Executive Background Summary
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Formatted in E&amp;P well summary report style · Ready to paste into technical reports
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div
            className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800/80 rounded-md border border-slate-200 dark:border-slate-700"
            role="group"
            aria-label="Summary Format"
          >
            <button
              type="button"
              onClick={() => setFormat('standard')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                format === 'standard'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Section Breakdown
            </button>
            <button
              type="button"
              onClick={() => setFormat('compact')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                format === 'compact'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Compact Brief
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-700 hover:bg-blue-800 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy Text'}</span>
          </button>
        </div>
      </div>

      <div className="p-5 bg-slate-50/40 dark:bg-[#0D111A]">
        <div className="max-w-4xl text-sm leading-relaxed text-slate-800 dark:text-slate-200 space-y-3">
          <div className="font-display font-semibold text-base text-slate-950 dark:text-white">
            Background
          </div>
          {format === 'standard' ? (
            <>
              <p>
                Well AL-54 was spud on 21 November &amp; reached a total depth of{' '}
                <span className="font-mono tabular-nums font-medium">8,412’ MD (8,256’ TVD)</span>{' '}
                in the Dolomite formation on 10 December using NDC-8 Rig, with 7” production casing
                cemented &amp; pressure-tested on 22 December.
              </p>
              <p className="text-slate-700 dark:text-slate-300">
                Key drilling &amp; casing operations were summarized as follows:
              </p>
              <ul className="space-y-1.5 pl-4 list-disc marker:text-slate-400">
                <li>
                  <strong className="font-semibold text-slate-900 dark:text-slate-100">
                    12 1/4” Section:
                  </strong>{' '}
                  Drilled to 3,598’ MD; ran &amp; cemented 9 5/8” surface casing with tested BOPs
                  (Nov 21–27).
                </li>
                <li>
                  <strong className="font-semibold text-slate-900 dark:text-slate-100">
                    8 1/2” Section:
                  </strong>{' '}
                  Conducted 12.5 ppg EMW FIT, cured total mud losses at 3,753’ (plugged MWD) via
                  Slick BHA LCM pills &amp; L.C. cement plug (4,000’–3,400’), and drilled to TD at
                  8,412’ MD with one wiper trip at 6,610’ (30 klb overpull).
                </li>
                <li>
                  <strong className="font-semibold text-slate-900 dark:text-slate-100">
                    Hole Conditioning &amp; Logging:
                  </strong>{' '}
                  Freed stuck pipe at 6,544’ (2.0 hrs NPT) and resolved caved shale, tight spots
                  &amp; 400 bbl losses via heavy reaming and raising MW to 10.1 ppg, followed by
                  MWD/LWD logging to TD (Dec 11–17).
                </li>
                <li>
                  <strong className="font-semibold text-slate-900 dark:text-slate-100">
                    7” Production Casing:
                  </strong>{' '}
                  Pulled out 1st run after holding up at 6,351’ for a conditioning trip; 2nd run
                  (reamer shoe &amp; RCT) reached 6,750’ (290 bbl RIH losses), cemented &amp;
                  pressure-tested (Dec 17–22).
                </li>
              </ul>
            </>
          ) : (
            <>
              <p>
                Well AL-54 was spudded on 21 November &amp; reached a total depth of{' '}
                <span className="font-mono tabular-nums font-medium">8,412’ MD (8,256’ TVD)</span>{' '}
                in the Dolomite formation on 10 December using NDC-8 Rig, with 7” production casing
                set and cemented at{' '}
                <span className="font-mono tabular-nums font-medium">6,750’ MD</span> on 22
                December.
              </p>
              <p className="text-slate-700 dark:text-slate-300">
                The open-hole logs were processed by the EHO Exploration team and indicated
                hydrocarbon potential in:
              </p>
              <ul className="space-y-1.5 pl-4 list-disc marker:text-slate-400">
                <li>
                  <strong className="font-semibold text-slate-900 dark:text-slate-100">
                    8.5” Section:
                  </strong>{' '}
                  (Razzak Sand — perforated 6,492’ – 6,512’ MD, 20 ft).
                </li>
              </ul>
            </>
          )}
        </div>
      </div>
    </section>
  );
};
