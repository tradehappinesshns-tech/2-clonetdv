import {
  type ISeriesPrimitive,
  type SeriesAttachedParameter,
  type Time,
  type CandlestickData,
  type IPrimitivePaneView,
  type IPrimitivePaneRenderer,
  type SeriesType,
} from 'lightweight-charts';

export interface SfpConfig {
  enabled: boolean;
  len: number;
  bull: boolean;
  bear: boolean;
  dSwingLine: boolean;
  dOpposLine: boolean;
  dSfpLine: boolean;
  dSfpLabel: boolean;
  colBl: string;
  colBr: string;
  colBlWick: string;
  colBrWick: string;
}

export const DEFAULT_SFP_CONFIG: SfpConfig = {
  enabled: true,
  len: 5,
  bull: true,
  bear: true,
  dSwingLine: true,
  dOpposLine: true,
  dSfpLine: true,
  dSfpLabel: true,
  colBl: '#000000',
  colBr: '#000000',
  colBlWick: 'rgba(8, 153, 129, 0.5)',
  colBrWick: 'rgba(242, 54, 69, 0.5)',
};

interface SfpDrawingItem {
  direction: 'bull' | 'bear';
  swingIdx: number;
  swingPrice: number;
  endIdx: number;
  opposIdx: number;
  opposPrice: number;
  sfpIdx: number;
  sfpExtreme: number;
  labelText: string;
  confirmIdx?: number;
  confirmPrice?: number;
}

interface PivState {
  swingPrc: number;
  swingBix: number;
  opposPrc: number;
  opposBix: number;
  active: boolean;
  confirmed: boolean;
  itemIndex: number;
}

