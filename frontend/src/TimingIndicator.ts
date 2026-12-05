import {
  type ISeriesPrimitive,
  type SeriesAttachedParameter,
  type Time,
  type CandlestickData,
  type IPrimitivePaneView,
  type IPrimitivePaneRenderer,
  type SeriesType,
} from 'lightweight-charts';

export interface TimingMilestoneConfig {
  enabled: boolean;
  hour: number;
  minute: number;
  size: 'tiny' | 'small' | 'normal' | 'large';
  showLine: boolean;
  lineLen: number;
  lineStyle: 'solid' | 'dashed' | 'dotted';
  lineColor: string;
}

export interface TimingConfig {
  enabled: boolean;
  t1: TimingMilestoneConfig;
  t2: TimingMilestoneConfig;
  t3: TimingMilestoneConfig;
}

export const DEFAULT_TIMING_CONFIG: TimingConfig = {
  enabled: true,
  t1: {
    enabled: true,
    hour: 8,
    minute: 0,
    size: 'small',
    showLine: true,
    lineLen: 30,
    lineStyle: 'solid',
    lineColor: 'rgb(255, 0, 0)',
  },
  t2: {
    enabled: true,
    hour: 12,
    minute: 30,
    size: 'tiny',
    showLine: true,
    lineLen: 30,
    lineStyle: 'dashed',
    lineColor: 'rgb(255, 0, 0)',
  },
  t3: {
    enabled: true,
    hour: 20,
    minute: 30,
    size: 'tiny',
    showLine: true,
    lineLen: 30,
    lineStyle: 'dashed',
    lineColor: 'rgb(255, 0, 0)',
  },
};

export interface M1BarLite {
  time: number;
  high: number;
  low: number;
}

interface TimingDrawingItem {
  barIdx: number;
  endIdx: number;
  isBullish: boolean;
  anchorPrice: number;
  labelText: string;
  size: 'tiny' | 'small' | 'normal' | 'large';
  showLine: boolean;
  m1High?: number;
  m1Low?: number;
  lineStyle: 'solid' | 'dashed' | 'dotted';
  lineColor: string;
}

const UTC7_OFFSET_SEC = 7 * 3600;

function getUtc7Parts(unixSec: number) {
  const d = new Date((unixSec + UTC7_OFFSET_SEC) * 1000);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth(),
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    dayKey: `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`,
  };
}

function buildUtc7TargetUnix(year: number, month: number, day: number, hour: number, minute: number): number {
  return Math.floor(Date.UTC(year, month, day, hour, minute, 0) / 1000) - UTC7_OFFSET_SEC;
}

function computeTimingDrawings(
  candles: CandlestickData<Time>[],
  m1Candles: M1BarLite[],
  tfSeconds: number,
  config: TimingConfig
): TimingDrawingItem[] {
  if (!config.enabled || candles.length === 0) return [];

  // Map timestamp phút UTC+7 -> { high, low } của nến M1
  const m1Lookup = new Map<number, { high: number; low: number }>();
  if (tfSeconds === 60) {
    for (const c of candles) {
      const t = Math.floor(Number(c.time) / 60) * 60;
      m1Lookup.set(t, { high: c.high, low: c.low });
    }
  } else {
    for (const m of m1Candles) {
      const t = Math.floor(Number(m.time) / 60) * 60;
      m1Lookup.set(t, { high: m.high, low: m.low });
    }
  }

  const milestones = [config.t1, config.t2, config.t3].filter((m) => m.enabled);
  const results: TimingDrawingItem[] = [];

  for (const ms of milestones) {
    let lastLabelDay = '';
    const labelText = `${ms.hour}h${ms.minute > 0 ? ms.minute : ''}`;

    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      const barStart = Number(c.time);
      const barClose = barStart + tfSeconds;
      const parts = getUtc7Parts(barStart);

      const candidates = [
        buildUtc7TargetUnix(parts.year, parts.month, parts.day - 1, ms.hour, ms.minute),
        buildUtc7TargetUnix(parts.year, parts.month, parts.day, ms.hour, ms.minute),
        buildUtc7TargetUnix(parts.year, parts.month, parts.day + 1, ms.hour, ms.minute),
      ];

      let matchedTarget: number | null = null;
      for (const targetTs of candidates) {
        if (barStart <= targetTs && barClose > targetTs) {
          matchedTarget = targetTs;
          break;
        }
      }

      if (matchedTarget !== null) {
        const targetParts = getUtc7Parts(matchedTarget);
        if (targetParts.dayKey !== lastLabelDay) {
          lastLabelDay = targetParts.dayKey;

          // Tìm nến M1 khớp đúng phút (hoặc lệch +-60s do tick chậm)
          const m1Bar =
            m1Lookup.get(matchedTarget) ??
            m1Lookup.get(matchedTarget + 60) ??
            m1Lookup.get(matchedTarget - 60);

          const isBullish = c.close >= c.open;

          results.push({
            barIdx: i,
            endIdx: i + ms.lineLen,
            isBullish,
            anchorPrice: isBullish ? c.low : c.high,
            labelText,
            size: ms.size,
            showLine: ms.showLine && ms.lineLen > 0,
            m1High: m1Bar ? m1Bar.high : c.high,
            m1Low: m1Bar ? m1Bar.low : c.low,
            lineStyle: ms.lineStyle,
            lineColor: ms.lineColor,
          });
        }
      }
    }
  }

  return results;
}

