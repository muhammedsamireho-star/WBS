import React from 'react';
import { BookOpen, AlertTriangle, CheckCircle2, Layers, Sliders } from 'lucide-react';

export interface CatalogSymbolItem {
  code: string;
  nameEn: string;
  nameAr: string;
  colorHex: string;
  lineStyle: string;
  editableCell: string;
  behavior: string;
}

export const WELLBORE_CATALOG_ITEMS: CatalogSymbolItem[] = [
  {
    code: 'CASING',
    nameEn: 'Concentric Casing Strings & Cement',
    nameAr: 'أعمدة التغليف والأسمنت والـ Shoes',
    colorHex: '#0E7490',
    lineStyle: 'Solid Walls + 45° Diagonal Hatched Cement + Shoe Triangles',
    editableCell: 'Table 2 (Size / Shoe Depth)',
    behavior: 'Rescales casing walls, annular cement, shoes & callout formulas live',
  },
  {
    code: 'ESP',
    nameEn: '4-Stage ESP Assembly + Power Cable',
    nameAr: 'طلمبة الغاطسة (ESP) والكابل المدرع',
    colorHex: '#1D4ED8',
    lineStyle: 'Discharge / Pump / Intake / Seal / Motor + Copper Cable',
    editableCell: 'Table 1 (Desc / OD / Length)',
    behavior: 'Moves ESP & cable, recalculates EOT, drift clearance & submergence',
  },
  {
    code: 'SRP',
    nameEn: 'Sucker Rod Pump & Rod String',
    nameAr: 'طلمبة الـ Sucker Rod وعمود الـ Rods',
    colorHex: '#7C3AED',
    lineStyle: 'Surface Beam + Center Rod String + Insert Pump Barrel',
    editableCell: 'Table 1 (Add SRP)',
    behavior: 'Draws complete sucker rod string inside tubing down to pump barrel',
  },
  {
    code: 'PCP',
    nameEn: 'Progressing Cavity Pump (PCP)',
    nameAr: 'طلمبة الـ PCP الحلزونية',
    colorHex: '#0D9488',
    lineStyle: 'Drive Rod String + Helical Elastomer Stator',
    editableCell: 'Table 1 (Add PCP)',
    behavior: 'Draws helical stator/rotor assembly & drive rod along borehole',
  },
  {
    code: 'GLV',
    nameEn: 'Gas Lift Mandrel / Valve (SPM)',
    nameAr: 'صمام الرفع بالغاز (Gas Lift Valve)',
    colorHex: '#0891B2',
    lineStyle: 'Side Pocket Mandrel + Inward Gas Arrow',
    editableCell: 'Table 1 (Add GLV)',
    behavior: 'Places multiple gas-lift unloading & operating stations along tubing',
  },
  {
    code: 'SSSV',
    nameEn: 'Subsurface Safety Valve (TRSSSV)',
    nameAr: 'صمام الأمان تحت السطحي (SSSV)',
    colorHex: '#DC2626',
    lineStyle: 'Red Flapper Valve + Dashed Hydraulic Control Line',
    editableCell: 'Table 1 (Add SSSV)',
    behavior: 'Draws safety valve flapper + hydraulic control line to surface tree',
  },
  {
    code: 'SSD',
    nameEn: 'Sliding Side Door / Sleeve (SSD)',
    nameAr: 'الكم المنزلق (SSD — مفتوح أو مغلق)',
    colorHex: '#EA580C',
    lineStyle: 'Slotted Sleeve (Open Ports vs. Closed Bar)',
    editableCell: 'Table 1 (Toggle Open/Closed)',
    behavior: 'Visually switches between OPEN circulation ports and CLOSED sleeve',
  },
  {
    code: 'PKR',
    nameEn: 'Production Packer / TAC',
    nameAr: 'الباكر (Packer) و الـ Tubing Anchor',
    colorHex: '#1E293B',
    lineStyle: 'Dual Slips + Elastomer Seals Locked to Casing Wall',
    editableCell: 'Table 1 (Add Packer / TAC)',
    behavior: 'Seals annulus cleanly between tubing OD and production casing ID',
  },
  {
    code: 'PSN',
    nameEn: 'Pump Seating Nipple / Landing Nipple',
    nameAr: 'نبل ارتكاز الطلمبة (PSN / XN)',
    colorHex: '#D97706',
    lineStyle: 'Amber Rounded Collar',
    editableCell: 'Table 1 (PSN / Nipple)',
    behavior: 'Highlights seating depth & updates formula-linked callout',
  },
  {
    code: 'CMT',
    nameEn: 'Cement Plug (Balance / PBTD)',
    nameAr: 'سدة أسمنتية (Cement Plug)',
    colorHex: '#475569',
    lineStyle: 'Cross-Hatched Diagonal Plug Across Borehole',
    editableCell: 'Tab 3 (Barriers & Plugs)',
    behavior: 'Spans exact Top–Bottom MD on vertical, deviated & Excel sketches',
  },
  {
    code: 'CIBP',
    nameEn: 'Bridge Plug (CIBP / RBP) & Retainer',
    nameAr: 'بريدج بلج (Bridge Plug) مع غطاء أسمنت',
    colorHex: '#1E293B',
    lineStyle: 'Steel Body + Dual Slips + Optional Dump Cement Cap',
    editableCell: 'Tab 3 (Barriers & Plugs)',
    behavior: 'Isolates lower zones cleanly across production casing ID',
  },
  {
    code: 'OPEN',
    nameEn: 'Perforation — Producing (Active)',
    nameAr: 'تثقيب منتج (نشط — أخضر)',
    colorHex: '#15803D',
    lineStyle: 'Emerald Green Jet Triangles + Soft Green Band',
    editableCell: 'Tab 3 (Status = Producing)',
    behavior: 'Highlights active producing zone in emerald green',
  },
  {
    code: 'ISOL',
    nameEn: 'Perforation — Isolated / Squeezed',
    nameAr: 'تثقيب معزول / متقفل (رصاصي)',
    colorHex: '#64748B',
    lineStyle: 'Slate Gray Crossed Triangles + Gray Band',
    editableCell: 'Tab 3 (Status = Isolated)',
    behavior: 'Turns isolated/watered-out perforations slate gray on Web & Excel',
  },
];

