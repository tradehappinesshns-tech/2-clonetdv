import { type CandlestickData, type Time } from 'lightweight-charts';

export interface CandleWithVolume extends CandlestickData<Time> {
  volume?: number;
  tick_volume?: number;
  tickVolume?: number;
  real_volume?: number;
  vol?: number;
}

export interface VsaConfig {
  enabled: boolean;
  lengthVolumeMA: number;

  // Tỷ lệ so với Volume MA (RMA)
  ratioUltraVolume: number;    // 2.2
  ratioVeryHighVolume: number; // 1.8
  ratioHighVolume: number;     // 1.2
  ratioNormalVolume: number;   // 0.8
  ratioLowVolume: number;      // 0.4

  // Ultra High (Tím / Blue)
  showUltra: boolean;
  colorUltraUp: string;        // rgb(53, 163, 253)
  colorUltraDown: string;      // #e02fff

  // Very High (Xanh / Đỏ)
  showVeryHigh: boolean;
  colorVeryHighUp: string;     // #008000
  colorVeryHighDown: string;   // #ff0000

  // Các mức Volume khác
  showHigh: boolean;
  colorHigh: string;

  showNormal: boolean;
  colorNormal: string;

  showLow: boolean;
  colorLow: string;

  showVeryLow: boolean;
  colorVeryLow: string;
}

export const DEFAULT_VSA_CONFIG: VsaConfig = {
  enabled: true,
  lengthVolumeMA: 20,

  ratioUltraVolume: 2.2,
  ratioVeryHighVolume: 1.8,
  ratioHighVolume: 1.2,
  ratioNormalVolume: 0.8,
  ratioLowVolume: 0.4,

  showUltra: true,
  colorUltraUp: 'rgb(53, 163, 253)',
  colorUltraDown: '#e02fff',

  showVeryHigh: true,
  colorVeryHighUp: '#008000',
  colorVeryHighDown: '#ff0000',

  showHigh: false,
  colorHigh: '#ff9800',

  showNormal: false,
  colorNormal: '#008000',

  showLow: false,
  colorLow: '#2196f3',

  showVeryLow: false,
  colorVeryLow: '#c0c0c0',
};

function extractVolume(c: CandleWithVolume): number {
  const raw =
    c.volume ??
    c.tick_volume ??
    c.tickVolume ??
    c.real_volume ??
    c.vol ??
    0;
  return Number(raw) || 0;
}

/**
 * Tô màu nến VSA Wyckoff chuẩn 100% theo tick_volume thật từ MT5
 * Công thức RMA(volume, 20) giống hệt Pine Script v6
 */
export function applyVsaBarColors(
  candles: CandleWithVolume[],
  config: VsaConfig = DEFAULT_VSA_CONFIG
): CandlestickData<Time>[] {
  if (!candles || candles.length === 0) return [];

  if (!config.enabled) {
    return candles.map(({ time, open, high, low, close }) => ({
      time,
      open,
      high,
      low,
      close,
    }));
  }

  let prevVolumeMA = extractVolume(candles[0]);

  return candles.map((c, idx) => {
    const volSrc = extractVolume(c);

    // Công thức RMA(volume, lengthVolumeMA) của Pine Script
    const volumeMA =
      idx === 0
        ? volSrc
        : prevVolumeMA + (volSrc - prevVolumeMA) / config.lengthVolumeMA;
    prevVolumeMA = volumeMA;

    const ratio = volumeMA > 0 ? volSrc / volumeMA : 0;

    const isUltra = ratio >= config.ratioUltraVolume;
    const isVeryHigh =
      ratio >= config.ratioVeryHighVolume && ratio < config.ratioUltraVolume;
    const isHigh =
      ratio >= config.ratioHighVolume && ratio < config.ratioVeryHighVolume;
    const isNormal =
      ratio >= config.ratioNormalVolume && ratio < config.ratioHighVolume;
    const isLow =
      ratio >= config.ratioLowVolume && ratio < config.ratioNormalVolume;
    const isVeryLow = ratio < config.ratioLowVolume;

    const isBullCandle = c.close >= c.open;

    let candleCol: string | undefined = undefined;

    if (isUltra && config.showUltra) {
      candleCol = isBullCandle ? config.colorUltraUp : config.colorUltraDown;
    } else if (isVeryHigh && config.showVeryHigh) {
      candleCol = isBullCandle ? config.colorVeryHighUp : config.colorVeryHighDown;
    } else if (isHigh && config.showHigh) {
      candleCol = config.colorHigh;
    } else if (isNormal && config.showNormal) {
      candleCol = config.colorNormal;
    } else if (isLow && config.showLow) {
      candleCol = config.colorLow;
    } else if (isVeryLow && config.showVeryLow) {
      candleCol = config.colorVeryLow;
    }

    if (candleCol) {
      return {
        time: c.time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        color: candleCol,
        wickColor: candleCol,
        borderColor: candleCol,
      };
    }

    return {
      time: c.time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    };
  });
}