function computeSfpDrawings(
  candles: CandlestickData<Time>[],
  config: SfpConfig
): SfpDrawingItem[] {
  const total = candles.length;
  if (!config.enabled || total < config.len + 2) return [];

  const items: SfpDrawingItem[] = [];
  const len = config.len;

  let swingH: { bix: number; prc: number } | null = null;
  let swingL: { bix: number; prc: number } | null = null;

  let pivH: PivState | null = null;
  let pivL: PivState | null = null;

  for (let n = 0; n < total; n++) {
    const c = candles[n];

    // ta.pivothigh(len, 1) & ta.pivotlow(len, 1) tại bar n - 1
    if (n >= len + 1) {
      const pIdx = n - 1;
      const candH = candles[pIdx].high;
      const candL = candles[pIdx].low;

      let isPh = candH > candles[n].high;
      let isPl = candL < candles[n].low;

      for (let k = 1; k <= len; k++) {
        if (candles[pIdx - k].high >= candH) isPh = false;
        if (candles[pIdx - k].low <= candL) isPl = false;
      }

      if (isPh) swingH = { bix: pIdx, prc: candH };
      if (isPl) swingL = { bix: pIdx, prc: candL };
    }

    // ================= BEARISH SFP =================
    if (config.bear && swingH) {
      const sw = swingH.prc;
      const bx = swingH.bix;

      if (c.high > sw && c.open < sw && c.close < sw && n > bx) {
        let opposL = sw;
        let opposB = n;
        for (let i = 1; i <= n - bx - 1; i++) {
          if (candles[n - i].low < opposL) {
            opposL = candles[n - i].low;
            opposB = n - i;
          }
        }

        if (pivH && !pivH.confirmed && pivH.itemIndex >= 0) {
          items[pivH.itemIndex] = null as unknown as SfpDrawingItem;
        }

        const newItem: SfpDrawingItem = {
          direction: 'bear',
          swingIdx: bx,
          swingPrice: sw,
          endIdx: n,
          opposIdx: opposB,
          opposPrice: opposL,
          sfpIdx: n,
          sfpExtreme: c.high,
          labelText: 'S.',
        };
        const itemIndex = items.length;
        items.push(newItem);

        pivH = {
          swingPrc: sw,
          swingBix: bx,
          opposPrc: opposL,
          opposBix: opposB,
          active: true,
          confirmed: false,
          itemIndex,
        };
      }

      if (pivH && pivH.active && !pivH.confirmed) {
        const curItem = items[pivH.itemIndex];
        if (curItem) {
          curItem.endIdx = n;
          if (c.close < pivH.opposPrc) {
            pivH.confirmed = true;
            if (curItem.sfpIdx === n) {
              curItem.labelText = 'S';
            } else {
              curItem.confirmIdx = n;
              curItem.confirmPrice = c.high;
            }
          }
        }
      }

      if (pivH && (n - pivH.swingBix > 500 || c.close > pivH.swingPrc)) {
        pivH.active = false;
        if (!pivH.confirmed && pivH.itemIndex >= 0) {
          items[pivH.itemIndex] = null as unknown as SfpDrawingItem;
        }
      }
    }

    // ================= BULLISH SFP =================
    if (config.bull && swingL) {
      const sw = swingL.prc;
      const bx = swingL.bix;

      if (c.low < sw && c.open > sw && c.close > sw && n > bx) {
        let opposH = sw;
        let opposB = n;
        for (let i = 1; i <= n - bx - 1; i++) {
          if (candles[n - i].high > opposH) {
            opposH = candles[n - i].high;
            opposB = n - i;
          }
        }

        if (pivL && !pivL.confirmed && pivL.itemIndex >= 0) {
          items[pivL.itemIndex] = null as unknown as SfpDrawingItem;
        }

        const newItem: SfpDrawingItem = {
          direction: 'bull',
          swingIdx: bx,
          swingPrice: sw,
          endIdx: n,
          opposIdx: opposB,
          opposPrice: opposH,
          sfpIdx: n,
          sfpExtreme: c.low,
          labelText: 'S.',
        };
        const itemIndex = items.length;
        items.push(newItem);

        pivL = {
          swingPrc: sw,
          swingBix: bx,
          opposPrc: opposH,
          opposBix: opposB,
          active: true,
          confirmed: false,
          itemIndex,
        };
      }

      if (pivL && pivL.active && !pivL.confirmed) {
        const curItem = items[pivL.itemIndex];
        if (curItem) {
          curItem.endIdx = n;
          if (c.close > pivL.opposPrc) {
            pivL.confirmed = true;
            if (curItem.sfpIdx === n) {
              curItem.labelText = 'S';
            } else {
              curItem.confirmIdx = n;
              curItem.confirmPrice = c.low;
            }
          }
        }
      }

      if (pivL && (n - pivL.swingBix > 500 || c.close < pivL.swingPrc)) {
        pivL.active = false;
        if (!pivL.confirmed && pivL.itemIndex >= 0) {
          items[pivL.itemIndex] = null as unknown as SfpDrawingItem;
        }
      }
    }
  }

  return items.filter(Boolean);
}

class SfpPaneRenderer implements IPrimitivePaneRenderer {
  private _primitive: SfpPrimitive;

  constructor(primitive: SfpPrimitive) {
    this._primitive = primitive;
  }