class TimingPaneRenderer implements IPrimitivePaneRenderer {
  private _primitive: TimingPrimitive;

  constructor(primitive: TimingPrimitive) {
    this._primitive = primitive;
  }

  draw(target: any) {
    const param = this._primitive.getParam();
    if (!param) return;

    const candles = this._primitive.getCandles();
    const cfg = this._primitive.config;
    if (!cfg.enabled || !candles || candles.length === 0) return;

    const drawings = computeTimingDrawings(
      candles,
      this._primitive.getM1Candles(),
      this._primitive.getTfSeconds(),
      cfg
    );
    if (drawings.length === 0) return;

    target.useBitmapCoordinateSpace((scope: any) => {
      const ctx: CanvasRenderingContext2D = scope.context;
      const hRatio: number = scope.horizontalPixelRatio;
      const vRatio: number = scope.verticalPixelRatio;

      const timeScale = param.chart.timeScale();
      const series = param.series;

      let barSpacingPx = 6 * hRatio;
      if (candles.length >= 2) {
        const x1 = timeScale.timeToCoordinate(candles[candles.length - 1].time);
        const x0 = timeScale.timeToCoordinate(candles[candles.length - 2].time);
        if (x1 !== null && x0 !== null && Number(x1) > Number(x0)) {
          barSpacingPx = (Number(x1) - Number(x0)) * hRatio;
        }
      }

      const idxToX = (idx: number): number | null => {
        if (idx < candles.length) {
          const rawX = timeScale.timeToCoordinate(candles[Math.max(0, idx)].time);
          return rawX !== null ? Number(rawX) * hRatio : null;
        }
        const lastX = timeScale.timeToCoordinate(candles[candles.length - 1].time);
        if (lastX === null) return null;
        return Number(lastX) * hRatio + (idx - (candles.length - 1)) * barSpacingPx;
      };

      const priceToY = (price: number): number | null => {
        const rawY = series.priceToCoordinate(price);
        return rawY !== null ? Number(rawY) * vRatio : null;
      };

      for (const d of drawings) {
        const x1 = idxToX(d.barIdx);
        const x2 = idxToX(d.endIdx);
        if (x1 === null) continue;

        ctx.save();

        // 1. Vẽ 2 đường Line High/Low của nến M1
        if (d.showLine && x2 !== null && d.m1High !== undefined && d.m1Low !== undefined) {
          const yHigh = priceToY(d.m1High);
          const yLow = priceToY(d.m1Low);

          ctx.strokeStyle = d.lineColor;
          ctx.lineWidth = Math.max(1, 1.3 * hRatio);
          if (d.lineStyle === 'dashed') {
            ctx.setLineDash([4 * hRatio, 4 * hRatio]);
          } else if (d.lineStyle === 'dotted') {
            ctx.setLineDash([1.5 * hRatio, 3 * hRatio]);
          } else {
            ctx.setLineDash([]);
          }

          if (yHigh !== null) {
            ctx.beginPath();
            ctx.moveTo(x1, yHigh);
            ctx.lineTo(x2, yHigh);
            ctx.stroke();
          }
          if (yLow !== null) {
            ctx.beginPath();
            ctx.moveTo(x1, yLow);
            ctx.lineTo(x2, yLow);
            ctx.stroke();
          }
          ctx.setLineDash([]);
        }

        // 2. Vẽ Label
        const yAnchor = priceToY(d.anchorPrice);
        if (yAnchor !== null) {
          const fontPx =
            d.size === 'tiny'
              ? 9
              : d.size === 'small'
              ? 10.5
              : d.size === 'large'
              ? 13.5
              : 12;

          ctx.font = `bold ${Math.round(fontPx * vRatio)}px -apple-system, BlinkMacSystemFont, sans-serif`;
          const textMetrics = ctx.measureText(d.labelText);
          const padX = 5 * hRatio;
          const padY = 3 * vRatio;
          const boxW = textMetrics.width + padX * 2;
          const boxH = fontPx * vRatio + padY * 2;
          const pointerH = 4 * vRatio;
          const gap = 3 * vRatio;

          const bgColor = d.isBullish ? '#089981' : '#f23645';
          ctx.fillStyle = bgColor;

          if (d.isBullish) {
            const tipY = yAnchor + gap;
            const boxTop = tipY + pointerH;

            ctx.beginPath();
            ctx.moveTo(x1, tipY);
            ctx.lineTo(x1 - 4 * hRatio, boxTop);
            ctx.lineTo(x1 - boxW / 2, boxTop);
            ctx.lineTo(x1 - boxW / 2, boxTop + boxH);
            ctx.lineTo(x1 + boxW / 2, boxTop + boxH);
            ctx.lineTo(x1 + boxW / 2, boxTop);
            ctx.lineTo(x1 + 4 * hRatio, boxTop);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = '#ffffff';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(d.labelText, x1, boxTop + boxH / 2);
          } else {
            const tipY = yAnchor - gap;
            const boxBottom = tipY - pointerH;
            const boxTop = boxBottom - boxH;

            ctx.beginPath();
            ctx.moveTo(x1, tipY);
            ctx.lineTo(x1 - 4 * hRatio, boxBottom);
            ctx.lineTo(x1 - boxW / 2, boxBottom);
            ctx.lineTo(x1 - boxW / 2, boxTop);
            ctx.lineTo(x1 + boxW / 2, boxTop);
            ctx.lineTo(x1 + boxW / 2, boxBottom);
            ctx.lineTo(x1 + 4 * hRatio, boxBottom);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = '#ffffff';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(d.labelText, x1, boxTop + boxH / 2);
          }
        }

        ctx.restore();
      }
    });
  }
}

