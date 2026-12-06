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

export type LineStyleType = 'solid' | 'dashed' | 'dotted';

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
  lineWidth?: number;
  lineStyle?: LineStyleType;
}

export type HitTarget =
  | { shapeId: string; handle: 'p1' | 'p2' | 'body' }
  | null;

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

function applyStrokeStyle(
  ctx: CanvasRenderingContext2D,
  style: LineStyleType | undefined,
  width: number
) {
  if (style === 'dashed') {
    ctx.setLineDash([Math.max(6, width * 3), Math.max(4, width * 2)]);
  } else if (style === 'dotted') {
    ctx.setLineDash([Math.max(1.5, width), Math.max(3, width * 2)]);
  } else {
    ctx.setLineDash([]);
  }
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(41, 98, 255, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function drawAnchorHandle(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.setLineDash([]);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#2962ff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

class DrawingPaneRenderer implements IPrimitivePaneRenderer {
  private shapes: DrawingShape[];
  private draftShape: DrawingShape | null;
  private selectedId: string | null;
  private isVisible: boolean;
  private chart: IChartApi;
  private series: ISeriesApi<SeriesType>;
  private timeToXFn: (t: number) => number | null;

  constructor(
    shapes: DrawingShape[],
    draftShape: DrawingShape | null,
    selectedId: string | null,
    isVisible: boolean,
    chart: IChartApi,
    series: ISeriesApi<SeriesType>,
    timeToXFn: (t: number) => number | null
  ) {
    this.shapes = shapes;
    this.draftShape = draftShape;
    this.selectedId = selectedId;
    this.isVisible = isVisible;
    this.chart = chart;
    this.series = series;
    this.timeToXFn = timeToXFn;
  }

  draw(target: DrawTarget) {
    if (!this.isVisible) return;

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const allShapes = this.draftShape
        ? [...this.shapes, this.draftShape]
        : this.shapes;

      for (const shape of allShapes) {
        const isSelected = shape.id === this.selectedId;
        const baseWidth = shape.lineWidth ?? 2;
        const strokeWidth = isSelected ? baseWidth + 0.5 : baseWidth;
        const lineStyle = shape.lineStyle ?? (shape.type === 'vline' ? 'dashed' : 'solid');

        const y1 = this.series.priceToCoordinate(shape.p1.price);
        const x1 = this.timeToXFn(shape.p1.time);

        ctx.save();

        // 1. ĐƯỜNG NGANG (Horizontal Line)
        if (shape.type === 'hline' && y1 !== null) {
          ctx.strokeStyle = shape.color;
          ctx.lineWidth = strokeWidth;
          applyStrokeStyle(ctx, lineStyle, strokeWidth);

          ctx.beginPath();
          ctx.moveTo(0, y1);
          ctx.lineTo(mediaSize.width, y1);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = shape.color;
          ctx.font = isSelected ? 'bold 11px sans-serif' : '11px sans-serif';
          ctx.fillText(`SNR ${shape.p1.price.toFixed(2)}`, 10, y1 - 5);

          if (isSelected) {
            drawAnchorHandle(ctx, mediaSize.width * 0.25, y1);
            drawAnchorHandle(ctx, mediaSize.width * 0.75, y1);
          }
          ctx.restore();
          continue;
        }

        // 2. ĐƯỜNG DỌC (Vertical Line)
        if (shape.type === 'vline' && x1 !== null) {
          ctx.strokeStyle = shape.color || '#787b86';
          ctx.lineWidth = strokeWidth;
          applyStrokeStyle(ctx, lineStyle, strokeWidth);

          ctx.beginPath();
          ctx.moveTo(x1, 0);
          ctx.lineTo(x1, mediaSize.height);
          ctx.stroke();
          ctx.setLineDash([]);

          if (isSelected) {
            drawAnchorHandle(ctx, x1, mediaSize.height * 0.3);
            drawAnchorHandle(ctx, x1, mediaSize.height * 0.7);
          }
          ctx.restore();
          continue;
        }

        // 3. TEXT GHI CHÚ
        if (shape.type === 'text' && x1 !== null && y1 !== null && shape.text) {
          const fontSize = 10 + baseWidth * 2; // 12px -> 18px theo độ đậm
          ctx.font = `bold ${fontSize}px sans-serif`;
          const paddingX = 8;
          const textWidth = ctx.measureText(shape.text).width + paddingX * 2;
          const boxHeight = fontSize + 10;

          ctx.fillStyle = 'rgba(19, 23, 34, 0.88)';
          ctx.beginPath();
          ctx.rect(x1, y1 - boxHeight / 2, textWidth, boxHeight);
          ctx.fill();

          if (isSelected) {
            ctx.strokeStyle = '#2962ff';
            ctx.lineWidth = 1.8;
            ctx.strokeRect(x1 - 1, y1 - boxHeight / 2 - 1, textWidth + 2, boxHeight + 2);
          }

          ctx.fillStyle = shape.color === '#131722' ? '#ffffff' : shape.color;
          ctx.fillText(shape.text, x1 + paddingX, y1 + fontSize * 0.35);
          ctx.restore();
          continue;
        }

        if (x1 === null || y1 === null || !shape.p2) {
          ctx.restore();
          continue;
        }

        const x2 = this.timeToXFn(shape.p2.time);
        const y2 = this.series.priceToCoordinate(shape.p2.price);

        if (x2 === null || y2 === null) {
          ctx.restore();
          continue;
        }

        // 4. ĐƯỜNG XU HƯỚNG (Trendline, Ray, Arrow)
        if (shape.type === 'trendline' || shape.type === 'ray' || shape.type === 'arrow') {
          ctx.strokeStyle = shape.color;
          ctx.lineWidth = strokeWidth;
          applyStrokeStyle(ctx, lineStyle, strokeWidth);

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
          ctx.setLineDash([]);

          if (shape.type === 'arrow') {
            const angle = Math.atan2(y2 - y1, x2 - x1);
            const headLen = 9 + baseWidth * 1.5;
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

          if (isSelected || shape.id === 'draft') {
            drawAnchorHandle(ctx, x1, y1);
            drawAnchorHandle(ctx, x2, y2);
          }
        }

        // 5. VÙNG CUNG CẦU / ORDER BLOCK (Rectangle Box)
        if (shape.type === 'box') {
          const left = Math.min(x1, x2);
          const top = Math.min(y1, y2);
          const width = Math.max(Math.abs(x2 - x1), 4);
          const height = Math.abs(y2 - y1);
          const boxColor = shape.color || '#2962ff';

          // Độ đậm nền tăng nhẹ theo độ dày nét được chọn
          const fillAlpha = Math.min(0.32, 0.1 + baseWidth * 0.04);
          ctx.fillStyle = hexToRgba(boxColor, fillAlpha);
          ctx.strokeStyle = boxColor;
          ctx.lineWidth = strokeWidth;
          applyStrokeStyle(ctx, lineStyle, strokeWidth);

          ctx.fillRect(left, top, width, height);
          ctx.strokeRect(left, top, width, height);
          ctx.setLineDash([]);

          if (isSelected) {
            drawAnchorHandle(ctx, x1, y1);
            drawAnchorHandle(ctx, x2, y2);
            drawAnchorHandle(ctx, x1, y2);
            drawAnchorHandle(ctx, x2, y1);
          }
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
                ? Math.max(1.5, baseWidth * 0.8)
                : Math.max(1, baseWidth * 0.5);
            applyStrokeStyle(ctx, lineStyle, ctx.lineWidth);

            ctx.beginPath();
            ctx.moveTo(left, ly);
            ctx.lineTo(right, ly);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.fillStyle = item.color;
            ctx.fillText(
              `${item.level} (${levelPrice.toFixed(2)})`,
              left + 4,
              ly - 3
            );
          }

          if (isSelected) {
            drawAnchorHandle(ctx, x1, y1);
            drawAnchorHandle(ctx, x2, y2);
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

            applyStrokeStyle(ctx, lineStyle, strokeWidth);

            const tpTop = Math.min(yEntry, yTarget);
            const tpHeight = Math.abs(yTarget - yEntry);
            ctx.fillStyle = 'rgba(8, 153, 129, 0.22)';
            ctx.strokeStyle = '#089981';
            ctx.lineWidth = strokeWidth;
            ctx.fillRect(left, tpTop, width, tpHeight);
            ctx.strokeRect(left, tpTop, width, tpHeight);

            const slTop = Math.min(yEntry, ySl);
            const slHeight = Math.abs(ySl - yEntry);
            ctx.fillStyle = 'rgba(242, 54, 69, 0.22)';
            ctx.strokeStyle = '#f23645';
            ctx.lineWidth = strokeWidth;
            ctx.fillRect(left, slTop, width, slHeight);
            ctx.strokeRect(left, slTop, width, slHeight);
            ctx.setLineDash([]);

            const rr = riskDist > 0 ? (rewardDist / riskDist).toFixed(2) : '0.00';
            const label = `${isLong ? 'LONG' : 'SHORT'} · RR 1:${rr} (TP: +${rewardDist.toFixed(2)} | SL: -${riskDist.toFixed(2)})`;
            ctx.font = 'bold 11px sans-serif';
            const textW = ctx.measureText(label).width + 12;

            ctx.fillStyle = '#131722';
            ctx.fillRect(left, yEntry - 10, textW, 20);
            ctx.fillStyle = '#ffffff';
            ctx.fillText(label, left + 6, yEntry + 4);

            if (isSelected) {
              drawAnchorHandle(ctx, x1, y1);
              drawAnchorHandle(ctx, x2, y2);
            }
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
          ctx.lineWidth = strokeWidth;
          applyStrokeStyle(ctx, lineStyle, strokeWidth);
          ctx.fillRect(left, top, width, height);
          ctx.strokeRect(left, top, width, height);
          ctx.setLineDash([]);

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

          if (isSelected) {
            drawAnchorHandle(ctx, x1, y1);
            drawAnchorHandle(ctx, x2, y2);
          }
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
    const { chart, series, shapes, draftShape, selectedId, isVisible } = this.primitive;
    if (!chart || !series) return null;
    return new DrawingPaneRenderer(
      shapes,
      draftShape,
      selectedId,
      isVisible,
      chart,
      series,
      (t) => this.primitive.timeToX(t)
    );
  }
}

export class ChartDrawingPrimitive {
  chart: IChartApi | null = null;
  series: ISeriesApi<SeriesType> | null = null;
  shapes: DrawingShape[] = [];
  draftShape: DrawingShape | null = null;
  selectedId: string | null = null;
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

  timeToX(targetTime: number): number | null {
    if (!this.chart) return null;
    const timeScale = this.chart.timeScale();
    const exactCoord = timeScale.timeToCoordinate(targetTime as Time);
    if (exactCoord !== null) return exactCoord;

    const candles = this.getCandles();
    if (!candles || candles.length === 0) return null;

    const firstTime = Number(candles[0].time);
    const lastTime = Number(candles[candles.length - 1].time);

    const tfSec =
      candles.length >= 2
        ? Math.max(1, Number(candles[candles.length - 1].time) - Number(candles[candles.length - 2].time))
        : 60;

    let barSpacing = 6;
    if (candles.length >= 2) {
      const xLast = timeScale.timeToCoordinate(lastTime as Time);
      const xPrev = timeScale.timeToCoordinate(Number(candles[candles.length - 2].time) as Time);
      if (xLast !== null && xPrev !== null && xLast > xPrev) {
        barSpacing = xLast - xPrev;
      }
    }

    if (targetTime < firstTime) {
      const firstX = timeScale.timeToCoordinate(firstTime as Time);
      if (firstX === null) return null;
      const barsBehind = (firstTime - targetTime) / tfSec;
      return firstX - barsBehind * barSpacing;
    }

    if (targetTime > lastTime) {
      const lastX = timeScale.timeToCoordinate(lastTime as Time);
      if (lastX === null) return null;
      const barsAhead = (targetTime - lastTime) / tfSec;
      return lastX + barsAhead * barSpacing;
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

  hitTestShape(px: number, py: number): HitTarget {
    if (!this.isVisible || !this.chart || !this.series) return null;
    const TOLERANCE = 8;

    for (let i = this.shapes.length - 1; i >= 0; i--) {
      const shape = this.shapes[i];
      const y1 = this.series.priceToCoordinate(shape.p1.price);
      const x1 = this.timeToX(shape.p1.time);

      if (shape.type === 'hline' && y1 !== null) {
        if (Math.abs(py - y1) <= TOLERANCE) {
          return { shapeId: shape.id, handle: 'body' };
        }
        continue;
      }

      if (shape.type === 'vline' && x1 !== null) {
        if (Math.abs(px - x1) <= TOLERANCE) {
          return { shapeId: shape.id, handle: 'body' };
        }
        continue;
      }

      if (shape.type === 'text' && x1 !== null && y1 !== null) {
        const estWidth = Math.max((shape.text?.length || 4) * 8 + 16, 40);
        if (px >= x1 - 4 && px <= x1 + estWidth && Math.abs(py - y1) <= 14) {
          return { shapeId: shape.id, handle: 'body' };
        }
        continue;
      }

      if (x1 === null || y1 === null || !shape.p2) continue;
      const x2 = this.timeToX(shape.p2.time);
      const y2 = this.series.priceToCoordinate(shape.p2.price);
      if (x2 === null || y2 === null) continue;

      if (Math.hypot(px - x1, py - y1) <= TOLERANCE + 2) {
        return { shapeId: shape.id, handle: 'p1' };
      }
      if (Math.hypot(px - x2, py - y2) <= TOLERANCE + 2) {
        return { shapeId: shape.id, handle: 'p2' };
      }

      if (shape.type === 'trendline' || shape.type === 'arrow') {
        if (distToSegment(px, py, x1, y1, x2, y2) <= TOLERANCE) {
          return { shapeId: shape.id, handle: 'body' };
        }
      } else if (shape.type === 'ray') {
        const farX = x2 > x1 ? x1 + (x2 - x1) * 50 : x1 - (x1 - x2) * 50;
        const farY = y1 + (y2 - y1) * 50;
        if (distToSegment(px, py, x1, y1, farX, farY) <= TOLERANCE) {
          return { shapeId: shape.id, handle: 'body' };
        }
      } else if (
        shape.type === 'box' ||
        shape.type === 'fib' ||
        shape.type === 'ruler' ||
        shape.type === 'long' ||
        shape.type === 'short'
      ) {
        const left = Math.min(x1, x2) - 4;
        const right = Math.max(x1, x2, left + 80) + 4;
        let top = Math.min(y1, y2) - 4;
        let bottom = Math.max(y1, y2) + 4;

        if (shape.type === 'long' || shape.type === 'short') {
          const reward = Math.abs(y2 - y1);
          const risk = reward / 2;
          top = Math.min(y1, y2, y1 - risk) - 4;
          bottom = Math.max(y1, y2, y1 + risk) + 4;
        }

        if (px >= left && px <= right && py >= top && py <= bottom) {
          return { shapeId: shape.id, handle: 'body' };
        }
      }
    }

    return null;
  }

  setShapes(shapes: DrawingShape[]) {
    this.shapes = shapes;
    this.requestUpdate?.();
  }

  setSelectedId(id: string | null) {
    this.selectedId = id;
    this.requestUpdate?.();
  }

  setDraft(shape: DrawingShape | null) {
    this.draftShape = shape;
    this.requestUpdate?.();
  }

  setVisibility(visible: boolean) {
    this.isVisible = visible;
    this.requestUpdate?.();
  }
}