  draw(target: any) {
    const param = this._primitive.getParam();
    if (!param) return;

    const candles = this._primitive.getCandles();
    const cfg = this._primitive.config;
    if (!cfg.enabled || !candles || candles.length === 0) return;

    const drawings = computeSfpDrawings(candles, cfg);
    if (drawings.length === 0) return;

    target.useBitmapCoordinateSpace((scope: any) => {
      const ctx: CanvasRenderingContext2D = scope.context;
      const hRatio: number = scope.horizontalPixelRatio;
      const vRatio: number = scope.verticalPixelRatio;

      const timeScale = param.chart.timeScale();
      const series = param.series;

      const idxToX = (idx: number): number | null => {
        const safeIdx = Math.max(0, Math.min(idx, candles.length - 1));
        const rawX = timeScale.timeToCoordinate(candles[safeIdx].time);
        return rawX !== null ? Number(rawX) * hRatio : null;
      };

      const priceToY = (price: number): number | null => {
        const rawY = series.priceToCoordinate(price);
        return rawY !== null ? Number(rawY) * vRatio : null;
      };

      for (const d of drawings) {
        const isBear = d.direction === 'bear';
        const lineColor = isBear ? cfg.colBr : cfg.colBl;
        const wickColor = isBear ? cfg.colBrWick : cfg.colBlWick;

        const xSwing = idxToX(d.swingIdx);
        const xEnd = idxToX(d.endIdx);
        const ySwing = priceToY(d.swingPrice);

        const xOppos = idxToX(d.opposIdx);
        const yOppos = priceToY(d.opposPrice);

        const xSfp = idxToX(d.sfpIdx);
        const yExtreme = priceToY(d.sfpExtreme);

        ctx.save();

        // 1. Swing Line
        if (cfg.dSwingLine && xSwing !== null && xEnd !== null && ySwing !== null) {
          ctx.strokeStyle = lineColor;
          ctx.lineWidth = Math.max(1, 1.2 * hRatio);
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(xSwing, ySwing);
          ctx.lineTo(xEnd, ySwing);
          ctx.stroke();
        }

        // 2. Confirmation Dotted Line
        if (cfg.dOpposLine && xOppos !== null && xEnd !== null && yOppos !== null) {
          ctx.strokeStyle = lineColor;
          ctx.lineWidth = Math.max(1, 1.1 * hRatio);
          ctx.setLineDash([3 * hRatio, 3 * hRatio]);
          ctx.beginPath();
          ctx.moveTo(xOppos, yOppos);
          ctx.lineTo(xEnd, yOppos);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // 3. Swing Failure Wick (width = 3)
        if (cfg.dSfpLine && xSfp !== null && yExtreme !== null && ySwing !== null) {
          ctx.strokeStyle = wickColor;
          ctx.lineWidth = 3 * hRatio;
          ctx.beginPath();
          ctx.moveTo(xSfp, yExtreme);
          ctx.lineTo(xSfp, ySwing);
          ctx.stroke();
        }

        // 4. Swing Failure Labels ('S.', 'S', '▼', '▲')
        if (cfg.dSfpLabel && xSfp !== null && yExtreme !== null) {
          ctx.fillStyle = lineColor;
          ctx.font = `bold ${Math.round(11 * vRatio)}px -apple-system, BlinkMacSystemFont, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = isBear ? 'bottom' : 'top';
          const offsetY = isBear ? -4 * vRatio : 4 * vRatio;
          ctx.fillText(d.labelText, xSfp, yExtreme + offsetY);

          if (d.confirmIdx !== undefined && d.confirmPrice !== undefined) {
            const xConf = idxToX(d.confirmIdx);
            const yConf = priceToY(d.confirmPrice);
            if (xConf !== null && yConf !== null) {
              ctx.textBaseline = isBear ? 'bottom' : 'top';
              ctx.fillText(isBear ? '▼' : '▲', xConf, yConf + offsetY);
            }
          }
        }

        ctx.restore();
      }
    });
  }
}

class SfpPaneView implements IPrimitivePaneView {
  private _primitive: SfpPrimitive;
  constructor(primitive: SfpPrimitive) {
    this._primitive = primitive;
  }
  renderer(): IPrimitivePaneRenderer | null {
    return new SfpPaneRenderer(this._primitive);
  }
}

export class SfpPrimitive implements ISeriesPrimitive<Time> {
  private _param: SeriesAttachedParameter<Time, SeriesType> | null = null;
  private _paneView: SfpPaneView;
  public getCandles: () => CandlestickData<Time>[];
  public config: SfpConfig = { ...DEFAULT_SFP_CONFIG };

  constructor(getCandles: () => CandlestickData<Time>[]) {
    this.getCandles = getCandles;
    this._paneView = new SfpPaneView(this);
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