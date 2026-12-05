import { useEffect, useRef, useState } from 'react';
import {
  createChart,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  type IChartApi,
  type ISeriesApi,
  type CandlestickData,
  type Time,
} from 'lightweight-charts';
import {
  Crosshair,
  Slash,
  TrendingUp,
  MoveUpRight,
  Minus,
  SeparatorVertical,
  Square,
  AlignJustify,
  ArrowUpRight,
  ArrowDownRight,
  Type,
  Ruler,
  Magnet,
  Eye,
  EyeOff,
  Undo2,
  Trash2,
  SlidersHorizontal,
} from 'lucide-react';
import {
  ChartDrawingPrimitive,
  type DrawingTool,
  type ChartPoint,
} from './DrawingPrimitive';

const TIMEFRAMES = ['1m', '3m', '5m', '15m', '30m', '1h', '4h', 'D'];

const TF_SECONDS: Record<string, number> = {
  '1m': 60,
  '3m': 180,
  '5m': 300,
  '15m': 900,
  '30m': 1800,
  '1h': 3600,
  '4h': 14400,
  D: 86400,
};

const API_BASE_URL = 'http://localhost:3001';
const WS_URL = 'ws://localhost:3001';

function snapPriceToCandle(
  rawPrice: number,
  targetTime: number,
  candles: CandlestickData<Time>[]
): number {
  if (!candles || candles.length === 0) return rawPrice;

  let closest = candles[0];
  let minTimeDiff = Math.abs(Number(closest.time) - targetTime);

  for (let i = 1; i < candles.length; i++) {
    const diff = Math.abs(Number(candles[i].time) - targetTime);
    if (diff < minTimeDiff) {
      minTimeDiff = diff;
      closest = candles[i];
    }
  }

  const levels = [closest.open, closest.high, closest.low, closest.close];
  let snapped = levels[0];
  let minPriceDiff = Math.abs(rawPrice - snapped);

  for (const lvl of levels) {
    const diff = Math.abs(rawPrice - lvl);
    if (diff < minPriceDiff) {
      minPriceDiff = diff;
      snapped = lvl;
    }
  }
  return snapped;
}