export const EDITABLE_MANUAL_STEPS = [
  {
    step: '1',
    areaEn: 'Switch or Save Any Well',
    areaAr: 'تغيير بيانات أي بئر وحفظه',
    cells: 'Well Templates Bar + Save Well / JSON',
    autoCells: 'All Sketches & Excel Sheets',
    noteAr: 'اختر قالب جاهز أو عدّل بيانات البئر في التابات الـ 4، واحفظه في المتصفح أو صدّره كملف JSON لاستخدامه في أي وقت.',
  },
  {
    step: '2',
    areaEn: 'Add Pumps & Completion Tools',
    areaAr: 'إضافة البامبات ومعدات الكومبليشن',
    cells: 'Tab 2: ESP, SRP, PCP, GLV, SSSV, SSD, Packer, TAC, PSN',
    autoCells: 'Cumulative Top Depths & EOT',
    noteAr: 'أضف أي طلمبة أو معدة بكليك واحد، ورتّبهم فوق وتحت، وغيّر حالة الـ SSD بين Open و Closed.',
  },
  {
    step: '3',
    areaEn: 'Plugs & Isolated Gray Perfs',
    areaAr: 'الـ Plugs وعزل البيرف (اللون الرصاصي)',
    cells: 'Tab 3: Cement Plug, Bridge Plug, Perf Status',
    autoCells: 'Net Interval & Color Sync',
    noteAr: 'أضف Cement Plug أو Bridge Plug بأي عمق، ولو حوّلت أي Perforation إلى Isolated لونها هيتحول رصاصي فوراً في الويب والإكسيل.',
  },
  {
    step: '4',
    areaEn: 'Deviation Survey Trajectory',
    areaAr: 'رسم مسار البير من الـ Deviation Survey',
    cells: 'Tab 4: Paste MD · INC · AZI or Upload CSV',
    autoCells: 'TVD, N/S, E/W, VS, DLS (Min. Curvature)',
    noteAr: 'اعمل Copy/Paste لأعمدة MD و INC و AZI من الإكسيل مباشرة، وهيرسم شكل البير المائل بالـ Casings والـ Tools والـ Plan View بدقة.',
  },
  {
    step: '5',
    areaEn: 'Editable Classic Excel (.xlsx)',
    areaAr: 'تعديل ملف الإكسيل بعد التنزيل',
    cells: 'Sheet 1 Tables (Desc, Lengths, Shoes, Perfs)',
    autoCells: 'Column L Depths + Column N Formula Callouts',
    noteAr: 'كل أشكال الرسمة جوه الإكسيل قابلة للتعديل اليدوي، وكل الـ Labels مربوطة بمعادلات حية على جداول شيت 1 بالإضافة لشيت الـ Deviation Survey.',
  },
];

