import { useEffect, useRef, useState } from 'react';
import {
  X,
  CandlestickChart,
  AlignLeft,
  Sliders,
  Pencil,
  TrendingUp,
  Bell,
  Calendar,
  Plus,
  ChevronDown,
} from 'lucide-react';

export interface ChartSettingsConfig {
  syncTimeframes: boolean;
  rightOffset: number;
  candles: {
    colorBarsBasedOnPrevClose: boolean;
    bodyEnabled: boolean;
    upBodyColor: string;
    downBodyColor: string;
    bordersEnabled: boolean;
    upBorderColor: string;
    downBorderColor: string;
    wickEnabled: boolean;
    upWickColor: string;
    downWickColor: string;
  };
  dataModification: {
    precision: 'default' | '1' | '2' | '3' | '4';
    timezone: string;
  };
  basicStyles: {
    backgroundType: 'solid' | 'gradient';
    backgroundColor: string;
    verticalGridEnabled: boolean;
    verticalGridColor: string;
    horizontalGridEnabled: boolean;
    horizontalGridColor: string;
    paneSeparatorColor: string;
    cursorLineColor: string;
    cursorLineStyle: 'solid' | 'dashed' | 'dotted';
    watermarkMode: 'always' | 'replay' | 'off';
    watermarkColor: string;
  };
  scales: {
    textColor: string;
    fontSize: 10 | 11 | 12 | 14;
    borderColor: string;
  };
  buttons: {
    navigationVisibility: 'always' | 'hover';
    paneVisibility: 'always' | 'hover';
  };
}

export const DEFAULT_CHART_SETTINGS: ChartSettingsConfig = {
  syncTimeframes: true,
  rightOffset: 10,
  candles: {
    colorBarsBasedOnPrevClose: false,
    bodyEnabled: true,
    upBodyColor: '#ffffff',
    downBodyColor: '#131722',
    bordersEnabled: true,
    upBorderColor: '#131722',
    downBorderColor: '#131722',
    wickEnabled: true,
    upWickColor: '#131722',
    downWickColor: '#131722',
  },
  dataModification: {
    precision: 'default',
    timezone: 'UTC+7',
  },
  basicStyles: {
    backgroundType: 'solid',
    backgroundColor: '#ffffff',
    verticalGridEnabled: true,
    verticalGridColor: '#f0f3fa',
    horizontalGridEnabled: true,
    horizontalGridColor: '#f0f3fa',
    paneSeparatorColor: '#e0e3eb',
    cursorLineColor: '#2962ff',
    cursorLineStyle: 'dashed',
    watermarkMode: 'always',
    watermarkColor: '#131722',
  },
  scales: {
    textColor: '#131722',
    fontSize: 12,
    borderColor: '#e0e3eb',
  },
  buttons: {
    navigationVisibility: 'always',
    paneVisibility: 'hover',
  },
};

function clampRightOffset(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return DEFAULT_CHART_SETTINGS.rightOffset;
  return Math.min(500, Math.max(0, Math.round(num)));
}

const ROW_GRAYSCALE = [
  '#ffffff', '#e0e3eb', '#c2c5cd', '#a3a6b0', '#848791', '#676a73', '#4b4e57', '#32353d', '#1c1f26', '#0a0b0e', '#000000',
];

const ROW_PRIMARY = [
  '#f23645', '#ff9800', '#ffeb3b', '#4caf50', '#00bcd4', '#2962ff', '#673ab7', '#9c27b0', '#e91e63', '#880e4f', '#d81b60',
];