export default function TradingChart() {
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const drawingPrimitiveRef = useRef<ChartDrawingPrimitive | null>(null);

  const candlesDataRef = useRef<CandlestickData<Time>[]>([]);
  const isFetchingHistoryRef = useRef<boolean>(false);

  const symbolRef = useRef<string>('XAUUSD');
  const timeframeRef = useRef<string>('30m');

  const activeToolRef = useRef<DrawingTool>('cursor');
  const firstPointRef = useRef<ChartPoint | null>(null);
  const magnetRef = useRef<boolean>(false);

  const [symbol] = useState('XAUUSD');
  const [timeframe, setTimeframe] = useState('30m');
  const [activeTool, setActiveTool] = useState<DrawingTool>('cursor');
  const [magnetEnabled, setMagnetEnabled] = useState(false);
  const [drawingsVisible, setDrawingsVisible] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);
  const [ohlc, setOhlc] = useState<{ o: number; h: number; l: number; c: number } | null>(null);

  const selectTool = (tool: DrawingTool) => {
    setActiveTool(tool);
    activeToolRef.current = tool;
    firstPointRef.current = null;
    drawingPrimitiveRef.current?.setDraft(null);
  };

  const toggleMagnet = () => {
    const next = !magnetEnabled;
    setMagnetEnabled(next);
    magnetRef.current = next;
  };

  const toggleDrawingsVisibility = () => {
    const next = !drawingsVisible;
    setDrawingsVisible(next);
    drawingPrimitiveRef.current?.setVisibility(next);
  };

  const fetchCandles = async (sym: string, tf: string, endTime?: number) => {
    try {
      const url = new URL(`${API_BASE_URL}/api/candles`);
      url.searchParams.set('symbol', sym);
      url.searchParams.set('timeframe', tf);
      if (endTime) {
        url.searchParams.set('endTime', String(endTime));
      }

      const res = await fetch(url.toString());
      if (!res.ok) return [];

      const rawData = await res.json();
      if (!Array.isArray(rawData)) return [];

      return rawData.map((c: any) => ({
        time: Number(c.time) as Time,
        open: Number(c.open),
        high: Number(c.high),
        low: Number(c.low),
        close: Number(c.close),
      }));
    } catch (err) {
      console.error('Lỗi tải dữ liệu nến:', err);
      return [];
    }
  };

  useEffect(() => {
    if (!chartContainerRef.current) return;

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: '#ffffff' },
        textColor: '#131722',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif',
      },
      grid: {
        vertLines: { color: '#f0f3fa' },
        horzLines: { color: '#f0f3fa' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
      },
      rightPriceScale: {
        borderColor: '#e0e3eb',
        scaleMargins: { top: 0.1, bottom: 0.1 },
      },
      timeScale: {
        borderColor: '#e0e3eb',
        timeVisible: true,
        secondsVisible: false,
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#089981',
      downColor: '#f23645',
      borderVisible: false,
      wickUpColor: '#089981',
      wickDownColor: '#f23645',
    });

    const drawingPrimitive = new ChartDrawingPrimitive(() => candlesDataRef.current);
    candleSeries.attachPrimitive(drawingPrimitive);
    drawingPrimitiveRef.current = drawingPrimitive;

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;

    fetchCandles(symbolRef.current, timeframeRef.current).then((initialData) => {
      if (initialData.length > 0 && candleSeriesRef.current) {
        candlesDataRef.current = initialData;
        candleSeriesRef.current.setData(initialData);
        const last = initialData[initialData.length - 1];
        setOhlc({ o: last.open, h: last.high, l: last.low, c: last.close });
      }
    });

    const resolveChartPoint = (
      point: { x: number; y: number },
      paramTime?: Time
    ): ChartPoint | null => {
      const rawPrice = candleSeries.coordinateToPrice(point.y);
      if (rawPrice === null) return null;

      let resolvedTime = paramTime ? Number(paramTime) : null;
      if (resolvedTime === null) {
        const logical = chart.timeScale().coordinateToLogical(point.x);
        const list = candlesDataRef.current;
        if (logical !== null && list.length > 0) {
          const tfSec = TF_SECONDS[timeframeRef.current] || 1800;
          const lastIdx = list.length - 1;
          resolvedTime = Number(list[lastIdx].time) + (Math.round(logical) - lastIdx) * tfSec;
        }
      }
      if (resolvedTime === null) return null;

      const finalPrice = magnetRef.current
        ? snapPriceToCandle(Number(rawPrice), resolvedTime, candlesDataRef.current)
        : Number(rawPrice);

      return { time: resolvedTime, price: finalPrice };
    };

    chart.subscribeClick((param) => {
      if (!param.point) return;
      const tool = activeToolRef.current;
      if (tool === 'cursor') return;

      const clickedPoint = resolveChartPoint(param.point, param.time);
      if (!clickedPoint) return;

      if (tool === 'hline' || tool === 'vline') {
        drawingPrimitive.addShape({
          id: Date.now().toString(),
          type: tool,
          p1: clickedPoint,
          color: '#2962ff',
        });
        selectTool('cursor');
        return;
      }

      if (tool === 'text') {
        const note = window.prompt('Nhập nội dung ghi chú trên chart:');
        if (note && note.trim()) {
          drawingPrimitive.addShape({
            id: Date.now().toString(),
            type: 'text',
            p1: clickedPoint,
            text: note.trim(),
            color: '#131722',
          });
        }
        selectTool('cursor');
        return;
      }

      if (!firstPointRef.current) {
        firstPointRef.current = clickedPoint;
      } else {
        drawingPrimitive.addShape({
          id: Date.now().toString(),
          type: tool,
          p1: firstPointRef.current,
          p2: clickedPoint,
          color: '#2962ff',
        });
        selectTool('cursor');
      }
    });

    chart.subscribeCrosshairMove((param) => {
      if (param.time && param.seriesData) {
        const data = param.seriesData.get(candleSeries) as CandlestickData<Time> | undefined;
        if (data) {
          setOhlc({ o: data.open, h: data.high, l: data.low, c: data.close });
        }
      }

      const tool = activeToolRef.current;
      if (
        tool !== 'cursor' &&
        tool !== 'hline' &&
        tool !== 'vline' &&
        tool !== 'text' &&
        firstPointRef.current &&
        param.point
      ) {
        const hoverPoint = resolveChartPoint(param.point, param.time);
        if (hoverPoint) {
          drawingPrimitive.setDraft({
            id: 'draft',
            type: tool,
            p1: firstPointRef.current,
            p2: hoverPoint,
            color: '#2962ff',
          });
        }
      }
    });

    chart.timeScale().subscribeVisibleLogicalRangeChange(async (logicalRange) => {
      if (!logicalRange) return;
      if (logicalRange.from < 15 && !isFetchingHistoryRef.current) {
        const oldestCandle = candlesDataRef.current[0];
        if (!oldestCandle) return;

        isFetchingHistoryRef.current = true;
        try {
          const olderCandles = await fetchCandles(
            symbolRef.current,
            timeframeRef.current,
            Number(oldestCandle.time)
          );

          const filteredOlder = olderCandles.filter(
            (c) => Number(c.time) < Number(oldestCandle.time)
          );

          if (filteredOlder.length > 0 && candleSeriesRef.current) {
            const mergedData = [...filteredOlder, ...candlesDataRef.current];
            candlesDataRef.current = mergedData;
            candleSeriesRef.current.setData(mergedData);
          }
        } finally {
          isFetchingHistoryRef.current = false;
        }
      }
    });

    const handleResize = () => {
      if (chartContainerRef.current) {
        chart.applyOptions({
          width: chartContainerRef.current.clientWidth,
          height: chartContainerRef.current.clientHeight,
        });
      }
    };
    window.addEventListener('resize', handleResize);
    handleResize();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') selectTool('cursor');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        drawingPrimitiveRef.current?.undoLast();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeyDown);
      chart.remove();
    };
  }, []);

  // WebSocket nhận trọn bộ OHLC từng tick từ MT5
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number;

    const connectWs = () => {
      ws = new WebSocket(WS_URL);

      ws.onopen = () => setWsConnected(true);
      ws.onclose = () => {
        setWsConnected(false);
        reconnectTimer = window.setTimeout(connectWs, 3000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type !== 'TICK' || !candleSeriesRef.current) return;
          if (msg.symbol && msg.symbol !== symbolRef.current) return;

          const tickTime = Number(msg.time);
          const tfSec = TF_SECONDS[timeframeRef.current] || 1800;
          const candleTime = (Math.floor(tickTime / tfSec) * tfSec) as Time;

          // Hỗ trợ cả định dạng mới (open/high/low/close) lẫn fallback nếu chỉ có price
          const close = Number(msg.close ?? msg.price);
          const open = Number(msg.open ?? close);
          const high = Number(msg.high ?? close);
          const low = Number(msg.low ?? close);

          const list = candlesDataRef.current;
          const lastCandle = list[list.length - 1];

          if (lastCandle && Number(lastCandle.time) === Number(candleTime)) {
            const updated: CandlestickData<Time> = {
              ...lastCandle,
              high: Math.max(lastCandle.high, high),
              low: Math.min(lastCandle.low, low),
              close: close,
            };
            list[list.length - 1] = updated;
            candleSeriesRef.current.update(updated);
            setOhlc({ o: updated.open, h: updated.high, l: updated.low, c: updated.close });
          } else if (!lastCandle || Number(candleTime) > Number(lastCandle.time)) {
            const newCandle: CandlestickData<Time> = {
              time: candleTime,
              open: open,
              high: high,
              low: low,
              close: close,
            };
            list.push(newCandle);
            candleSeriesRef.current.update(newCandle);
            setOhlc({ o: open, h: high, l: low, c: close });
          }
        } catch (err) {
          console.error('Lỗi xử lý tick WebSocket:', err);
        }
      };
    };

    connectWs();

    return () => {
      window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  const handleTimeframeChange = async (tf: string) => {
    setTimeframe(tf);
    timeframeRef.current = tf;

    const newData = await fetchCandles(symbolRef.current, tf);
    if (candleSeriesRef.current) {
      candlesDataRef.current = newData;
      candleSeriesRef.current.setData(newData);
      if (newData.length > 0) {
        const last = newData[newData.length - 1];
        setOhlc({ o: last.open, h: last.high, l: last.low, c: last.close });
      }
    }
  };

  const drawingTools = [
    { id: 'cursor' as DrawingTool, icon: Crosshair, title: 'Con trỏ' },
    { id: 'trendline' as DrawingTool, icon: Slash, title: 'Đường xu hướng (Trend Line)' },
    { id: 'ray' as DrawingTool, icon: TrendingUp, title: 'Tia phóng thẳng (Ray - Kéo dài vô tận)' },
    { id: 'arrow' as DrawingTool, icon: MoveUpRight, title: 'Mũi tên (Arrow)' },
    { id: 'hline' as DrawingTool, icon: Minus, title: 'Đường ngang (SNR)' },
    { id: 'vline' as DrawingTool, icon: SeparatorVertical, title: 'Đường dọc (Mốc phiên / Tin tức)' },
    { id: 'box' as DrawingTool, icon: Square, title: 'Vùng chữ nhật (Order Block / FVG)' },
    { id: 'fib' as DrawingTool, icon: AlignJustify, title: 'Fibonacci Retracement' },
    { id: 'long' as DrawingTool, icon: ArrowUpRight, title: 'Long Position (Tính RR)' },
    { id: 'short' as DrawingTool, icon: ArrowDownRight, title: 'Short Position (Tính RR)' },
    { id: 'text' as DrawingTool, icon: Type, title: 'Ghi chú chữ (Text)' },
    { id: 'ruler' as DrawingTool, icon: Ruler, title: 'Thước đo giá & thời gian' },
  ];

  return (
    <div className="flex flex-col h-screen w-screen bg-white text-[#131722] select-none overflow-hidden">
      {/* TOP NAVBAR */}
      <header className="h-10 border-b border-[#e0e3eb] flex items-center px-2 gap-2 text-sm">
        <div className="font-bold px-2 py-1 hover:bg-[#f0f3fa] rounded cursor-pointer">
          {symbol}
        </div>
        <div className="h-5 w-[1px] bg-[#e0e3eb]" />

        <div className="flex items-center gap-0.5">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              onClick={() => handleTimeframeChange(tf)}
              className={`px-2 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                timeframe === tf
                  ? 'bg-[#e3effd] text-[#2962ff]'
                  : 'hover:bg-[#f0f3fa] text-[#131722]'
              }`}
            >
              {tf}
            </button>
          ))}
        </div>

        <div className="h-5 w-[1px] bg-[#e0e3eb]" />
        <button className="flex items-center gap-1 px-2 py-1 hover:bg-[#f0f3fa] rounded text-xs cursor-pointer">
          <SlidersHorizontal size={14} />
          <span>Indicators</span>
        </button>

        <div className="ml-auto flex items-center gap-2">
          {magnetEnabled && (
            <span className="text-xs text-amber-700 bg-amber-50 px-2 py-0.5 rounded font-medium">
              Magnet ON
            </span>
          )}
          {activeTool !== 'cursor' && (
            <span className="text-xs text-[#2962ff] bg-[#e3effd] px-2 py-0.5 rounded">
              Click lên chart để vẽ · ESC hủy
            </span>
          )}
          <span
            className={`flex items-center gap-1.5 text-xs px-2 py-0.5 rounded font-medium ${
              wsConnected
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-gray-100 text-gray-500'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                wsConnected ? 'bg-emerald-500 animate-pulse' : 'bg-gray-400'
              }`}
            />
            {wsConnected ? 'Live' : 'Offline'}
          </span>
        </div>
      </header>

      {/* BODY: LEFT TOOLBAR + MAIN CHART */}
      <div className="flex flex-1 overflow-hidden">
        {/* LEFT TOOLBAR */}
        <aside className="w-12 border-r border-[#e0e3eb] flex flex-col items-center py-2 gap-1.5 overflow-y-auto">
          {drawingTools.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                title={tool.title}
                onClick={() => selectTool(tool.id)}
                className={`p-2 rounded hover:bg-[#f0f3fa] cursor-pointer ${
                  activeTool === tool.id ? 'text-[#2962ff] bg-[#e3effd]' : 'text-[#131722]'
                }`}
              >
                <Icon size={17} strokeWidth={1.75} />
              </button>
            );
          })}

          <div className="w-6 h-[1px] bg-[#e0e3eb] my-1" />

          <button
            title="Chế độ Nam châm (Hút vào đỉnh/đáy nến)"
            onClick={toggleMagnet}
            className={`p-2 rounded hover:bg-[#f0f3fa] cursor-pointer ${
              magnetEnabled ? 'text-[#2962ff] bg-[#e3effd]' : 'text-[#131722]'
            }`}
          >
            <Magnet size={17} strokeWidth={1.75} />
          </button>

          <button
            title={drawingsVisible ? 'Ẩn tất cả hình vẽ' : 'Hiện tất cả hình vẽ'}
            onClick={toggleDrawingsVisibility}
            className={`p-2 rounded hover:bg-[#f0f3fa] cursor-pointer ${
              !drawingsVisible ? 'text-[#2962ff] bg-[#e3effd]' : 'text-[#131722]'
            }`}
          >
            {drawingsVisible ? <Eye size={17} strokeWidth={1.75} /> : <EyeOff size={17} strokeWidth={1.75} />}
          </button>

          <button
            title="Hoàn tác hình vừa vẽ (Ctrl+Z)"
            onClick={() => drawingPrimitiveRef.current?.undoLast()}
            className="p-2 rounded hover:bg-[#f0f3fa] text-[#131722] cursor-pointer"
          >
            <Undo2 size={17} strokeWidth={1.75} />
          </button>

          <div className="mt-auto">
            <button
              title="Xóa tất cả hình vẽ"
              onClick={() => drawingPrimitiveRef.current?.clearAll()}
              className="p-2 rounded hover:bg-[#f0f3fa] text-[#131722] cursor-pointer"
            >
              <Trash2 size={17} strokeWidth={1.75} />
            </button>
          </div>
        </aside>

        {/* MAIN CHART AREA */}
        <main className={`relative flex-1 h-full ${activeTool !== 'cursor' ? 'cursor-crosshair' : ''}`}>
          <div className="absolute top-3 left-3 z-10 pointer-events-none flex flex-col gap-1">
            <div className="flex items-center gap-2 text-sm">
              <span className="font-semibold">Gold Spot / U.S. Dollar</span>
              <span className="text-gray-400">·</span>
              <span className="font-medium text-gray-600">{timeframe}</span>
            </div>
            {ohlc && (
              <div className="flex items-center gap-2 text-xs font-mono">
                <span>O <b className="text-[#089981]">{ohlc.o}</b></span>
                <span>H <b className="text-[#089981]">{ohlc.h}</b></span>
                <span>L <b className="text-[#089981]">{ohlc.l}</b></span>
                <span>C <b className="text-[#089981]">{ohlc.c}</b></span>
              </div>
            )}
          </div>

          <div ref={chartContainerRef} className="w-full h-full" />
        </main>
      </div>

      {/* BOTTOM STATUS BAR */}
      <footer className="h-7 border-t border-[#e0e3eb] flex items-center justify-between px-3 text-xs text-gray-600">
        <div className="flex items-center gap-3">
          {['1D', '5D', '1M', '3M', '6M', 'YTD', '1Y', 'All'].map((range) => (
            <button key={range} className="hover:text-[#2962ff] font-medium">
              {range}
            </button>
          ))}
        </div>
        <div className="font-mono">UTC+7</div>
      </footer>
    </div>
  );
}