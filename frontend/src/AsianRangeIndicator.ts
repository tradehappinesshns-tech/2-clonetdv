import {
  type ISeriesPrimitive,
  type SeriesAttachedParameter,
  type Time,
  type CandlestickData,
  type IPrimitivePaneView,
  type IPrimitivePaneRenderer,
  type SeriesType,
} from 'lightweight-charts';

export interface AsianRangeConfig {
  enabled: boolean;
  fillAlpha: number; // 0..100 (mặc định 86 => opacity 0.14)
  showTokyo: boolean;
  showLondon: boolean;
  showNy: boolean;
}

export const DEFAULT_ASIAN_RANGE_CONFIG: AsianRangeConfig = {
  enabled: true,
  fillAlpha: 86,
  showTokyo: true,
  showLondon: true,
  showNy: true,
};

interface SessionStepBar {
  time: Time;
  hi: number;
  lo: number;
}

interface SessionBlock {
  colorRgb: string;
  bars: SessionStepBar[];
}

const tzCache = new Map<string, Intl.DateTimeFormat>();

function getSessionHHMM(unixSec: number, timeZone: string): number {
  let fmt = tzCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    tzCache.set(timeZone, fmt);
  }
  const parts = fmt.formatToParts(new Date(unixSec * 1000));
  let hour = 0;
  let minute = 0;
  for (const p of parts) {
    if (p.type === 'hour') hour = Number(p.value) % 24;
    else if (p.type === 'minute') minute = Number(p.value);
  }
  return hour * 100 + minute;
}

function buildSessionBlocks(
  candles: CandlestickData<Time>[],
  config: AsianRangeConfig
): SessionBlock[] {
  if (!config.enabled || candles.length === 0) return [];

  const sessions = [
    {
      active: config.showTokyo,
      tz: 'Asia/Tokyo',
      start: 900,
      end: 1515,
      colorRgb: '41, 98, 255', // color.blue
    },
    {
      active: config.showLondon,
      tz: 'Europe/London',
      start: 800,
      end: 1215,
      colorRgb: '0, 128, 128', // color.teal
    },
    {
      active: config.showNy,
      tz: 'America/New_York',
      start: 830,
      end: 1215,
      colorRgb: '125, 123, 123', // color.rgb(125, 123, 123)
    },
  ];

  const blocks: SessionBlock[] = [];

  for (const s of sessions) {
    if (!s.active) continue;

    let currentBlock: SessionBlock | null = null;
    let hi = NaN;
    let lo = NaN;

    for (const c of candles) {
      const hhmm = getSessionHHMM(Number(c.time), s.tz);
      const inSession = hhmm >= s.start && hhmm < s.end;

      if (inSession) {
        if (!currentBlock) {
          hi = c.high;
          lo = c.low;
          currentBlock = {
            colorRgb: s.colorRgb,
            bars: [{ time: c.time, hi, lo }],
          };
          blocks.push(currentBlock);
        } else {
          hi = Math.max(hi, c.high);
          lo = Math.min(lo, c.low);
          currentBlock.bars.push({ time: c.time, hi, lo });
        }
      } else {
        currentBlock = null;
      }
    }
  }

  return blocks;
}

class AsianRangePaneRenderer implements IPrimitivePaneRenderer {
  private _primitive: AsianRangePrimitive;

  constructor(primitive: AsianRangePrimitive) {
    this._primitive = primitive;
  }

  draw(target: any) {
    const param = this._primitive.getParam();
    if (!param) return;

    const candles = this._primitive.getCandles();
    if (!candles || candles.length === 0) return;

    const blocks = buildSessionBlocks(candles, this._primitive.config);
    if (blocks.length === 0) return;

    const opacity = Math.max(
      0,
      Math.min(1, (100 - this._primitive.config.fillAlpha) / 100)
    );

    target.useBitmapCoordinateSpace((scope: any) => {
      const ctx: CanvasRenderingContext2D = scope.context;
      const hRatio: number = scope.horizontalPixelRatio;
      const vRatio: number = scope.verticalPixelRatio;

      const timeScale = param.chart.timeScale();
      const series = param.series;

      for (const block of blocks) {
        if (block.bars.length === 0) continue;

        ctx.save();
        ctx.fillStyle = `rgba(${block.colorRgb}, ${opacity})`;

        if (block.bars.length === 1) {
          const b = block.bars[0];
          const rawX = timeScale.timeToCoordinate(b.time);
          const rawY1 = series.priceToCoordinate(b.hi);
          const rawY2 = series.priceToCoordinate(b.lo);
          if (rawX !== null && rawY1 !== null && rawY2 !== null) {
            const x = Number(rawX) * hRatio;
            const y1 = Number(rawY1) * vRatio;
            const y2 = Number(rawY2) * vRatio;
            ctx.fillRect(
              x - 3 * hRatio,
              Math.min(y1, y2),
              6 * hRatio,
              Math.max(1, Math.abs(y2 - y1))
            );
          }
          ctx.restore();
          continue;
        }

        // Vẽ vùng fill bậc thang đúng chuẩn plot(hi) + fill(ph, pl) của TradingView
        const topPts: { x: number; y: number }[] = [];
        const botPts: { x: number; y: number }[] = [];

        for (const b of block.bars) {
          const rawX = timeScale.timeToCoordinate(b.time);
          const rawYHi = series.priceToCoordinate(b.hi);
          const rawYLo = series.priceToCoordinate(b.lo);
          if (rawX === null || rawYHi === null || rawYLo === null) continue;

          topPts.push({ x: Number(rawX) * hRatio, y: Number(rawYHi) * vRatio });
          botPts.push({ x: Number(rawX) * hRatio, y: Number(rawYLo) * vRatio });
        }

        if (topPts.length >= 2) {
          ctx.beginPath();
          ctx.moveTo(topPts[0].x, topPts[0].y);
          for (let i = 1; i < topPts.length; i++) {
            ctx.lineTo(topPts[i].x, topPts[i].y);
          }
          for (let i = botPts.length - 1; i >= 0; i--) {
            ctx.lineTo(botPts[i].x, botPts[i].y);
          }
          ctx.closePath();
          ctx.fill();
        }

        ctx.restore();
      }
    });
  }
}

class AsianRangePaneView implements IPrimitivePaneView {
  private _primitive: AsianRangePrimitive;
  constructor(primitive: AsianRangePrimitive) {
    this._primitive = primitive;
  }
  renderer(): IPrimitivePaneRenderer | null {
    return new AsianRangePaneRenderer(this._primitive);
  }
}

export class AsianRangePrimitive implements ISeriesPrimitive<Time> {
  private _param: SeriesAttachedParameter<Time, SeriesType> | null = null;
  private _paneView: AsianRangePaneView;
  public getCandles: () => CandlestickData<Time>[];
  public config: AsianRangeConfig = { ...DEFAULT_ASIAN_RANGE_CONFIG };

  constructor(getCandles: () => CandlestickData<Time>[]) {
    this.getCandles = getCandles;
    this._paneView = new AsianRangePaneView(this);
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