export const CompletionManualCatalog: React.FC = () => {
  return (
    <div className="print:hidden rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs max-w-[1260px] mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-900 text-white">
        <div className="flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-emerald-400" />
          <span className="text-xs font-bold uppercase tracking-wider">
            Completion Equipment, Plugs &amp; Directional Survey Manual
          </span>
        </div>
        <span className="text-xs font-semibold text-emerald-300" dir="rtl">
          دليل التشغيل وكتالوج المعدات والـ Plugs والـ Deviation Survey
        </span>
      </div>

      <div className="p-4 space-y-5">
        <div>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-emerald-600" />
              1. Complete Downhole Symbol &amp; Color Catalog
            </h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400" dir="rtl">
              مطابق 100% للرسم الرأسي والمائل وملف الإكسيل
            </span>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 text-left">
                  <th className="px-2.5 py-1.5 font-semibold w-16">Badge</th>
                  <th className="px-2.5 py-1.5 font-semibold">Component (EN / AR)</th>
                  <th className="px-2.5 py-1.5 font-semibold">Where to Configure</th>
                  <th className="px-2.5 py-1.5 font-semibold">Visual Behavior</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {WELLBORE_CATALOG_ITEMS.map((item) => (
                  <tr key={item.code} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-2.5 py-1.5">
                      <span
                        className="inline-flex items-center justify-center w-14 py-0.5 rounded font-mono text-[10px] font-bold text-white"
                        style={{ backgroundColor: item.colorHex }}
                      >
                        {item.code}
                      </span>
                    </td>
                    <td className="px-2.5 py-1.5">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{item.nameEn}</div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400" dir="rtl">
                        {item.nameAr}
                      </div>
                    </td>
                    <td className="px-2.5 py-1.5 font-mono text-[10.5px] font-semibold text-sky-700 dark:text-sky-400">
                      {item.editableCell}
                    </td>
                    <td className="px-2.5 py-1.5 text-slate-600 dark:text-slate-300">{item.behavior}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-sky-600" />
              2. Quick Engineering Workflow
            </h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400" dir="rtl">
              خطوات تجهيز أي بئر جديد في دقائق
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {EDITABLE_MANUAL_STEPS.map((s) => (
              <div
                key={s.step}
                className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-900 text-white dark:bg-emerald-700">
                    STEP {s.step}
                  </span>
                  <span className="text-[11px] font-bold text-slate-900 dark:text-slate-100" dir="rtl">
                    {s.areaAr}
                  </span>
                </div>
                <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  {s.areaEn}
                </div>
                <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300 pt-0.5" dir="rtl">
                  {s.noteAr}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
          <div className="flex items-start gap-2.5 p-3 rounded border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div className="text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed" dir="rtl">
              <strong className="text-emerald-800 dark:text-emerald-300">
                الـ 4 شيتات جوه ملف الإكسيل:
              </strong>{' '}
              شيت 1 (<span className="font-mono">Proposed Wellbore Sketch</span>) للرسمة والجداول المربوطة · شيت 2 (<span className="font-mono">User Manual &amp; Catalog</span>) دليل الرموز · شيت 3 (<span className="font-mono">Deviation Survey</span>) حسابات الـ Minimum Curvature كاملة · شيت 4 (<span className="font-mono">Background &amp; Operations</span>) ملخص العمليات.
            </div>
          </div>
          <div className="flex items-start gap-2.5 p-3 rounded border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed" dir="rtl">
              <strong className="text-amber-800 dark:text-amber-300">
                ملاحظة للـ Deviation Survey:
              </strong>{' '}
              لما تبعت أو تلصق الـ Deviation Survey في تاب 4، البرنامج بيحسب الـ TVD والـ North/East والـ Vertical Section والـ Dogleg Severity أوتوماتيك بمعادلة Minimum Curvature ويرسم البير بالانحراف الحقيقي.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