class TimingPaneView implements IPrimitivePaneView {
  private _primitive: TimingPrimitive;
  constructor(primitive: TimingPrimitive) {
    this._primitive = primitive;
  }
  renderer(): IPrimitivePaneRenderer | null {
    return new TimingPaneRenderer(this._primitive);
  }
}

export class TimingPrimitive implements ISeriesPrimitive<Time> {
  private _param: SeriesAttachedParameter<Time, SeriesType> | null = null;
  private _paneView: TimingPaneView;
  public getCandles: () => CandlestickData<Time>[];
  public getM1Candles: () => M1BarLite[];
  public getTfSeconds: () => number;
  public config: TimingConfig = { ...DEFAULT_TIMING_CONFIG };

  constructor(
    getCandles: () => CandlestickData<Time>[],
    getM1Candles: () => M1BarLite[],
    getTfSeconds: () => number
  ) {
    this.getCandles = getCandles;
    this.getM1Candles = getM1Candles;
    this.getTfSeconds = getTfSeconds;
    this._paneView = new TimingPaneView(this);
  }

  attached(param: SeriesAttachedParameter<Time, SeriesType>) {
    this._param = param;
  }

  detached() {
    this._param = null;
  }

  getParam() {
    return this._param;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this._paneView];
  }

  setEnabled(enabled: boolean) {
    this.config.enabled = enabled;
    this._param?.requestUpdate();
  }
}