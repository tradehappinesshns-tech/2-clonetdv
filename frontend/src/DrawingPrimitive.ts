import type {
  SeriesAttachedParameter,
  IPrimitivePaneView,
  IPrimitivePaneRenderer,
  Time,
  IChartApi,
  ISeriesApi,
  SeriesType,
  CandlestickData,
  Coordinate,
} from 'lightweight-charts';

type DrawTarget = Parameters<IPrimitivePaneRenderer['draw']>[0];

export type DrawingTool =
  | 'cursor'
  | 'trendline'
  | 'path'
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
  points?: ChartPoint[];
  slPrice?: number;
  text?: string;
  color: string;
  lineWidth?: number;
  lineStyle?: LineStyleType;
}

export type HitTarget =
  | {
      shapeId: string;
      handle: 'p1' | 'p2' | 'tp' | 'sl' | 'right' | 'body' | `node:${number}`;
    }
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

export function resolvePositionLevels(shape: DrawingShape): {
  isLong: boolean;
  entryPrice: number;
  tpPrice: number;
  slPrice: number;
  rewardDist: number;
  riskDist: number;
} {
  const isLong = shape.type === 'long';
  const entryPrice = shape.p1.price;
  const rawTp = shape.p2 ? shape.p2.price : entryPrice;
  const tpPrice =
    rawTp === entryPrice ? (isLong ? entryPrice + 10 : entryPrice - 10) : rawTp;

  const rewardDist = Math.abs(tpPrice - entryPrice);
  const defaultRisk = rewardDist > 0 ? rewardDist / 2 : 5;
  const slPrice =
    shape.slPrice !== undefined
      ? shape.slPrice
      : isLong
      ? entryPrice - defaultRisk
      : entryPrice + defaultRisk;
  const riskDist = Math.abs(entryPrice - slPrice);

  return {
    isLong,
    entryPrice,
    tpPrice,
    slPrice,
    rewardDist,
    riskDist,
  };
}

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

function drawSquareAnchorHandle(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.setLineDash([]);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#2962ff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x - 5, y - 5, 10, 10, 2.5);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawPillBadge(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  topY: number,
  text: string,
  bgColor: string,
  textColor = '#ffffff'
) {
  ctx.save();
  ctx.setLineDash([]);
  ctx.font = 'bold 11px -apple-system, BlinkMacSystemFont, "Trebuchet MS", sans-serif';
  const padX = 8;
  const height = 20;
  const textW = ctx.measureText(text).width;
  const boxW = textW + padX * 2;
  const left = centerX - boxW / 2;

  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(left, topY, boxW, height, 4);
  ctx.fill();

  ctx.fillStyle = textColor;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, left + padX, topY + height / 2 + 0.5);
  ctx.restore();
}

class DrawingPaneRenderer implements IPrimitivePaneRenderer {
  private shapes: DrawingShape[];
  private draftShape: DrawingShape | null;
  private selectedId: string | null;
  private isVisible: boolean;
  private series: ISeriesApi<SeriesType>;
  private timeToXFn: (t: number) => number | null;

