export const MODEL_INPUT_SIZE = 640;

export const WASTE_CLASSES = [
  'degradable_wet',
  'plastic',
  'metal',
  'e_waste',
  'paper_cardboard',
  'glass_other',
] as const;

export type WasteClass = (typeof WASTE_CLASSES)[number];

export type BinId =
  | 'BIN_1_DEGRADABLE'
  | 'BIN_2_PLASTIC'
  | 'BIN_3_METAL'
  | 'BIN_4_EWASTE'
  | 'REJECT_CHUTE';

export type ClassThresholds = Record<WasteClass, number>;

export const DEFAULT_THRESHOLDS: ClassThresholds = {
  degradable_wet: 0.32,
  plastic: 0.35,
  metal: 0.38,
  e_waste: 0.35,
  paper_cardboard: 0.38,
  glass_other: 0.45,
};

export const CLASS_DISPLAY_NAMES: Record<WasteClass, string> = {
  degradable_wet: 'Degradable / Wet',
  plastic: 'Plastic',
  metal: 'Metal',
  e_waste: 'E-Waste',
  paper_cardboard: 'Paper / Cardboard',
  glass_other: 'Glass / Other',
};

export const BIN_ROUTING: Record<WasteClass, BinId> = {
  degradable_wet: 'BIN_1_DEGRADABLE',
  paper_cardboard: 'BIN_1_DEGRADABLE',
  plastic: 'BIN_2_PLASTIC',
  metal: 'BIN_3_METAL',
  e_waste: 'BIN_4_EWASTE',
  glass_other: 'REJECT_CHUTE',
};

export interface BinMetadata {
  id: BinId;
  label: string;
  streamSummary: string;
  accentHex: string;
  accentRgba: string;
  textClass: string;
  borderClass: string;
  dotClass: string;
  badgeClass: string;
}

export const BIN_ORDER: BinId[] = [
  'BIN_1_DEGRADABLE',
  'BIN_2_PLASTIC',
  'BIN_3_METAL',
  'BIN_4_EWASTE',
  'REJECT_CHUTE',
];

export const BIN_METADATA: Record<BinId, BinMetadata> = {
  BIN_1_DEGRADABLE: {
    id: 'BIN_1_DEGRADABLE',
    label: 'BIN_1_DEGRADABLE',
    streamSummary: 'Organics & Paper/Cardboard',
    accentHex: '#10B981',
    accentRgba: 'rgba(16, 185, 129, 0.22)',
    textClass: 'text-emerald-400',
    borderClass: 'border-emerald-500/30',
    dotClass: 'bg-emerald-400',
    badgeClass: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25',
  },
  BIN_2_PLASTIC: {
    id: 'BIN_2_PLASTIC',
    label: 'BIN_2_PLASTIC',
    streamSummary: 'Polymers & Packaging',
    accentHex: '#06B6D4',
    accentRgba: 'rgba(6, 182, 212, 0.22)',
    textClass: 'text-cyan-400',
    borderClass: 'border-cyan-500/30',
    dotClass: 'bg-cyan-400',
    badgeClass: 'bg-cyan-500/10 text-cyan-300 border-cyan-500/25',
  },
  BIN_3_METAL: {
    id: 'BIN_3_METAL',
    label: 'BIN_3_METAL',
    streamSummary: 'Ferrous & Aluminum',
    accentHex: '#94A3B8',
    accentRgba: 'rgba(148, 163, 184, 0.22)',
    textClass: 'text-slate-300',
    borderClass: 'border-slate-400/30',
    dotClass: 'bg-slate-300',
    badgeClass: 'bg-slate-400/10 text-slate-200 border-slate-400/25',
  },
  BIN_4_EWASTE: {
    id: 'BIN_4_EWASTE',
    label: 'BIN_4_EWASTE',
    streamSummary: 'Electronics & Batteries',
    accentHex: '#F59E0B',
    accentRgba: 'rgba(245, 158, 11, 0.22)',
    textClass: 'text-amber-400',
    borderClass: 'border-amber-500/30',
    dotClass: 'bg-amber-400',
    badgeClass: 'bg-amber-500/10 text-amber-300 border-amber-500/25',
  },
  REJECT_CHUTE: {
    id: 'REJECT_CHUTE',
    label: 'REJECT_CHUTE',
    streamSummary: 'Glass & Unclassified',
    accentHex: '#F43F5E',
    accentRgba: 'rgba(244, 63, 94, 0.22)',
    textClass: 'text-rose-400',
    borderClass: 'border-rose-500/30',
    dotClass: 'bg-rose-400',
    badgeClass: 'bg-rose-500/10 text-rose-300 border-rose-500/25',
  },
};

export function createEmptyBinCounts(): Record<BinId, number> {
  return {
    BIN_1_DEGRADABLE: 0,
    BIN_2_PLASTIC: 0,
    BIN_3_METAL: 0,
    BIN_4_EWASTE: 0,
    REJECT_CHUTE: 0,
  };
}
