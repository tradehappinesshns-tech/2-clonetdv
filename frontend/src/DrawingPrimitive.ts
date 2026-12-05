import type {
  SeriesAttachedParameter,
  IPrimitivePaneView,
  IPrimitivePaneRenderer,
  Time,
  IChartApi,
  ISeriesApi,
  SeriesType,
  CandlestickData,
} from 'lightweight-charts';

type DrawTarget = Parameters<IPrimitivePaneRenderer['draw']>[0];

export type DrawingTool =
  | 'cursor'
  | 'trendline'
  | 'ray'
  | 'arrow'
  | 'hline'
  | 'vline'
  | 'box'
  | 'fib'
  | 'long'
  | 'short'
  | 'text'
  | 'ruler';

export interface ChartPoint {
  time: number;
  price: number;
}

export interface DrawingShape {
  id: string;
  type: Exclude<DrawingTool, 'cursor'>;
  p1: ChartPoint;
  p2?: ChartPoint;
  text?: string;
  color: string;
}

const FIB_LEVELS = [
  { level: 0, color: '#787b86' },
  { level: 0.236, color: '#f23645' },
  { level: 0.382, color: '#ff9800' },
  { level: 0.5, color: '#089981' },
  { level: 0.618, color: '#2962ff' },
  { level: 0.705, color: '#9c27b0' },
  { level: 0.786, color: '#00bcd4' },
  { level: 1, color: '#787b86' },
];

class DrawingPaneRenderer implements IPrimitivePaneRenderer {
  private shapes: DrawingShape[];
  private draftShape: DrawingShape | null;
  private isVisible: boolean;
  private chart: IChartApi;
  private series: ISeriesApi<SeriesType>;
  private getCandles: () => CandlestickData<Time>[];

  constructor(
    shapes: DrawingShape[],
    draftShape: DrawingShape | null,
    isVisible: boolean,
    chart: IChartApi,
    series: ISeriesApi<SeriesType>,
    getCandles: () => CandlestickData<Time>[]
  ) {
    this.shapes = shapes;
    this.draftShape = draftShape;
    this.isVisible = isVisible;
    this.chart = chart;
    this.series = series;
    this.getCandles = getCandles;
  }

  private timeToX(targetTime: number): number | null {
    const timeScale = this.chart.timeScale();
    const exactCoord = timeScale.timeToCoordinate(targetTime as Time);
    if (exactCoord !== null) return exactCoord;

    const candles = this.getCandles();
    if (!candles || candles.length === 0) return null;

    const firstTime = Number(candles[0].time);
    const lastTime = Number(candles[candles.length - 1].time);

    if (targetTime < firstTime) {
      const firstX = timeScale.timeToCoordinate(firstTime as Time);
      return firstX !== null ? firstX - 50 : null;
    }

    if (targetTime > lastTime) {
      const lastX = timeScale.timeToCoordinate(lastTime as Time);
      return lastX !== null ? lastX : null;
    }

    let left = 0;
    let right = candles.length - 1;
    let bestIdx = 0;

    while (left <= right) {
      const mid = Math.floor((left + right) / 2);
      const midTime = Number(candles[mid].time);
      if (midTime <= targetTime) {
        bestIdx = mid;
        left = mid + 1;
      } else {
        right = mid - 1;
      }
    }

    const baseCandleTime = Number(candles[bestIdx].time);
    const baseX = timeScale.timeToCoordinate(baseCandleTime as Time);
    if (baseX === null) return null;

    if (bestIdx < candles.length - 1) {
      const nextCandleTime = Number(candles[bestIdx + 1].time);
      const nextX = timeScale.timeToCoordinate(nextCandleTime as Time);
      if (nextX !== null && nextCandleTime > baseCandleTime) {
        const ratio = (targetTime - baseCandleTime) / (nextCandleTime - baseCandleTime);
        return baseX + ratio * (nextX - baseX);
      }
    }

    return baseX;
  }