  constructor(
    shapes: DrawingShape[],
    draftShape: DrawingShape | null,
    selectedId: string | null,
    isVisible: boolean,
    series: ISeriesApi<SeriesType>,
    timeToXFn: (t: number) => number | null
  ) {
    this.shapes = shapes;
    this.draftShape = draftShape;
    this.selectedId = selectedId;
    this.isVisible = isVisible;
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
          const fontSize = 10 + baseWidth * 2;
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

        // 4. PATH (ĐƯỜNG GẤP KHÚC NHIỀU ĐOẠN GIỐNG TRADINGVIEW)
        if (shape.type === 'path') {
          const pts =
            shape.points && shape.points.length > 0
              ? shape.points
              : shape.p2
              ? [shape.p1, shape.p2]
              : [shape.p1];

          const coords: { x: number; y: Coordinate }[] = [];
          for (const pt of pts) {
            const x = this.timeToXFn(pt.time);
            const y = this.series.priceToCoordinate(pt.price);
            if (x !== null && y !== null) {
              coords.push({ x, y });
            }
          }

          if (coords.length >= 2) {
            ctx.strokeStyle = shape.color;
            ctx.lineWidth = strokeWidth;
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            applyStrokeStyle(ctx, lineStyle, strokeWidth);

            ctx.beginPath();
            ctx.moveTo(coords[0].x, coords[0].y);
            for (let k = 1; k < coords.length; k++) {
              ctx.lineTo(coords[k].x, coords[k].y);
            }
            ctx.stroke();
            ctx.setLineDash([]);
          }

          if (isSelected || shape.id === 'draft') {
            for (const c of coords) {
              drawAnchorHandle(ctx, c.x, c.y);
            }
          }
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

        // 5. ĐƯỜNG XU HƯỚNG & MŨI TÊN (Trendline, Arrow)
        if (shape.type === 'trendline' || shape.type === 'arrow') {
          ctx.strokeStyle = shape.color;
          ctx.lineWidth = strokeWidth;
          applyStrokeStyle(ctx, lineStyle, strokeWidth);

          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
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

        // 6. VÙNG CUNG CẦU / ORDER BLOCK (Rectangle Box)
        if (shape.type === 'box') {
          const left = Math.min(x1, x2);
          const top = Math.min(y1, y2);
          const width = Math.max(Math.abs(x2 - x1), 4);
          const height = Math.abs(y2 - y1);
          const boxColor = shape.color || '#2962ff';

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

        // 7. FIBONACCI RETRACEMENT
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

        // 8. LONG / SHORT POSITION
        if (shape.type === 'long' || shape.type === 'short') {
          const { isLong, entryPrice, tpPrice, slPrice, rewardDist, riskDist } =
            resolvePositionLevels(shape);

          const yEntry = y1;
          const yTp = this.series.priceToCoordinate(tpPrice);
          const ySl = this.series.priceToCoordinate(slPrice);

          if (yTp !== null && ySl !== null) {
            const left = Math.min(x1, x2);
            const right = Math.max(x1, x2, left + 90);
            const width = right - left;
            const centerX = left + width / 2;

            const tpTop = Math.min(yEntry, yTp);
            const tpHeight = Math.abs(yTp - yEntry);
            ctx.fillStyle = 'rgba(8, 153, 129, 0.18)';
            ctx.fillRect(left, tpTop, width, tpHeight);

            const slTop = Math.min(yEntry, ySl);
            const slHeight = Math.abs(ySl - yEntry);
            ctx.fillStyle = 'rgba(242, 54, 69, 0.18)';
            ctx.fillRect(left, slTop, width, slHeight);

            ctx.strokeStyle = '#787b86';
            ctx.lineWidth = 1.2;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(left, yEntry);
            ctx.lineTo(right, yEntry);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.strokeStyle = '#089981';
            ctx.lineWidth = Math.max(1.2, baseWidth * 0.75);
            ctx.beginPath();
            ctx.moveTo(left, yTp);
            ctx.lineTo(right, yTp);
            ctx.stroke();

            ctx.strokeStyle = '#f23645';
            ctx.beginPath();
            ctx.moveTo(left, ySl);
            ctx.lineTo(right, ySl);
            ctx.stroke();

            if (isSelected || shape.id === 'draft') {
              const tpPct = entryPrice > 0 ? (rewardDist / entryPrice) * 100 : 0;
              const slPct = entryPrice > 0 ? (riskDist / entryPrice) * 100 : 0;
              const rr = riskDist > 0 ? (rewardDist / riskDist).toFixed(2) : '0.00';

              const tpLabel = `Target: ${tpPrice.toFixed(2)} (+${rewardDist.toFixed(2)} / ${tpPct.toFixed(2)}%)`;
              const slLabel = `Stop: ${slPrice.toFixed(2)} (-${riskDist.toFixed(2)} / ${slPct.toFixed(2)}%)`;
              const midLabel = `Entry: ${entryPrice.toFixed(2)} · RR 1:${rr}`;

              const tpBadgeY = isLong ? yTp - 24 : yTp + 4;
              const slBadgeY = isLong ? ySl + 4 : ySl - 24;
              const midBadgeY = isLong ? yEntry + 5 : yEntry - 25;

              drawPillBadge(ctx, centerX, tpBadgeY, tpLabel, '#089981');
              drawPillBadge(ctx, centerX, slBadgeY, slLabel, '#131722');
              drawPillBadge(
                ctx,
                centerX,
                midBadgeY,
                midLabel,
                isLong ? '#089981' : '#f23645'
              );
            }

            if (isSelected) {
              drawSquareAnchorHandle(ctx, left, yTp);
              drawSquareAnchorHandle(ctx, left, yEntry);
              drawSquareAnchorHandle(ctx, left, ySl);
              drawSquareAnchorHandle(ctx, right, yEntry);
            }
          }
        }

        // 9. THƯỚC ĐO (Measure Tool)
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
    const TOLERANCE = 9;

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

      // Hit test riêng cho Path (từng đỉnh tròn + từng đoạn thẳng)
      if (shape.type === 'path') {
        const pts =
          shape.points && shape.points.length > 0
            ? shape.points
            : shape.p2
            ? [shape.p1, shape.p2]
            : [shape.p1];

        const coords = pts.map((pt) => ({
          x: this.timeToX(pt.time),
          y: this.series!.priceToCoordinate(pt.price),
        }));

        for (let idx = 0; idx < coords.length; idx++) {
          const c = coords[idx];
          if (c.x !== null && c.y !== null && Math.hypot(px - c.x, py - c.y) <= TOLERANCE + 2) {
            return { shapeId: shape.id, handle: `node:${idx}` };
          }
        }

        for (let idx = 0; idx < coords.length - 1; idx++) {
          const c1 = coords[idx];
          const c2 = coords[idx + 1];
          if (
            c1.x !== null &&
            c1.y !== null &&
            c2.x !== null &&
            c2.y !== null &&
            distToSegment(px, py, c1.x, c1.y, c2.x, c2.y) <= TOLERANCE
          ) {
            return { shapeId: shape.id, handle: 'body' };
          }
        }
        continue;
      }

      if (x1 === null || y1 === null || !shape.p2) continue;
      const x2 = this.timeToX(shape.p2.time);
      const y2 = this.series.priceToCoordinate(shape.p2.price);
      if (x2 === null || y2 === null) continue;

      if (shape.type === 'long' || shape.type === 'short') {
        const { tpPrice, slPrice } = resolvePositionLevels(shape);
        const yEntry = y1;
        const yTp = this.series.priceToCoordinate(tpPrice);
        const ySl = this.series.priceToCoordinate(slPrice);
        if (yTp === null || ySl === null) continue;

        const left = Math.min(x1, x2);
        const right = Math.max(x1, x2, left + 90);

        if (Math.hypot(px - left, py - yTp) <= TOLERANCE + 2) {
          return { shapeId: shape.id, handle: 'tp' };
        }
        if (Math.hypot(px - left, py - ySl) <= TOLERANCE + 2) {
          return { shapeId: shape.id, handle: 'sl' };
        }
        if (Math.hypot(px - left, py - yEntry) <= TOLERANCE + 2) {
          return { shapeId: shape.id, handle: 'p1' };
        }
        if (Math.hypot(px - right, py - yEntry) <= TOLERANCE + 2) {
          return { shapeId: shape.id, handle: 'right' };
        }

        const top = Math.min(yEntry, yTp, ySl) - 4;
        const bottom = Math.max(yEntry, yTp, ySl) + 4;
        if (px >= left - 4 && px <= right + 4 && py >= top && py <= bottom) {
          return { shapeId: shape.id, handle: 'body' };
        }
        continue;
      }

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
      } else if (
        shape.type === 'box' ||
        shape.type === 'fib' ||
        shape.type === 'ruler'
      ) {
        const left = Math.min(x1, x2) - 4;
        const right = Math.max(x1, x2, left + 80) + 4;
        const top = Math.min(y1, y2) - 4;
        const bottom = Math.max(y1, y2) + 4;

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