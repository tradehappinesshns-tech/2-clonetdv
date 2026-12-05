import { type CandlestickData, type Time } from 'lightweight-charts';

export interface CandleWithVolume extends CandlestickData<Time> {
  volume?: number;
}

export interface VsaVolumeConfig {
  enabled: boolean;
  lengthVolumeMA: number;
  ratioUltraVolume: number;
  ratioVeryHighVolume: number;
  ratioHighVolume: number;
  ratioNormalVolume: number;
  ratioLowVolume: number;
  showUltra: boolean;
  colorUltraUp: string;
  colorUltraDown: string;
  showVeryHigh: boolean;
  colorVeryHighUp: string;
  colorVeryHighDown: string;
  showHigh: boolean;
  colorHigh: string;
  showNormal: boolean;
  colorNormal: string;
  showLow: boolean;
  colorLow: string;
  showVeryLow: boolean;
  colorVeryLow: string;
}

export const DEFAULT_VSA_CONFIG: VsaVolumeConfig = {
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
  colorNormal: '#4caf50',
  showLow: false,
  colorLow: '#2196f3',
  showVeryLow: false,
  colorVeryLow: '#c0c0c0',
};

/**
 * Tính màu nến VSA Wyckoff đúng theo công thức Pine Script:
 * volumeMA := nz(volumeMA[1]) + (volSrc - nz(volumeMA[1])) / lengthVolumeMA
 */
export function applyVsaBarColors(
  candles: CandleWithVolume[],
  config: VsaVolumeConfig = DEFAULT_VSA_CONFIG
): CandlestickData<Time>[] {
  if (!config.enabled || candles.length === 0) {
    return candles.map((c) => ({
      time: c.time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));
  }

  let volumeMA = 0;

  return candles.map((c) => {
    const volSrc =
      typeof c.volume === 'number' && !Number.isNaN(c.volume) ? c.volume : 0;

    volumeMA = volumeMA + (volSrc - volumeMA) / config.lengthVolumeMA;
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
    let candleCol: string | undefined;

    if (isUltra && config.showUltra) {
      candleCol = isBullCandle ? config.colorUltraUp : config.colorUltraDown;
    } else if (isVeryHigh && config.showVeryHigh) {
      candleCol = isBullCandle
        ? config.colorVeryHighUp
        : config.colorVeryHighDown;
    } else if (isHigh && config.showHigh) {
      candleCol = config.colorHigh;
    } else if (isNormal && config.showNormal) {
      candleCol = config.colorNormal;
    } else if (isLow && config.showLow) {
      candleCol = config.colorLow;
    } else if (isVeryLow && config.showVeryLow) {
      candleCol = config.colorVeryLow;
    }

    return {
      time: c.time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      ...(candleCol
        ? {
            color: candleCol,
            wickColor: candleCol,
            borderColor: candleCol,
          }
        : {}),
    };
  });
}