  draw(target: DrawTarget) {
    if (!this.isVisible) return;

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const allShapes = this.draftShape
        ? [...this.shapes, this.draftShape]
        : this.shapes;

      for (const shape of allShapes) {
        const y1 = this.series.priceToCoordinate(shape.p1.price);
        const x1 = this.timeToX(shape.p1.time);

        ctx.save();

        // 1. ĐƯỜNG NGANG (Horizontal Line)
        if (shape.type === 'hline' && y1 !== null) {
          ctx.strokeStyle = shape.color;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(0, y1);
          ctx.lineTo(mediaSize.width, y1);
          ctx.stroke();

          ctx.fillStyle = shape.color;
          ctx.font = '11px sans-serif';
          ctx.fillText(`SNR ${shape.p1.price.toFixed(2)}`, 10, y1 - 5);
          ctx.restore();
          continue;
        }

        // 2. ĐƯỜNG DỌC (Vertical Line)
        if (shape.type === 'vline' && x1 !== null) {
          ctx.strokeStyle = '#787b86';
          ctx.lineWidth = 1.2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(x1, 0);
          ctx.lineTo(x1, mediaSize.height);
          ctx.stroke();
          ctx.restore();
          continue;
        }

        // 3. TEXT GHI CHÚ
        if (shape.type === 'text' && x1 !== null && y1 !== null && shape.text) {
          ctx.font = 'bold 12px sans-serif';
          const paddingX = 8;
          const textWidth = ctx.measureText(shape.text).width + paddingX * 2;
          const boxHeight = 22;

          ctx.fillStyle = 'rgba(19, 23, 34, 0.85)';
          ctx.beginPath();
          ctx.rect(x1, y1 - boxHeight / 2, textWidth, boxHeight);
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          ctx.fillText(shape.text, x1 + paddingX, y1 + 4);
          ctx.restore();
          continue;
        }

        if (x1 === null || y1 === null || !shape.p2) {
          ctx.restore();
          continue;
        }

        const x2 = this.timeToX(shape.p2.time);
        const y2 = this.series.priceToCoordinate(shape.p2.price);

        if (x2 === null || y2 === null) {
          ctx.restore();
          continue;
        }

        // 4. ĐƯỜNG XU HƯỚNG (Trendline, Ray, Arrow)
        if (shape.type === 'trendline' || shape.type === 'ray' || shape.type === 'arrow') {
          ctx.strokeStyle = shape.color;
          ctx.lineWidth = 2;

          let endX: number = x2;
          let endY: number = y2;

          if (shape.type === 'ray' && x2 !== x1) {
            const slope = (y2 - y1) / (x2 - x1);
            endX = x2 > x1 ? mediaSize.width : 0;
            endY = y1 + slope * (endX - x1);
          }

          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(endX, endY);
          ctx.stroke();

          if (shape.type === 'arrow') {
            const angle = Math.atan2(y2 - y1, x2 - x1);
            const headLen = 11;
            ctx.fillStyle = shape.color;
            ctx.beginPath();
            ctx.moveTo(x2, y2);
            ctx.lineTo(
              x2 - headLen * Math.cos(angle - Math.PI / 6),
              y2 - headLen * Math.sin(angle - Math.PI / 6)
            );
            ctx.lineTo(
              x2 - headLen * Math.cos(angle + Math.PI / 6),
              y2 - headLen * Math.sin(angle + Math.PI / 6)
            );
            ctx.closePath();
            ctx.fill();
          }

          ctx.fillStyle = '#ffffff';
          for (const [px, py] of [
            [x1, y1],
            [x2, y2],
          ]) {
            ctx.beginPath();
            ctx.arc(px, py, 3.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }

        // 5. VÙNG CUNG CẦU / ORDER BLOCK (Rectangle Box)
        if (shape.type === 'box') {
          const left = Math.min(x1, x2);
          const top = Math.min(y1, y2);
          const width = Math.max(Math.abs(x2 - x1), 4);
          const height = Math.abs(y2 - y1);

          ctx.fillStyle = 'rgba(41, 98, 255, 0.16)';
          ctx.strokeStyle = '#2962ff';
          ctx.lineWidth = 1.2;
          ctx.fillRect(left, top, width, height);
          ctx.strokeRect(left, top, width, height);
        }

        // 6. FIBONACCI RETRACEMENT
        if (shape.type === 'fib') {
          const left = Math.min(x1, x2);
          const right = Math.max(x1, x2, left + 80);
          const priceDiff = shape.p2.price - shape.p1.price;

          ctx.strokeStyle = '#787b86';
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.font = '11px monospace';
          for (const item of FIB_LEVELS) {
            const levelPrice = shape.p2.price - priceDiff * item.level;
            const ly = this.series.priceToCoordinate(levelPrice);
            if (ly === null) continue;

            ctx.strokeStyle = item.color;
            ctx.lineWidth =
              item.level === 0.5 || item.level === 0.618 || item.level === 0.705
                ? 1.5
                : 1;
            ctx.beginPath();
            ctx.moveTo(left, ly);
            ctx.lineTo(right, ly);
            ctx.stroke();

            ctx.fillStyle = item.color;
            ctx.fillText(
              `${item.level} (${levelPrice.toFixed(2)})`,
              left + 4,
              ly - 3
            );
          }
        }

        // 7. LONG / SHORT POSITION (TÍNH TỶ LỆ RR)
        if (shape.type === 'long' || shape.type === 'short') {
          const isLong = shape.type === 'long';
          const entryPrice = shape.p1.price;
          const targetPrice = shape.p2.price;

          const rewardDist = Math.abs(targetPrice - entryPrice);
          const riskDist = rewardDist > 0 ? rewardDist / 2 : 5;
          const slPrice = isLong ? entryPrice - riskDist : entryPrice + riskDist;

          const yEntry = y1;
          const yTarget = y2;
          const ySl = this.series.priceToCoordinate(slPrice);

          if (ySl !== null) {
            const left = Math.min(x1, x2);
            const width = Math.max(Math.abs(x2 - x1), 70);

            const tpTop = Math.min(yEntry, yTarget);
            const tpHeight = Math.abs(yTarget - yEntry);
            ctx.fillStyle = 'rgba(8, 153, 129, 0.22)';
            ctx.strokeStyle = '#089981';
            ctx.lineWidth = 1;
            ctx.fillRect(left, tpTop, width, tpHeight);
            ctx.strokeRect(left, tpTop, width, tpHeight);

            const slTop = Math.min(yEntry, ySl);
            const slHeight = Math.abs(ySl - yEntry);
            ctx.fillStyle = 'rgba(242, 54, 69, 0.22)';
            ctx.strokeStyle = '#f23645';
            ctx.fillRect(left, slTop, width, slHeight);
            ctx.strokeRect(left, slTop, width, slHeight);

            const rr = riskDist > 0 ? (rewardDist / riskDist).toFixed(2) : '0.00';
            const label = `${isLong ? 'LONG' : 'SHORT'} · RR 1:${rr} (TP: +${rewardDist.toFixed(2)} | SL: -${riskDist.toFixed(2)})`;
            ctx.font = 'bold 11px sans-serif';
            const textW = ctx.measureText(label).width + 12;

            ctx.fillStyle = '#131722';
            ctx.fillRect(left, yEntry - 10, textW, 20);
            ctx.fillStyle = '#ffffff';
            ctx.fillText(label, left + 6, yEntry + 4);
          }
        }

        // 8. THƯỚC ĐO (Measure Tool)
        if (shape.type === 'ruler') {
          const isUp = shape.p2.price >= shape.p1.price;
          const mainColor = isUp ? '#089981' : '#f23645';
          const bgColor = isUp ? 'rgba(8, 153, 129, 0.14)' : 'rgba(242, 54, 69, 0.14)';

          const left = Math.min(x1, x2);
          const top = Math.min(y1, y2);
          const width = Math.abs(x2 - x1);
          const height = Math.abs(y2 - y1);

          ctx.fillStyle = bgColor;
          ctx.strokeStyle = mainColor;
          ctx.lineWidth = 1;
          ctx.fillRect(left, top, width, height);
          ctx.strokeRect(left, top, width, height);

          const diff = shape.p2.price - shape.p1.price;
          const pct = (diff / shape.p1.price) * 100;
          const mins = Math.abs(Math.round((shape.p2.time - shape.p1.time) / 60));
          const label = `${diff >= 0 ? '+' : ''}${diff.toFixed(2)} (${pct.toFixed(2)}%) · ${mins}m`;

          ctx.font = 'bold 11px sans-serif';
          const textWidth = ctx.measureText(label).width + 14;
          const labelX = left + width / 2 - textWidth / 2;
          const labelY = isUp ? top - 24 : top + height + 6;

          ctx.fillStyle = mainColor;
          ctx.fillRect(labelX, labelY, textWidth, 20);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(label, labelX + 7, labelY + 14);
        }

        ctx.restore();
      }
    });
  }
}

