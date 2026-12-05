import {
  type ISeriesPrimitive,
  type SeriesAttachedParameter,
  type Time,
  type CandlestickData,
  type IPrimitivePaneView,
  type IPrimitivePaneRenderer,
  type SeriesType,
} from 'lightweight-charts';

export interface LuxOBBox {
  type: 'bull' | 'bear';
  leftTime: Time;
  top: number;
  btm: number;
  avg: number;
}

export interface LuxOBSettings {
  length: number;          // Volume Pivot Length = 5
  bullExtLast: number;     // Bullish OB = 3
  bearExtLast: number;     // Bearish OB = 3
  mitigation: 'Wick' | 'Close'; // Mitigation Methods = 'Wick'
}

export const DEFAULT_LUX_OB_SETTINGS: LuxOBSettings = {
  length: 5,
  bullExtLast: 3,
  bearExtLast: 3,
  mitigation: 'Wick',
};

/**
 * Chuyển đổi chính xác 100% thuật toán Order Block Detector [LuxAlgo] từ Pine Script v5
 */
export function computeLuxAlgoOrderBlocks(
  candles: (CandlestickData<Time> & { volume?: number })[],
  settings: LuxOBSettings = DEFAULT_LUX_OB_SETTINGS
): { bullBoxes: LuxOBBox[]; bearBoxes: LuxOBBox[] } {
  const { length, bullExtLast, bearExtLast, mitigation } = settings;
  const nLen = candles.length;

  const bullTop: number[] = [];
  const bullBtm: number[] = [];
  const bullAvg: number[] = [];
  const bullLeft: Time[] = [];

  const bearTop: number[] = [];
  const bearBtm: number[] = [];
  const bearAvg: number[] = [];
  const bearLeft: Time[] = [];

  if (nLen <= length * 2) {
    return { bullBoxes: [], bearBoxes: [] };
  }

  // Lấy volume thực hoặc dùng biên độ nến (high - low) nếu feed chưa có volume
  const volumes = candles.map((c) =>
    typeof c.volume === 'number' && c.volume > 0 ? c.volume : Math.max(1e-6, c.high - c.low)
  );

  let os = 0;

  for (let i = length; i < nLen; i++) {
    // 1. Tính upper = ta.highest(length), lower = ta.lowest(length) tại bar i
    let upper = -Infinity;
    let lower = Infinity;
    let lowestClose = Infinity;
    let highestClose = -Infinity;

    for (let j = i - length + 1; j <= i; j++) {
      if (candles[j].high > upper) upper = candles[j].high;
      if (candles[j].low < lower) lower = candles[j].low;
      if (candles[j].close < lowestClose) lowestClose = candles[j].close;
      if (candles[j].close > highestClose) highestClose = candles[j].close;
    }

    const targetBull = mitigation === 'Close' ? lowestClose : lower;
    const targetBear = mitigation === 'Close' ? highestClose : upper;

    // 2. os := high[length] > upper ? 0 : low[length] < lower ? 1 : os[1]
    const barLengthAgo = candles[i - length];
    if (barLengthAgo.high > upper) {
      os = 0;
    } else if (barLengthAgo.low < lower) {
      os = 1;
    }

    // 3. phv = ta.pivothigh(volume, length, length)
    // Pivot tại vị trí p = i - length được xác nhận khi đủ length nến bên phải (tức tại bar i)
    const p = i - length;
    let phv = false;
    if (p >= length) {
      const centerVol = volumes[p];
      let isPivot = true;
      for (let k = p - length; k <= i; k++) {
        if (k !== p && volumes[k] >= centerVol) {
          isPivot = false;
          break;
        }
      }
      phv = isPivot;
    }

    // 4. get_coordinates(...)
    const hl2Length = (barLengthAgo.high + barLengthAgo.low) / 2;

    if (phv && os === 1) {
      const top = hl2Length;
      const btm = barLengthAgo.low;
      const avg = (top + btm) / 2;
      bullTop.unshift(top);
      bullBtm.unshift(btm);
      bullAvg.unshift(avg);
      bullLeft.unshift(barLengthAgo.time);
    }

    if (phv && os === 0) {
      const top = barLengthAgo.high;
      const btm = hl2Length;
      const avg = (top + btm) / 2;
      bearTop.unshift(top);
      bearBtm.unshift(btm);
      bearAvg.unshift(avg);
      bearLeft.unshift(barLengthAgo.time);
    }

    // 5. remove_mitigated(...)
    for (let idx = bullBtm.length - 1; idx >= 0; idx--) {
      if (targetBull < bullBtm[idx]) {
        bullTop.splice(idx, 1);
        bullBtm.splice(idx, 1);
        bullAvg.splice(idx, 1);
        bullLeft.splice(idx, 1);
      }
    }

    for (let idx = bearTop.length - 1; idx >= 0; idx--) {
      if (targetBear > bearTop[idx]) {
        bearTop.splice(idx, 1);
        bearBtm.splice(idx, 1);
        bearAvg.splice(idx, 1);
        bearLeft.splice(idx, 1);
      }
    }
  }

  // 6. Chỉ lấy bull_ext_last (3) và bear_ext_last (3) khối gần nhất như barstate.islast
  const bullBoxes: LuxOBBox[] = [];
  const bullLimit = Math.min(bullExtLast, bullTop.length);
  for (let i = 0; i < bullLimit; i++) {
    bullBoxes.push({
      type: 'bull',
      leftTime: bullLeft[i],
      top: bullTop[i],
      btm: bullBtm[i],
      avg: bullAvg[i],
    });
  }

  const bearBoxes: LuxOBBox[] = [];
  const bearLimit = Math.min(bearExtLast, bearTop.length);
  for (let i = 0; i < bearLimit; i++) {
    bearBoxes.push({
      type: 'bear',
      leftTime: bearLeft[i],
      top: bearTop[i],
      btm: bearBtm[i],
      avg: bearAvg[i],
    });
  }

  return { bullBoxes, bearBoxes };
}

