import {
  LineSeries,
  type IChartApi,
  type ISeriesApi,
  type CandlestickData,
  type Time,
} from 'lightweight-charts';

export interface DualBBConfig {
  enabled: boolean;
  length1: number;
  mult1: number;
  offset1: number;
  length2: number;
  mult2: number;
  offset2: number;
}

export const DEFAULT_DUAL_BB_CONFIG: DualBBConfig = {
  enabled: true,
  length1: 21,
  mult1: 2.0,
  offset1: 0,
  length2: 21,
  mult2: 3.0,
  offset2: 0,
};

function calcSingleBand(
  candles: CandlestickData<Time>[],
  length: number,
  mult: number,
  offset: number
) {
  const upper: { time: Time; value: number }[] = [];
  const lower: { time: Time; value: number }[] = [];

  if (candles.length < length || length <= 0) {
    return { upper, lower };
  }

  for (let i = length - 1; i < candles.length; i++) {
    const targetIdx = i + offset;
    if (targetIdx < 0 || targetIdx >= candles.length) continue;

    let sum = 0;
    for (let j = i - length + 1; j <= i; j++) {
      sum += candles[j].close;
    }
    const basis = sum / length;

    let sqSum = 0;
    for (let j = i - length + 1; j <= i; j++) {
      const diff = candles[j].close - basis;
      sqSum += diff * diff;
    }
    const stdev = Math.sqrt(sqSum / length);

    const time = candles[targetIdx].time;
    upper.push({ time, value: basis + mult * stdev });
    lower.push({ time, value: basis - mult * stdev });
  }

  return { upper, lower };
}

export class DualBollingerBandsManager {
  private chart: IChartApi;
  private bb1Upper: ISeriesApi<'Line'>;
  private bb1Lower: ISeriesApi<'Line'>;
  private bb2Upper: ISeriesApi<'Line'>;
  private bb2Lower: ISeriesApi<'Line'>;
  private config: DualBBConfig;

  constructor(chart: IChartApi, config: DualBBConfig = DEFAULT_DUAL_BB_CONFIG) {
    this.chart = chart;
    this.config = { ...config };

    // BB1: color.rgb(0, 191, 255, 62) -> alpha 0.38
    this.bb1Upper = chart.addSeries(LineSeries, {
      color: 'rgba(0, 191, 255, 0.38)',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      visible: this.config.enabled,
    });
    this.bb1Lower = chart.addSeries(LineSeries, {
      color: 'rgba(0, 191, 255, 0.38)',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      visible: this.config.enabled,
    });

    // BB2: color.rgb(0, 191, 255, 21) -> alpha 0.79
    this.bb2Upper = chart.addSeries(LineSeries, {
      color: 'rgba(0, 191, 255, 0.79)',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      visible: this.config.enabled,
    });
    this.bb2Lower = chart.addSeries(LineSeries, {
      color: 'rgba(0, 191, 255, 0.79)',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      visible: this.config.enabled,
    });
  }

  public update(candles: CandlestickData<Time>[]) {
    if (!this.config.enabled || candles.length === 0) {
      this.bb1Upper.setData([]);
      this.bb1Lower.setData([]);
      this.bb2Upper.setData([]);
      this.bb2Lower.setData([]);
      return;
    }

    const b1 = calcSingleBand(
      candles,
      this.config.length1,
      this.config.mult1,
      this.config.offset1
    );
    const b2 = calcSingleBand(
      candles,
      this.config.length2,
      this.config.mult2,
      this.config.offset2
    );

    this.bb1Upper.setData(b1.upper);
    this.bb1Lower.setData(b1.lower);
    this.bb2Upper.setData(b2.upper);
    this.bb2Lower.setData(b2.lower);
  }

  public setEnabled(enabled: boolean, candles?: CandlestickData<Time>[]) {
    this.config.enabled = enabled;
    this.bb1Upper.applyOptions({ visible: enabled });
    this.bb1Lower.applyOptions({ visible: enabled });
    this.bb2Upper.applyOptions({ visible: enabled });
    this.bb2Lower.applyOptions({ visible: enabled });
    if (candles) {
      this.update(candles);
    }
  }

  public destroy() {
    try {
      this.chart.removeSeries(this.bb1Upper);
      this.chart.removeSeries(this.bb1Lower);
      this.chart.removeSeries(this.bb2Upper);
      this.chart.removeSeries(this.bb2Lower);
    } catch {
      // ignore if chart already disposed
    }
  }
}