class DrawingPaneView implements IPrimitivePaneView {
  private primitive: ChartDrawingPrimitive;

  constructor(primitive: ChartDrawingPrimitive) {
    this.primitive = primitive;
  }

  renderer(): IPrimitivePaneRenderer | null {
    const { chart, series, shapes, draftShape, isVisible, getCandles } = this.primitive;
    if (!chart || !series) return null;
    return new DrawingPaneRenderer(shapes, draftShape, isVisible, chart, series, getCandles);
  }
}

export class ChartDrawingPrimitive {
  chart: IChartApi | null = null;
  series: ISeriesApi<SeriesType> | null = null;
  shapes: DrawingShape[] = [];
  draftShape: DrawingShape | null = null;
  isVisible = true;
  getCandles: () => CandlestickData<Time>[];
  private requestUpdate?: () => void;
  private paneView: DrawingPaneView;

  constructor(getCandles: () => CandlestickData<Time>[]) {
    this.getCandles = getCandles;
    this.paneView = new DrawingPaneView(this);
  }

  attached(param: SeriesAttachedParameter<Time, SeriesType>) {
    this.chart = param.chart;
    this.series = param.series;
    this.requestUpdate = param.requestUpdate;
  }

  detached() {
    this.chart = null;
    this.series = null;
    this.requestUpdate = undefined;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.paneView];
  }

  setShapes(shapes: DrawingShape[]) {
    this.shapes = shapes;
    this.requestUpdate?.();
  }

  addShape(shape: DrawingShape) {
    this.shapes = [...this.shapes, shape];
    this.requestUpdate?.();
  }

  setDraft(shape: DrawingShape | null) {
    this.draftShape = shape;
    this.requestUpdate?.();
  }

  undoLast() {
    if (this.shapes.length > 0) {
      this.shapes = this.shapes.slice(0, -1);
      this.requestUpdate?.();
    }
  }

  setVisibility(visible: boolean) {
    this.isVisible = visible;
    this.requestUpdate?.();
  }

  clearAll() {
    this.shapes = [];
    this.draftShape = null;
    this.requestUpdate?.();
  }
}