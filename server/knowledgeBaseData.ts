export interface SeedDocument {
  id: string;
  title: string;
  originalName: string;
  fileType: string;
  category: string;
  summary: string;
  chunks: Array<{
    title: string;
    content: string;
    metadata: {
      section: string;
      standardCode: string;
      hazardType: string;
    };
  }>;
}

export const INITIAL_KNOWLEDGE_DOCUMENTS: SeedDocument[] = [
  {
    id: 'doc-osha-1910-138',
    title: 'OSHA 1910.138 — Hand Protection & Gloves Regulatory Standard',
    originalName: 'OSHA_1910_138_Hand_Protection.pdf',
    fileType: 'pdf',
    category: 'OSHA Standards',
    summary: 'Federal OSHA standard regulating employer obligations for hand protection, selection criteria based on chemical, puncture, and laceration hazards, and non-compliance penalties.',
    chunks: [
      {
        title: 'OSHA 1910.138(a) — General Hand Protection Requirement',
        content: 'Employers shall select and require employees to use appropriate hand protection when employees\' hands are exposed to hazards such as those from skin absorption of harmful substances, severe cuts or lacerations, severe abrasions, punctures, chemical burns, thermal burns, and harmful temperature extremes. Operating machinery or handling materials with bare, unprotected hands in designated industrial zones is a direct violation of 29 CFR 1910.138(a).',
        metadata: {
          section: '1910.138(a)',
          standardCode: 'OSHA 1910.138',
          hazardType: 'Punctures, chemical absorption, mechanical cuts'
        }
      },
      {
        title: 'OSHA 1910.138(b) — Selection Criteria & Grip Specifications',
        content: 'Employers shall base the selection of the appropriate hand protection on an evaluation of the performance characteristics of the hand protection relative to the task(s) to be performed, conditions present, duration of use, and the hazards and potential hazards identified. Gloves must provide ANSI/ISEA 105 cut resistance Level A3 or higher in fabrication areas, and chemical-impermeable nitrile or neoprene when handling solvents or hazardous fluids.',
        metadata: {
          section: '1910.138(b)',
          standardCode: 'OSHA 1910.138',
          hazardType: 'Chemical permeability, blade lacerations'
        }
      },
      {
        title: 'Corrective Action Protocol — Unprotected Bare Hands',
        content: 'Mandated Corrective Action: Any personnel detected on the factory floor or active construction deck without mandated hand protection must immediately halt hazardous tasks (Timeframe: 0 hours / Immediate). Supervisor must issue task-appropriate gloves (ANSI Cut Level A3+ or Chemical resistant), conduct a 5-minute toolbox safety briefing, and log the violation in the OSHA Form 301 incident log.',
        metadata: {
          section: 'Enforcement & Compliance',
          standardCode: 'OSHA 1910.138',
          hazardType: 'Immediate work stoppage hazard'
        }
      }
    ]
  },
  {
    id: 'doc-osha-1910-135',
    title: 'OSHA 1910.135 — Head Protection & Industrial Hard Hats',
    originalName: 'OSHA_1910_135_Head_Protection.pdf',
    fileType: 'pdf',
    category: 'OSHA Standards',
    summary: 'Occupational safety requirements for protective helmets in industrial zones with falling object hazards or electrical shock exposure.',
    chunks: [
      {
        title: 'OSHA 1910.135(a)(1) — Mandatory Hard Hat Areas',
        content: 'The employer shall ensure that each affected employee wears a protective helmet when working in areas where there is a potential for injury to the head from falling objects, suspended loads, swinging booms, overhead crane operations, or structural framework erection. Failure to wear an approved Type I or Type II helmet in designated zones constitutes a Critical Class A safety violation.',
        metadata: {
          section: '1910.135(a)(1)',
          standardCode: 'OSHA 1910.135',
          hazardType: 'Traumatic brain injury, falling objects'
        }
      },
      {
        title: 'OSHA 1910.135(b) — Criteria for Protective Helmets (ANSI Z89.1)',
        content: 'Head protection must comply with ANSI/ISEA Z89.1 "American National Standard for Industrial Head Protection". Class G (General) helmets reduce danger of contact with low-voltage conductors (tested to 2,200V). Class E (Electrical) helmets reduce danger of contact with higher-voltage conductors (tested to 20,000V). Helmets past their 5-year shell lifespan or subjected to impact must be retired immediately.',
        metadata: {
          section: '1910.135(b)',
          standardCode: 'ANSI Z89.1',
          hazardType: 'Electrical shock, impact penetration'
        }
      },
      {
        title: 'Corrective Action Protocol — Missing Safety Helmet',
        content: 'Immediate Intervention: Stop worker immediately and restrict from entering active site perimeter until an ANSI Z89.1 certified Type I or Type II helmet is secured with chin strap properly fastened. Mandatory safety briefing and formal non-compliance notice to subcontractor.',
        metadata: {
          section: 'Enforcement Protocol',
          standardCode: 'OSHA 1910.135',
          hazardType: 'Critical impact hazard'
        }
      }
    ]
  },
  {
    id: 'doc-ansi-isea-107',
    title: 'ANSI/ISEA 107-2020 — High-Visibility Safety Apparel & Vests',
    originalName: 'ANSI_ISEA_107_High_Visibility_Apparel.pdf',
    fileType: 'pdf',
    category: 'PPE Specifications',
    summary: 'Standard for high-visibility safety apparel and headwear, designating performance classes (Class 1, 2, 3) based on vehicle speeds and worker proximity to moving equipment.',
    chunks: [
      {
        title: 'ANSI/ISEA 107 Section 4 — High-Visibility Performance Class 2 & 3',
        content: 'Class 2 apparel is required for workers in close proximity to traffic moving at speeds exceeding 25 mph, industrial forklift aisles, and low-light logistics yards. Class 2 requires at least 775 sq inches of fluorescent background material and 201 sq inches of retroreflective material with 360-degree visibility. Class 3 is required for high-risk highway construction and vehicle operating speeds over 50 mph.',
        metadata: {
          section: 'Section 4.1',
          standardCode: 'ANSI/ISEA 107-2020',
          hazardType: 'Struck-by moving equipment, low-light collision'
        }
      },
      {
        title: 'Corrective Action Protocol — Missing High-Visibility Vest',
        content: 'Immediate Intervention: Provide fluorescent neon-yellow or orange reflective vest with minimum 2-inch wide retroreflective tape compliant with ANSI/ISEA 107 Class 2. Worker is prohibited from walking across active traffic pathways or heavy machine operating zones until vest is donned.',
        metadata: {
          section: 'Corrective Protocol',
          standardCode: 'ANSI/ISEA 107',
          hazardType: 'Crush hazard, struck-by machine'
        }
      }
    ]
  },
  {
    id: 'doc-osha-1910-136',
    title: 'OSHA 1910.136 — Occupational Foot Protection & Steel-Toe Boots',
    originalName: 'OSHA_1910_136_Foot_Protection.pdf',
    fileType: 'pdf',
    category: 'OSHA Standards',
    summary: 'Mandatory protective footwear standards complying with ASTM F2413 in environments with rolling heavy objects, sharp piercing debris, and electrical hazards.',
    chunks: [
      {
        title: 'OSHA 1910.136(a) — General Requirement for Protective Footwear',
        content: 'The employer shall ensure that each affected employee uses protective footwear when working in areas where there is a danger of foot injuries due to falling or rolling objects, or objects piercing the sole, or where such employee\'s feet are exposed to electrical hazards. All footwear must meet ASTM F2413 impact (I/75) and compression (C/75) resistance ratings.',
        metadata: {
          section: '1910.136(a)',
          standardCode: 'OSHA 1910.136 / ASTM F2413',
          hazardType: 'Crushing injury, puncture wounds'
        }
      },
      {
        title: 'Corrective Action Protocol — Non-Compliant Footwear',
        content: 'Immediate Intervention: Remove worker from loading bay and material storage zone. Supply temporary steel-toe slip-on overshoes or require worker to equip ASTM F2413 approved puncture-resistant boots before re-entry.',
        metadata: {
          section: 'Corrective Protocol',
          standardCode: 'OSHA 1910.136',
          hazardType: 'Foot crush and sole perforation'
        }
      }
    ]
  },
  {
    id: 'doc-osha-1910-133',
    title: 'OSHA 1910.133 — Eye & Face Protection Standards',
    originalName: 'OSHA_1910_133_Eye_Face_Protection.pdf',
    fileType: 'pdf',
    category: 'OSHA Standards',
    summary: 'Criteria and mandate for safety goggles, face shields, and welding filters meeting ANSI Z87.1 for protection against flying fragments, splashes, and optical radiation.',
    chunks: [
      {
        title: 'OSHA 1910.133(a) — General Requirement for Eye Protection',
        content: 'The employer shall ensure that each affected employee uses appropriate eye or face protection when exposed to eye or face hazards from flying particles, molten metal, liquid chemicals, acids or caustic liquids, chemical gases or vapors, or potentially injurious light radiation. Protective eye and face protection devices must comply with ANSI/ISEA Z87.1.',
        metadata: {
          section: '1910.133(a)',
          standardCode: 'OSHA 1910.133 / ANSI Z87.1',
          hazardType: 'Corneal abrasions, chemical blindness, flying fragments'
        }
      },
      {
        title: 'Corrective Action Protocol — Missing Eye Protection',
        content: 'Immediate Intervention: Provide ANSI Z87.1 approved anti-fog safety spectacles with side shields or indirect-vented chemical splash goggles before grinding, cutting, or chemical decanting operations resume.',
        metadata: {
          section: 'Corrective Protocol',
          standardCode: 'OSHA 1910.133',
          hazardType: 'Permanent vision loss hazard'
        }
      }
    ]
  },
  {
    id: 'doc-safeguard-sop-2026',
    title: 'SafeGuard Vision Enterprise Safety Operating Procedure (SOP-EHS-2026)',
    originalName: 'SafeGuard_Enterprise_Safety_SOP_2026.docx',
    fileType: 'docx',
    category: 'Company Policy',
    summary: 'Enterprise standard operating procedure for workplace hazard grading, AI inspection escalation ladders, mandatory response times, and safety officer digital sign-off protocols.',
    chunks: [
      {
        title: 'Section 3.2 — Hazard Grading & Escalation Ladder',
        content: 'All detected violations are categorized into four standardized severity tiers: Critical (e.g. missing helmet under suspended loads, unharnessed work at height), High (e.g. missing gloves during mechanical fabrication, missing reflective vest in forklift lanes), Medium (e.g. footwear non-compliance in low-hazard transit), and Low (e.g. slightly worn equipment tag). Critical violations require immediate work stoppage within 0 minutes. High violations mandate rectification within 2 hours. Repeat infractions within 30 days trigger mandatory supervisory safety recertification.',
        metadata: {
          section: 'SOP 3.2',
          standardCode: 'SafeGuard-EHS-01',
          hazardType: 'Operational governance'
        }
      },
      {
        title: 'Section 7.4 — AI Safety Inspection Documentation & Auditing Protocol',
        content: 'All workplace media analyzed by SafeGuard Vision must generate an official 8-Section Comprehensive Inspection Document. Reports must detail equipment-wise compliance, exact bounding coordinates, OSHA standard citations, and digital supervisor sign-offs. These documents serve as official legal records for OSHA VPP (Voluntary Protection Programs) and ISO 45001 occupational health audits.',
        metadata: {
          section: 'SOP 7.4',
          standardCode: 'SafeGuard-EHS-02',
          hazardType: 'Audit and legal compliance'
        }
      }
    ]
  }
];