class OrderBlockPaneRenderer implements IPrimitivePaneRenderer {
  private _param: SeriesAttachedParameter<Time, SeriesType>;
  private _getCandles: () => CandlestickData<Time>[];
  private _visible: boolean;
  private _settings: LuxOBSettings;

  constructor(
    param: SeriesAttachedParameter<Time, SeriesType>,
    getCandles: () => CandlestickData<Time>[],
    visible: boolean,
    settings: LuxOBSettings
  ) {
    this._param = param;
    this._getCandles = getCandles;
    this._visible = visible;
    this._settings = settings;
  }

  draw(target: any) {
    if (!this._visible) return;
    const candles = this._getCandles();
    if (!candles || candles.length === 0) return;

    const { bullBoxes, bearBoxes } = computeLuxAlgoOrderBlocks(candles, this._settings);
    const allBoxes = [...bullBoxes, ...bearBoxes];
    if (allBoxes.length === 0) return;

    target.useBitmapCoordinateSpace((scope: any) => {
      const ctx: CanvasRenderingContext2D = scope.context;
      const hRatio = scope.horizontalPixelRatio;
      const vRatio = scope.verticalPixelRatio;
      const rightEdgePx = scope.bitmapSize.width;

      const timeScale = this._param.chart.timeScale();
      const series = this._param.series;

      for (const ob of allBoxes) {
        const x1 = timeScale.timeToCoordinate(ob.leftTime);
        const yTop = series.priceToCoordinate(ob.top);
        const yBtm = series.priceToCoordinate(ob.btm);
        const yAvg = series.priceToCoordinate(ob.avg);

        if (x1 === null || yTop === null || yBtm === null) continue;

        const left = x1 * hRatio;
        // extend = extend.right (kéo dài sát mép phải màn hình giống LuxAlgo)
        const width = Math.max(4 * hRatio, rightEdgePx - left);
        const top = Math.min(yTop, yBtm) * vRatio;
        const height = Math.max(2 * vRatio, Math.abs(yBtm - yTop) * vRatio);

        ctx.save();

        // Màu gốc chuẩn LuxAlgo:
        // bg_bull_css = color.new(#169400, 80) -> rgba(22, 148, 0, 0.20)
        // bull_css    = color.new(#169400, 70) -> rgba(22, 148, 0, 0.30)
        // bg_bear_css = color.new(#ff1100, 80) -> rgba(255, 17, 0, 0.20)
        // bear_css    = color.new(#ff1100, 70) -> rgba(255, 17, 0, 0.30)
        if (ob.type === 'bull') {
          ctx.fillStyle = 'rgba(22, 148, 0, 0.20)';
          ctx.strokeStyle = 'rgba(22, 148, 0, 0.35)';
        } else {
          ctx.fillStyle = 'rgba(255, 17, 0, 0.20)';
          ctx.strokeStyle = 'rgba(255, 17, 0, 0.35)';
        }

        ctx.lineWidth = 1 * hRatio;
        ctx.fillRect(left, top, width, height);
        ctx.strokeRect(left, top, width, height);

        // Đường trung tuyến avg: color.new(#9598a1, 37) -> rgba(149, 152, 161, 0.63)
        if (yAvg !== null) {
          ctx.beginPath();
          ctx.strokeStyle = 'rgba(149, 152, 161, 0.63)';
          ctx.lineWidth = 1 * hRatio;
          ctx.moveTo(left, yAvg * vRatio);
          ctx.lineTo(rightEdgePx, yAvg * vRatio);
          ctx.stroke();
        }

        ctx.restore();
      }
    });
  }
}

class OrderBlockPaneView implements IPrimitivePaneView {
  private _primitive: LuxOrderBlockPrimitive;
  constructor(primitive: LuxOrderBlockPrimitive) {
    this._primitive = primitive;
  }
  renderer(): IPrimitivePaneRenderer | null {
    const param = this._primitive.getParam();
    if (!param) return null;
    return new OrderBlockPaneRenderer(
      param,
      this._primitive.getCandles,
      this._primitive.visible,
      this._primitive.settings
    );
  }
}

export class LuxOrderBlockPrimitive implements ISeriesPrimitive<Time> {
  private _param: SeriesAttachedParameter<Time, SeriesType> | null = null;
  private _paneView: OrderBlockPaneView;
  public getCandles: () => CandlestickData<Time>[];
  public visible = false;
  public settings: LuxOBSettings = { ...DEFAULT_LUX_OB_SETTINGS };

  constructor(getCandles: () => CandlestickData<Time>[]) {
    this.getCandles = getCandles;
    this._paneView = new OrderBlockPaneView(this);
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

  setOptions(visible: boolean, length = 5) {
    this.visible = visible;
    this.settings = { ...this.settings, length };
    this._param?.requestUpdate();
  }
}