const SHADE_GROUPS: string[][] = [
  [
    '#fde8ea', '#fff3e0', '#fffde7', '#e8f5e9', '#e0f7fa', '#e3f2fd', '#ede7f6', '#f3e5f5', '#fce4ec', '#fce4ec', '#fce4ec',
    '#f9c2c6', '#ffe0b2', '#fff9c4', '#c8e6c9', '#b2ebf2', '#bbdefb', '#d1c4e9', '#e1bee7', '#f8bbd0', '#f8bbd0', '#f8bbd0',
  ],
  [
    '#f48fb1', '#ffcc80', '#fff59d', '#a5d6a7', '#80deea', '#90caf9', '#b39ddb', '#ce93d8', '#f48fb1', '#f48fb1', '#f48fb1',
    '#ef5350', '#ffa726', '#ffee58', '#66bb6a', '#26c6da', '#42a5f5', '#7e57c2', '#ab47bc', '#ec407a', '#ec407a', '#ec407a',
  ],
  [
    '#e53935', '#fb8c00', '#fdd835', '#43a047', '#00acc1', '#1e88e5', '#5e35b1', '#8e24aa', '#d81b60', '#d81b60', '#d81b60',
    '#b71c1c', '#e65100', '#f57f17', '#1b5e20', '#006064', '#0d47a1', '#311b92', '#4a148c', '#880e4f', '#880e4f', '#880e4f',
  ],
  [
    '#7f0000', '#bf360c', '#c79100', '#0d3b10', '#00363a', '#06265e', '#1d0d59', '#2e0854', '#560027', '#560027', '#560027',
  ],
];

function parseColorToHexAndAlpha(input: string): { hex: string; alpha: number } {
  const trimmed = (input || '').trim();
  if (trimmed === 'transparent') {
    return { hex: '#131722', alpha: 0 };
  }

  const rgbaMatch = trimmed.match(
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i
  );
  if (rgbaMatch) {
    const r = Math.max(0, Math.min(255, Math.round(Number(rgbaMatch[1]))));
    const g = Math.max(0, Math.min(255, Math.round(Number(rgbaMatch[2]))));
    const b = Math.max(0, Math.min(255, Math.round(Number(rgbaMatch[3]))));
    const aRaw = rgbaMatch[4] !== undefined ? Number(rgbaMatch[4]) : 1;
    const alpha = Math.max(0, Math.min(100, Math.round(aRaw * 100)));
    const toHex = (n: number) => n.toString(16).padStart(2, '0');
    return { hex: `#${toHex(r)}${toHex(g)}${toHex(b)}`, alpha };
  }

  const hexMatch = trimmed.match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (hexMatch) {
    let rawHex = hexMatch[1];
    if (rawHex.length === 3) {
      rawHex = rawHex
        .split('')
        .map((ch) => ch + ch)
        .join('');
    }
    if (rawHex.length === 8) {
      const rgb = `#${rawHex.slice(0, 6)}`;
      const aByte = parseInt(rawHex.slice(6, 8), 16);
      return { hex: rgb.toLowerCase(), alpha: Math.round((aByte / 255) * 100) };
    }
    return { hex: `#${rawHex.toLowerCase()}`, alpha: 100 };
  }

  return { hex: '#131722', alpha: 100 };
}

function buildColorOutput(hex: string, alphaPercent: number): string {
  const cleanHex = /^#[0-9a-f]{6}$/i.test(hex) ? hex.toLowerCase() : '#131722';
  const clampedAlpha = Math.max(0, Math.min(100, Math.round(alphaPercent)));
  if (clampedAlpha === 100) return cleanHex;

  const r = parseInt(cleanHex.slice(1, 3), 16);
  const g = parseInt(cleanHex.slice(3, 5), 16);
  const b = parseInt(cleanHex.slice(5, 7), 16);
  const a = Number((clampedAlpha / 100).toFixed(2));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

interface SwatchPopoverProps {
  color: string;
  onChange: (nextColor: string) => void;
}

function SwatchPopover({ color, onChange }: SwatchPopoverProps) {
  const initial = parseColorToHexAndAlpha(color);
  const [selectedHex, setSelectedHex] = useState<string>(initial.hex);
  const [opacity, setOpacity] = useState<number>(initial.alpha);
  const customInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const parsed = parseColorToHexAndAlpha(color);
    setSelectedHex(parsed.hex);
    setOpacity(parsed.alpha);
  }, [color]);

  const commit = (hexVal: string, alphaVal: number) => {
    onChange(buildColorOutput(hexVal, alphaVal));
  };

  const renderTile = (swatchHex: string, keyPrefix: string) => {
    const isSelected = selectedHex.toLowerCase() === swatchHex.toLowerCase();
    return (
      <button
        key={keyPrefix}
        type="button"
        title={swatchHex}
        onClick={() => {
          setSelectedHex(swatchHex);
          commit(swatchHex, opacity);
        }}
        style={{ backgroundColor: swatchHex }}
        className={`w-5 h-5 rounded-[3px] cursor-pointer transition-transform ${
          swatchHex.toLowerCase() === '#ffffff' ? 'border border-[#d1d4dc]' : ''
        } ${
          isSelected
            ? 'ring-2 ring-[#2962ff] ring-offset-1 z-10'
            : 'hover:scale-110'
        }`}
      />
    );
  };

  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      className="absolute left-0 top-full mt-2 z-[70] w-[276px] bg-white border border-[#e0e3eb] rounded-xl shadow-[0_12px_32px_rgba(0,0,0,0.14)] p-3.5 text-[#131722] select-none"
    >
      <div className="grid grid-cols-11 gap-1 mb-2">
        {ROW_GRAYSCALE.map((hex, i) => renderTile(hex, `gray_${i}`))}
      </div>

      <div className="grid grid-cols-11 gap-1 mb-3">
        {ROW_PRIMARY.map((hex, i) => renderTile(hex, `pri_${i}`))}
      </div>

      <div className="space-y-2.5">
        {SHADE_GROUPS.map((group, gIdx) => (
          <div key={`grp_${gIdx}`} className="grid grid-cols-11 gap-1">
            {group.map((hex, i) => renderTile(hex, `g${gIdx}_${i}`))}
          </div>
        ))}
      </div>

      <div className="border-t border-[#e0e3eb] my-3" />

      <div className="mb-2.5">
        <button
          type="button"
          title="Chọn màu tùy chỉnh"
          onClick={() => customInputRef.current?.click()}
          className="w-7 h-7 rounded-md hover:bg-[#f0f3fa] flex items-center justify-center text-[#131722] cursor-pointer"
        >
          <Plus size={16} />
        </button>
        <input
          ref={customInputRef}
          type="color"
          value={selectedHex}
          onChange={(e) => {
            const nextHex = e.target.value.toLowerCase();
            setSelectedHex(nextHex);
            commit(nextHex, opacity);
          }}
          className="sr-only"
        />
      </div>

      <div className="space-y-1.5">
        <div className="text-[11px] text-gray-500 font-medium">Opacity</div>
        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 h-4 flex items-center">
            <div
              className="w-full h-2.5 rounded-full border border-[#d1d4dc]"
              style={{
                backgroundImage:
                  'linear-gradient(45deg, #d1d4dc 25%, transparent 25%), linear-gradient(-45deg, #d1d4dc 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #d1d4dc 75%), linear-gradient(-45deg, transparent 75%, #d1d4dc 75%)',
                backgroundSize: '8px 8px',
                backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0',
              }}
            />
            <div
              className="pointer-events-none absolute inset-y-1 left-0 right-0 rounded-full"
              style={{
                background: `linear-gradient(to right, rgba(255,255,255,0), ${selectedHex})`,
              }}
            />
            <input
              type="range"
              min={0}
              max={100}
              value={opacity}
              onChange={(e) => {
                const nextAlpha = Number(e.target.value);
                setOpacity(nextAlpha);
                commit(selectedHex, nextAlpha);
              }}
              className="absolute inset-0 w-full opacity-0 cursor-pointer"
            />
            <div
              className="pointer-events-none absolute w-3.5 h-3.5 rounded-full bg-white border-2 border-[#131722] shadow -translate-x-1/2"
              style={{ left: `${opacity}%` }}
            />
          </div>

          <div className="flex items-center border border-[#d1d4dc] rounded-md px-1.5 py-0.5 bg-white">
            <input
              type="number"
              min={0}
              max={100}
              value={opacity}
              onChange={(e) => {
                const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                setOpacity(val);
                commit(selectedHex, val);
              }}
              className="w-9 text-right text-xs font-mono focus:outline-none bg-transparent"
            />
            <span className="text-[11px] text-gray-500 ml-0.5">%</span>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ChartSettingsModalProps {
  isOpen: boolean;
  value: ChartSettingsConfig;
  onClose: () => void;
  onApply: (next: ChartSettingsConfig) => void;
}

type NavSection =
  | 'symbol'
  | 'status_line'
  | 'scales_and_lines'
  | 'canvas'
  | 'trading'
  | 'alerts'
  | 'events';

const SIDEBAR_ITEMS: { id: NavSection; label: string; icon: any }[] = [
  { id: 'symbol', label: 'Symbol', icon: CandlestickChart },
  { id: 'status_line', label: 'Status line', icon: AlignLeft },
  { id: 'scales_and_lines', label: 'Scales and lines', icon: Sliders },
  { id: 'canvas', label: 'Canvas', icon: Pencil },
  { id: 'trading', label: 'Trading', icon: TrendingUp },
  { id: 'alerts', label: 'Alerts', icon: Bell },
  { id: 'events', label: 'Events', icon: Calendar },
];

export default function ChartSettingsModal({
  isOpen,
  value,
  onClose,
  onApply,
}: ChartSettingsModalProps) {
  const [activeSection, setActiveSection] = useState<NavSection>('symbol');
  const [draft, setDraft] = useState<ChartSettingsConfig>(value);
  const [openPickerKey, setOpenPickerKey] = useState<string | null>(null);
  const [showTemplateDropdown, setShowTemplateDropdown] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const cloned = JSON.parse(JSON.stringify(value));
      cloned.rightOffset = clampRightOffset(cloned.rightOffset);
      setDraft(cloned);
      setOpenPickerKey(null);
      setShowTemplateDropdown(false);
    }
  }, [isOpen, value]);

  if (!isOpen) return null;

  const ColorSwatchButton = ({
    pickerKey,
    color,
    onChange,
    title,
  }: {
    pickerKey: string;
    color: string;
    onChange: (nextColor: string) => void;
    title?: string;
  }) => {
    const isOpenPopover = openPickerKey === pickerKey;
    const parsed = parseColorToHexAndAlpha(color);

    return (
      <div className="relative inline-block">
        <button
          type="button"
          title={title || `${parsed.hex} (${parsed.alpha}%)`}
          onClick={(e) => {
            e.stopPropagation();
            setOpenPickerKey(isOpenPopover ? null : pickerKey);
          }}
          className={`w-7 h-6 rounded-[4px] border flex items-center justify-center cursor-pointer transition-all ${
            isOpenPopover
              ? 'border-[#2962ff] ring-2 ring-[#2962ff]/30'
              : 'border-[#d1d4dc] hover:border-gray-400'
          }`}
          style={{
            backgroundImage:
              'linear-gradient(45deg, #e5e7eb 25%, transparent 25%), linear-gradient(-45deg, #e5e7eb 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e5e7eb 75%), linear-gradient(-45deg, transparent 75%, #e5e7eb 75%)',
            backgroundSize: '8px 8px',
            backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0',
          }}
        >
          <span
            className="w-full h-full rounded-[3px] block"
            style={{ backgroundColor: color }}
          />
        </button>

        {isOpenPopover && <SwatchPopover color={color} onChange={onChange} />}
      </div>
    );
  };

  return (
    <div
      onMouseDown={() => {
        setOpenPickerKey(null);
        onClose();
      }}
      className="fixed inset-0 z-50 bg-black/25 flex items-center justify-center p-4"
    >
      <div
        onMouseDown={(e) => {
          e.stopPropagation();
          setOpenPickerKey(null);
          setShowTemplateDropdown(false);
        }}
        className="w-full max-w-2xl bg-white border border-[#e0e3eb] rounded-2xl shadow-2xl overflow-visible text-[#131722] flex flex-col h-[540px] max-h-[90vh]"
      >
        {/* TOP HEADER */}
        <div className="h-14 px-6 flex items-center justify-between shrink-0">
          <h2 className="text-lg font-bold text-[#131722]">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[#f0f3fa] text-gray-500 hover:text-[#131722] cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* MAIN SPLIT CONTENT */}
        <div className="flex flex-1 min-h-0 px-4 gap-5 overflow-visible">
          {/* LEFT SIDEBAR */}
          <div className="w-44 flex flex-col justify-between pb-2 shrink-0">
            <nav className="space-y-1">
              {SIDEBAR_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveSection(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#f0f3fa] text-[#131722] font-semibold'
                        : 'text-[#131722]/85 hover:bg-[#f8f9fd]'
                    }`}
                  >
                    <Icon size={16} strokeWidth={1.75} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="relative pt-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowTemplateDropdown((v) => !v);
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#d1d4dc] hover:bg-[#f0f3fa] text-xs font-medium cursor-pointer"
              >
                <span>Template</span>
                <ChevronDown size={14} className="text-gray-500" />
              </button>

              {showTemplateDropdown && (
                <div
                  onMouseDown={(e) => e.stopPropagation()}
                  className="absolute bottom-11 left-0 w-48 bg-white border border-[#e0e3eb] rounded-lg shadow-xl py-1 z-50 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setDraft(JSON.parse(JSON.stringify(DEFAULT_CHART_SETTINGS)));
                      setShowTemplateDropdown(false);
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-[#f0f3fa] cursor-pointer"
                  >
                    Reset to Default
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraft((d) => ({
                        ...d,
                        candles: {
                          ...d.candles,
                          upBodyColor: '#089981',
                          downBodyColor: '#f23645',
                          upBorderColor: '#089981',
                          downBorderColor: '#f23645',
                          upWickColor: '#089981',
                          downWickColor: '#f23645',
                        },
                      }));
                      setShowTemplateDropdown(false);
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-[#f0f3fa] cursor-pointer"
                  >
                    Green / Red Candles
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT OPTIONS PANE */}
          <div className="flex-1 overflow-visible pr-2 pb-4 text-[13px] space-y-6">
            {activeSection === 'symbol' && (
              <>
                <div className="space-y-4">
                  <div className="text-[11px] font-semibold tracking-wider text-gray-400 uppercase">
                    Candles
                  </div>

                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.candles.colorBarsBasedOnPrevClose}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          candles: { ...d.candles, colorBarsBasedOnPrevClose: e.target.checked },
                        }))
                      }
                      className="w-4 h-4 accent-[#131722] rounded cursor-pointer"
                    />
                    <span>Color bars based on previous close</span>
                  </label>

                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.candles.bodyEnabled}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            candles: { ...d.candles, bodyEnabled: e.target.checked },
                          }))
                        }
                        className="w-4 h-4 accent-[#131722] rounded cursor-pointer"
                      />
                      <span>Body</span>
                    </label>
                    <div className="flex items-center gap-2.5">
                      <ColorSwatchButton
                        pickerKey="body_up"
                        title="Nến tăng (Body)"
                        color={draft.candles.upBodyColor}
                        onChange={(c) =>
                          setDraft((d) => ({
                            ...d,
                            candles: { ...d.candles, upBodyColor: c },
                          }))
                        }
                      />
                      <ColorSwatchButton
                        pickerKey="body_down"
                        title="Nến giảm (Body)"
                        color={draft.candles.downBodyColor}
                        onChange={(c) =>
                          setDraft((d) => ({
                            ...d,
                            candles: { ...d.candles, downBodyColor: c },
                          }))
                        }
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.candles.bordersEnabled}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            candles: { ...d.candles, bordersEnabled: e.target.checked },
                          }))
                        }
                        className="w-4 h-4 accent-[#131722] rounded cursor-pointer"
                      />
                      <span>Borders</span>
                    </label>
                    <div className="flex items-center gap-2.5">
                      <ColorSwatchButton
                        pickerKey="border_up"
                        title="Viền nến tăng (Borders)"
                        color={draft.candles.upBorderColor}
                        onChange={(c) =>
                          setDraft((d) => ({
                            ...d,
                            candles: { ...d.candles, upBorderColor: c },
                          }))
                        }
                      />
                      <ColorSwatchButton
                        pickerKey="border_down"
                        title="Viền nến giảm (Borders)"
                        color={draft.candles.downBorderColor}
                        onChange={(c) =>
                          setDraft((d) => ({
                            ...d,
                            candles: { ...d.candles, downBorderColor: c },
                          }))
                        }
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.candles.wickEnabled}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            candles: { ...d.candles, wickEnabled: e.target.checked },
                          }))
                        }
                        className="w-4 h-4 accent-[#131722] rounded cursor-pointer"
                      />
                      <span>Wick</span>
                    </label>
                    <div className="flex items-center gap-2.5">
                      <ColorSwatchButton
                        pickerKey="wick_up"
                        title="Bấc nến tăng (Wick)"
                        color={draft.candles.upWickColor}
                        onChange={(c) =>
                          setDraft((d) => ({
                            ...d,
                            candles: { ...d.candles, upWickColor: c },
                          }))
                        }
                      />
                      <ColorSwatchButton
                        pickerKey="wick_down"
                        title="Bấc nến giảm (Wick)"
                        color={draft.candles.downWickColor}
                        onChange={(c) =>
                          setDraft((d) => ({
                            ...d,
                            candles: { ...d.candles, downWickColor: c },
                          }))
                        }
                      />
                    </div>
                  </div>
                </div>

                <div className="border-t border-[#e0e3eb]" />

                <div className="space-y-4">
                  <div className="text-[11px] font-semibold tracking-wider text-gray-400 uppercase">
                    Data modification
                  </div>

                  <div className="flex items-center justify-between">
                    <span>Precision</span>
                    <select
                      value={draft.dataModification.precision}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          dataModification: {
                            ...d.dataModification,
                            precision: e.target.value as ChartSettingsConfig['dataModification']['precision'],
                          },
                        }))
                      }
                      className="w-48 px-3 py-1.5 border border-[#d1d4dc] rounded-md bg-white text-xs focus:outline-none focus:border-[#2962ff]"
                    >
                      <option value="default">Default</option>
                      <option value="1">0.1</option>
                      <option value="2">0.01</option>
                      <option value="3">0.001</option>
                      <option value="4">0.0001</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-between">
                    <span>Timezone</span>
                    <select
                      value={draft.dataModification.timezone}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          dataModification: { ...d.dataModification, timezone: e.target.value },
                        }))
                      }
                      className="w-48 px-3 py-1.5 border border-[#d1d4dc] rounded-md bg-white text-xs focus:outline-none focus:border-[#2962ff]"
                    >
                      <option value="UTC+7">(UTC+7) Bangkok / HCM</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            {activeSection === 'canvas' && (
              <div className="space-y-4">
                <div className="text-[11px] font-semibold tracking-wider text-gray-400 uppercase">
                  Chart basic styles
                </div>

                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.syncTimeframes}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        syncTimeframes: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-[#131722] rounded cursor-pointer"
                  />
                  <span>Sync timeframe across all panes</span>
                </label>

                <div className="flex items-center justify-between">
                  <span>Background</span>
                  <div className="flex items-center gap-2">
                    <select
                      value={draft.basicStyles.backgroundType}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          basicStyles: {
                            ...d.basicStyles,
                            backgroundType: e.target.value as 'solid' | 'gradient',
                          },
                        }))
                      }
                      className="w-36 px-2.5 py-1.5 border border-[#d1d4dc] rounded-md bg-white text-xs"
                    >
                      <option value="solid">Solid</option>
                      <option value="gradient">Gradient</option>
                    </select>
                    <ColorSwatchButton
                      pickerKey="bg_color"
                      color={draft.basicStyles.backgroundColor}
                      onChange={(c) =>
                        setDraft((d) => ({
                          ...d,
                          basicStyles: { ...d.basicStyles, backgroundColor: c },
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.basicStyles.verticalGridEnabled}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          basicStyles: { ...d.basicStyles, verticalGridEnabled: e.target.checked },
                        }))
                      }
                      className="w-4 h-4 accent-[#131722] rounded cursor-pointer"
                    />
                    <span>Vertical grid lines</span>
                  </label>
                  <ColorSwatchButton
                    pickerKey="vgrid_color"
                    color={draft.basicStyles.verticalGridColor}
                    onChange={(c) =>
                      setDraft((d) => ({
                        ...d,
                        basicStyles: { ...d.basicStyles, verticalGridColor: c },
                      }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.basicStyles.horizontalGridEnabled}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          basicStyles: { ...d.basicStyles, horizontalGridEnabled: e.target.checked },
                        }))
                      }
                      className="w-4 h-4 accent-[#131722] rounded cursor-pointer"
                    />
                    <span>Horizontal grid lines</span>
                  </label>
                  <ColorSwatchButton
                    pickerKey="hgrid_color"
                    color={draft.basicStyles.horizontalGridColor}
                    onChange={(c) =>
                      setDraft((d) => ({
                        ...d,
                        basicStyles: { ...d.basicStyles, horizontalGridColor: c },
                      }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between">
                  <span>Watermark</span>
                  <div className="flex items-center gap-2">
                    <select
                      value={draft.basicStyles.watermarkMode}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          basicStyles: {
                            ...d.basicStyles,
                            watermarkMode: e.target.value as 'always' | 'replay' | 'off',
                          },
                        }))
                      }
                      className="w-36 px-2.5 py-1.5 border border-[#d1d4dc] rounded-md bg-white text-xs"
                    >
                      <option value="always">Always visible</option>
                      <option value="replay">Replay mode</option>
                      <option value="off">Hidden</option>
                    </select>
                    <ColorSwatchButton
                      pickerKey="watermark_color"
                      color={draft.basicStyles.watermarkColor}
                      onChange={(c) =>
                        setDraft((d) => ({
                          ...d,
                          basicStyles: { ...d.basicStyles, watermarkColor: c },
                        }))
                      }
                    />
                  </div>
                </div>
              </div>
            )}

            {activeSection === 'scales_and_lines' && (
              <div className="space-y-4">
                <div className="text-[11px] font-semibold tracking-wider text-gray-400 uppercase">
                  Scales
                </div>

                <div className="flex items-center justify-between">
                  <span>Text</span>
                  <div className="flex items-center gap-2">
                    <ColorSwatchButton
                      pickerKey="scale_text_color"
                      color={draft.scales.textColor}
                      onChange={(c) =>
                        setDraft((d) => ({
                          ...d,
                          scales: { ...d.scales, textColor: c },
                        }))
                      }
                    />
                    <select
                      value={draft.scales.fontSize}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          scales: {
                            ...d.scales,
                            fontSize: Number(e.target.value) as 10 | 11 | 12 | 14,
                          },
                        }))
                      }
                      className="w-24 px-2.5 py-1.5 border border-[#d1d4dc] rounded-md bg-white text-xs"
                    >
                      <option value={10}>10</option>
                      <option value={11}>11</option>
                      <option value={12}>12</option>
                      <option value={14}>14</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span>Lines</span>
                  <ColorSwatchButton
                    pickerKey="scale_line_color"
                    color={draft.scales.borderColor}
                    onChange={(c) =>
                      setDraft((d) => ({
                        ...d,
                        scales: { ...d.scales, borderColor: c },
                      }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between">
                  <span>Right offset (bars)</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={500}
                      step={1}
                      value={draft.rightOffset}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const parsed = raw === '' ? 0 : clampRightOffset(raw);
                        setDraft((d) => ({
                          ...d,
                          rightOffset: parsed,
                        }));
                      }}
                      className="w-24 px-2.5 py-1.5 border border-[#d1d4dc] rounded-md bg-white text-xs font-mono text-right focus:outline-none focus:border-[#2962ff]"
                    />
                  </div>
                </div>
              </div>
            )}

            {activeSection !== 'symbol' &&
              activeSection !== 'canvas' &&
              activeSection !== 'scales_and_lines' && (
                <div className="py-10 text-center text-gray-400 text-xs">
                  Mục này đang dùng cấu hình mặc định của ISAN PRO.
                </div>
              )}
          </div>
        </div>

        {/* BOTTOM FOOTER */}
        <div className="h-16 px-6 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-lg border border-[#d1d4dc] hover:bg-[#f0f3fa] text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onApply({
                ...draft,
                rightOffset: clampRightOffset(draft.rightOffset),
              });
              onClose();
            }}
            className="px-6 py-2 rounded-lg bg-[#131722] hover:bg-[#2a2e39] text-white text-xs font-semibold cursor-pointer"
          >
            Ok
          </button>
        </div>
      </div>
    </div>
  );
}