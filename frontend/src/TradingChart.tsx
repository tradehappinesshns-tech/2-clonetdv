import { useEffect, useRef, useState } from 'react';
import {
  createChart,
  CandlestickSeries,
  LineSeries,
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
  Redo2,
  Trash2,
  SlidersHorizontal,
  Plus,
  ChevronDown,
  CandlestickChart,
  LineChart,
  AlarmClock,
  Rewind,
  Search,
  Settings,
  Maximize2,
  Camera,
  Lightbulb,
  Play,
  Pause,
  SkipForward,
  Scissors,
  X,
} from 'lucide-react';
import {
  ChartDrawingPrimitive,
  type DrawingTool,
  type ChartPoint,
} from './DrawingPrimitive';

const PINNED_TIMEFRAMES = [
  '5s',
  '15s',
  '30s',
  '1m',
  '3m',
  '5m',
  '15m',
  '30m',
  '45m',
  '1h',
  '2h',
  '3h',
  '4h',
  'D',
  'W',
  'M',
];

const EXTRA_TIMEFRAMES = [
  { group: 'SECONDS', items: ['5s', '15s', '30s'] },
  { group: 'MINUTES', items: ['1m', '3m', '5m', '15m', '30m', '45m'] },
  { group: 'HOURS', items: ['1h', '2h', '3h', '4h'] },
  { group: 'DAYS / WEEKS', items: ['D', 'W', 'M'] },
];

const TF_SECONDS: Record<string, number> = {
  '5s': 5,
  '15s': 15,
  '30s': 30,
  '1m': 60,
  '3m': 180,
  '5m': 300,
  '15m': 900,
  '30m': 1800,
  '45m': 2700,
  '1h': 3600,
  '2h': 7200,
  '3h': 10800,
  '4h': 14400,
  D: 86400,
  W: 604800,
  M: 2592000,
};

const SECOND_TFS = new Set(['5s', '15s', '30s']);
const SYMBOLS = ['XAUUSD', 'BTCUSD', 'EURUSD', 'GBPUSD', 'US30'];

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

type ReplayMode = 'off' | 'selecting' | 'active';

export default function TradingChart() {
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const lineSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const drawingPrimitiveRef = useRef<ChartDrawingPrimitive | null>(null);

  // Dữ liệu gốc toàn bộ nến & dữ liệu đang hiển thị
  const fullCandlesRef = useRef<CandlestickData<Time>[]>([]);
  const candlesDataRef = useRef<CandlestickData<Time>[]>([]);
  const isFetchingHistoryRef = useRef<boolean>(false);

  // Refs cho Bar Replay
  const replayModeRef = useRef<ReplayMode>('off');
  const replayIndexRef = useRef<number>(0);
  const replayTimerRef = useRef<number | null>(null);
  const replayCutLineRef = useRef<HTMLDivElement | null>(null);

  const symbolRef = useRef<string>('XAUUSD');
  const timeframeRef = useRef<string>('15m');
  const chartTypeRef = useRef<'candles' | 'hollow' | 'line'>('candles');

  const activeToolRef = useRef<DrawingTool>('cursor');
  const firstPointRef = useRef<ChartPoint | null>(null);
  const magnetRef = useRef<boolean>(false);

  const [symbol, setSymbol] = useState('XAUUSD');
  const [timeframe, setTimeframe] = useState('15m');
  const [chartType, setChartType] = useState<'candles' | 'hollow' | 'line'>('candles');
  const [showSymbolMenu, setShowSymbolMenu] = useState(false);
  const [showTfDropdown, setShowTfDropdown] = useState(false);
  const [showChartTypeMenu, setShowChartTypeMenu] = useState(false);

  // States cho Bar Replay
  const [replayMode, setReplayMode] = useState<ReplayMode>('off');
  const [isReplayPlaying, setIsReplayPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState<number>(1);
  const [replayProgress, setReplayProgress] = useState<{ current: number; total: number }>({
    current: 0,
    total: 0,
  });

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

  const renderVisibleCandles = (visibleData: CandlestickData<Time>[]) => {
    candlesDataRef.current = visibleData;
    if (candleSeriesRef.current) {
      candleSeriesRef.current.setData(visibleData);
    }
    if (lineSeriesRef.current) {
      lineSeriesRef.current.setData(
        visibleData.map((c) => ({ time: c.time, value: c.close }))
      );
    }
    if (visibleData.length > 0) {
      const last = visibleData[visibleData.length - 1];
      setOhlc({ o: last.open, h: last.high, l: last.low, c: last.close });
    } else {
      setOhlc(null);
    }
  };

  const syncSeriesData = (data: CandlestickData<Time>[]) => {
    fullCandlesRef.current = data;
    renderVisibleCandles(data);
  };

  // --- CÁC HÀM ĐIỀU KHIỂN BAR REPLAY ---
  const stopReplayTimer = () => {
    if (replayTimerRef.current !== null) {
      window.clearInterval(replayTimerRef.current);
      replayTimerRef.current = null;
    }
    setIsReplayPlaying(false);
  };

  const enterReplaySelectMode = () => {
    stopReplayTimer();
    selectTool('cursor');
    setReplayMode('selecting');
    replayModeRef.current = 'selecting';
  };

  const startReplayAtIndex = (idx: number) => {
    const full = fullCandlesRef.current;
    if (full.length === 0) return;

    const clampedIdx = Math.max(0, Math.min(idx, full.length - 1));
    replayIndexRef.current = clampedIdx;
    replayModeRef.current = 'active';
    setReplayMode('active');
    setReplayProgress({ current: clampedIdx + 1, total: full.length });

    if (replayCutLineRef.current) {
      replayCutLineRef.current.style.display = 'none';
    }

    renderVisibleCandles(full.slice(0, clampedIdx + 1));
  };

  const stepReplayForward = () => {
    const full = fullCandlesRef.current;
    const nextIdx = replayIndexRef.current + 1;

    if (nextIdx >= full.length) {
      stopReplayTimer();
      return;
    }

    replayIndexRef.current = nextIdx;
    setReplayProgress({ current: nextIdx + 1, total: full.length });

    const nextCandle = full[nextIdx];
    candlesDataRef.current.push(nextCandle);
    candleSeriesRef.current?.update(nextCandle);
    lineSeriesRef.current?.update({ time: nextCandle.time, value: nextCandle.close });
    setOhlc({
      o: nextCandle.open,
      h: nextCandle.high,
      l: nextCandle.low,
      c: nextCandle.close,
    });
  };

  const toggleReplayPlay = () => {
    if (isReplayPlaying) {
      stopReplayTimer();
      return;
    }

    if (replayIndexRef.current >= fullCandlesRef.current.length - 1) {
      return;
    }

    setIsReplayPlaying(true);
    const intervalMs = Math.max(80, Math.round(600 / replaySpeed));
    replayTimerRef.current = window.setInterval(() => {
      stepReplayForward();
    }, intervalMs);
  };

  const changeReplaySpeed = (speed: number) => {
    setReplaySpeed(speed);
    if (isReplayPlaying) {
      stopReplayTimer();
      setIsReplayPlaying(true);
      const intervalMs = Math.max(80, Math.round(600 / speed));
      replayTimerRef.current = window.setInterval(() => {
        stepReplayForward();
      }, intervalMs);
    }
  };

  const exitReplay = () => {
    stopReplayTimer();
    setReplayMode('off');
    replayModeRef.current = 'off';
    if (replayCutLineRef.current) {
      replayCutLineRef.current.style.display = 'none';
    }
    renderVisibleCandles([...fullCandlesRef.current]);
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

    const lineSeries = chart.addSeries(LineSeries, {
      color: '#2962ff',
      lineWidth: 2,
      visible: false,
    });

    const drawingPrimitive = new ChartDrawingPrimitive(() => candlesDataRef.current);
    candleSeries.attachPrimitive(drawingPrimitive);
    drawingPrimitiveRef.current = drawingPrimitive;

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    lineSeriesRef.current = lineSeries;

    fetchCandles(symbolRef.current, timeframeRef.current).then((initialData) => {
      if (initialData.length > 0) {
        syncSeriesData(initialData);
        chart.timeScale().fitContent();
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
          const tfSec = TF_SECONDS[timeframeRef.current] || 900;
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

      // Xử lý click chọn điểm cắt khi đang ở chế độ Bar Replay Selecting
      if (replayModeRef.current === 'selecting') {
        const full = fullCandlesRef.current;
        if (full.length === 0) return;

        let targetIdx = -1;
        if (param.time) {
          const clickedTime = Number(param.time);
          targetIdx = full.findIndex((c) => Number(c.time) === clickedTime);
        }
        if (targetIdx < 0) {
          const logical = chart.timeScale().coordinateToLogical(param.point.x);
          if (logical !== null) {
            targetIdx = Math.max(0, Math.min(Math.round(logical), full.length - 1));
          }
        }
        if (targetIdx >= 0) {
          startReplayAtIndex(targetIdx);
        }
        return;
      }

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
      // Hiển thị vạch cắt màu xanh khi di chuột chọn điểm bắt đầu Replay
      if (replayModeRef.current === 'selecting' && replayCutLineRef.current) {
        if (param.point && param.point.x >= 0) {
          replayCutLineRef.current.style.display = 'block';
          replayCutLineRef.current.style.transform = `translateX(${param.point.x}px)`;
        } else {
          replayCutLineRef.current.style.display = 'none';
        }
      }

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
      if (SECOND_TFS.has(timeframeRef.current) || replayModeRef.current !== 'off') return;

      if (logicalRange.from < 15 && !isFetchingHistoryRef.current) {
        const oldestCandle = fullCandlesRef.current[0];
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

          if (filteredOlder.length > 0) {
            syncSeriesData([...filteredOlder, ...fullCandlesRef.current]);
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
      if (e.key === 'Escape') {
        selectTool('cursor');
        setShowSymbolMenu(false);
        setShowTfDropdown(false);
        setShowChartTypeMenu(false);
        if (replayModeRef.current === 'selecting') {
          exitReplay();
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        drawingPrimitiveRef.current?.undoLast();
      }
      // Phím tắt tua tiến 1 nến khi đang Replay: Shift + ArrowRight
      if (replayModeRef.current === 'active' && e.shiftKey && e.key === 'ArrowRight') {
        e.preventDefault();
        stepReplayForward();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      stopReplayTimer();
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeyDown);
      chart.remove();
    };
  }, []);

  // WebSocket nhận tick & cập nhật cả nến phút lẫn nến giây (5s, 15s, 30s)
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

          const currentTf = timeframeRef.current;
          const isSecondTf = SECOND_TFS.has(currentTf);
          const tfSec = TF_SECONDS[currentTf] || 900;

          const rawTime = isSecondTf
            ? Number(msg.serverTime ?? Math.floor(Date.now() / 1000))
            : Number(msg.time);
          const candleTime = (Math.floor(rawTime / tfSec) * tfSec) as Time;

          const close = Number(msg.close ?? msg.price);
          const open = isSecondTf ? close : Number(msg.open ?? close);
          const high = isSecondTf ? close : Number(msg.high ?? close);
          const low = isSecondTf ? close : Number(msg.low ?? close);

          const full = fullCandlesRef.current;
          const lastCandle = full[full.length - 1];

          if (!isSecondTf && lastCandle && Number(candleTime) - Number(lastCandle.time) > tfSec * 2) {
            return;
          }

          if (lastCandle && Number(lastCandle.time) === Number(candleTime)) {
            const updated: CandlestickData<Time> = {
              ...lastCandle,
              open: isSecondTf ? lastCandle.open : open,
              high: Math.max(lastCandle.high, high),
              low: Math.min(lastCandle.low, low),
              close: close,
            };
            full[full.length - 1] = updated;

            // Chỉ vẽ lên chart nếu không ở chế độ Replay
            if (replayModeRef.current === 'off') {
              candlesDataRef.current[candlesDataRef.current.length - 1] = updated;
              candleSeriesRef.current.update(updated);
              lineSeriesRef.current?.update({ time: candleTime, value: close });
              setOhlc({ o: updated.open, h: updated.high, l: updated.low, c: updated.close });
            }
          } else if (!lastCandle || Number(candleTime) > Number(lastCandle.time)) {
            const newCandle: CandlestickData<Time> = {
              time: candleTime,
              open: open,
              high: high,
              low: low,
              close: close,
            };
            full.push(newCandle);

            if (replayModeRef.current === 'off') {
              candlesDataRef.current.push(newCandle);
              candleSeriesRef.current.update(newCandle);
              lineSeriesRef.current?.update({ time: candleTime, value: close });
              setOhlc({ o: open, h: high, l: low, c: close });
            }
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
    if (replayModeRef.current !== 'off') {
      exitReplay();
    }

    setTimeframe(tf);
    timeframeRef.current = tf;
    setShowTfDropdown(false);

    chartRef.current?.timeScale().applyOptions({
      secondsVisible: SECOND_TFS.has(tf),
    });

    const newData = await fetchCandles(symbolRef.current, tf);
    if (newData.length > 0 || SECOND_TFS.has(tf)) {
      syncSeriesData(newData);
      chartRef.current?.timeScale().fitContent();
    }
  };

  const handleSymbolChange = async (sym: string) => {
    if (replayModeRef.current !== 'off') {
      exitReplay();
    }

    setSymbol(sym);
    symbolRef.current = sym;
    setShowSymbolMenu(false);

    const newData = await fetchCandles(sym, timeframeRef.current);
    if (newData.length > 0 || SECOND_TFS.has(timeframeRef.current)) {
      syncSeriesData(newData);
      chartRef.current?.timeScale().fitContent();
    }
  };

  const handleChartTypeChange = (type: 'candles' | 'hollow' | 'line') => {
    setChartType(type);
    chartTypeRef.current = type;
    setShowChartTypeMenu(false);

    if (!candleSeriesRef.current || !lineSeriesRef.current) return;

    if (type === 'line') {
      candleSeriesRef.current.applyOptions({ visible: false });
      lineSeriesRef.current.applyOptions({ visible: true });
    } else if (type === 'hollow') {
      lineSeriesRef.current.applyOptions({ visible: false });
      candleSeriesRef.current.applyOptions({
        visible: true,
        upColor: 'transparent',
        downColor: '#f23645',
        borderVisible: true,
        borderUpColor: '#089981',
        borderDownColor: '#f23645',
      });
    } else {
      lineSeriesRef.current.applyOptions({ visible: false });
      candleSeriesRef.current.applyOptions({
        visible: true,
        upColor: '#089981',
        downColor: '#f23645',
        borderVisible: false,
      });
    }
  };

  const handleScreenshot = () => {
    if (!chartRef.current) return;
    const canvas = chartRef.current.takeScreenshot();
    const link = document.createElement('a');
    link.download = `${symbol}_${timeframe}_${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const handleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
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
      {/* TOP NAVBAR GIỐNG TRADINGVIEW */}
      <header className="h-[38px] border-b border-[#e0e3eb] flex items-center px-2 gap-1 text-[13px] bg-white z-30">
        {/* Avatar User */}
        <div
          title="Profile"
          className="w-6 h-6 rounded-full bg-gradient-to-tr from-emerald-600 to-teal-400 text-white font-bold text-xs flex items-center justify-center mr-1 cursor-pointer shrink-0"
        >
          I
        </div>

        {/* Symbol Selector + Compare (+) */}
        <div className="relative flex items-center">
          <button
            onClick={() => setShowSymbolMenu((v) => !v)}
            className="flex items-center gap-1.5 font-bold px-2 py-1 hover:bg-[#f0f3fa] rounded-full cursor-pointer text-[#131722]"
          >
            <span>{symbol}</span>
            <CandlestickChart size={14} className="text-gray-500" />
          </button>

          {showSymbolMenu && (
            <div className="absolute top-8 left-0 w-40 bg-white border border-[#e0e3eb] rounded-md shadow-lg py-1 z-50">
              {SYMBOLS.map((s) => (
                <button
                  key={s}
                  onClick={() => handleSymbolChange(s)}
                  className={`w-full text-left px-3 py-1.5 text-xs hover:bg-[#f0f3fa] flex items-center justify-between ${
                    symbol === s ? 'font-bold text-[#2962ff] bg-[#e3effd]/50' : ''
                  }`}
                >
                  <span>{s}</span>
                  {symbol === s && <span>✓</span>}
                </button>
              ))}
            </div>
          )}

          <button
            title="Compare or Add Symbol"
            onClick={() => setShowSymbolMenu((v) => !v)}
            className="w-6 h-6 rounded-full border border-[#e0e3eb] flex items-center justify-center hover:bg-[#f0f3fa] text-gray-600 ml-0.5 cursor-pointer"
          >
            <Plus size={13} />
          </button>
        </div>

        <div className="h-5 w-[1px] bg-[#e0e3eb] mx-1" />

        {/* Timeframes Strip + Dropdown */}
        <div className="relative flex items-center gap-0.5">
          {PINNED_TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              onClick={() => handleTimeframeChange(tf)}
              className={`px-1.5 py-1 rounded text-[13px] font-medium transition-colors cursor-pointer ${
                timeframe === tf
                  ? 'bg-[#f0f3fa] text-[#131722] font-semibold'
                  : 'hover:bg-[#f0f3fa] text-[#131722]'
              }`}
            >
              {tf}
            </button>
          ))}

          <button
            title="Chọn khung thời gian khác"
            onClick={() => setShowTfDropdown((v) => !v)}
            className="p-1 rounded hover:bg-[#f0f3fa] text-gray-600 cursor-pointer"
          >
            <ChevronDown size={13} />
          </button>

          {showTfDropdown && (
            <div className="absolute top-8 right-0 w-44 bg-white border border-[#e0e3eb] rounded-md shadow-lg py-1.5 z-50 max-h-80 overflow-y-auto">
              {EXTRA_TIMEFRAMES.map((grp) => (
                <div key={grp.group} className="mb-1">
                  <div className="px-3 py-1 text-[10px] font-semibold text-gray-400 tracking-wider">
                    {grp.group}
                  </div>
                  {grp.items.map((item) => (
                    <button
                      key={item}
                      onClick={() => handleTimeframeChange(item)}
                      className={`w-full text-left px-3 py-1 text-xs hover:bg-[#f0f3fa] flex justify-between ${
                        timeframe === item ? 'text-[#2962ff] font-semibold bg-[#e3effd]/60' : ''
                      }`}
                    >
                      <span>{item}</span>
                      {SECOND_TFS.has(item) && (
                        <span className="text-[10px] text-amber-600 font-medium">Live Tick</span>
                      )}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="h-5 w-[1px] bg-[#e0e3eb] mx-1" />

        {/* Chart Style Selector (Candles / Hollow / Line) */}
        <div className="relative flex items-center">
          <button
            title="Loại biểu đồ"
            onClick={() => setShowChartTypeMenu((v) => !v)}
            className="flex items-center gap-0.5 px-1.5 py-1 rounded bg-[#f0f3fa] hover:bg-[#e0e3eb]/60 cursor-pointer"
          >
            {chartType === 'line' ? <LineChart size={16} /> : <CandlestickChart size={16} />}
            <ChevronDown size={12} className="text-gray-500" />
          </button>

          {showChartTypeMenu && (
            <div className="absolute top-8 left-0 w-40 bg-white border border-[#e0e3eb] rounded-md shadow-lg py-1 z-50 text-xs">
              <button
                onClick={() => handleChartTypeChange('candles')}
                className="w-full text-left px-3 py-1.5 hover:bg-[#f0f3fa] flex items-center gap-2"
              >
                <CandlestickChart size={14} /> Candles
              </button>
              <button
                onClick={() => handleChartTypeChange('hollow')}
                className="w-full text-left px-3 py-1.5 hover:bg-[#f0f3fa] flex items-center gap-2"
              >
                <CandlestickChart size={14} className="text-emerald-600" /> Hollow Candles
              </button>
              <button
                onClick={() => handleChartTypeChange('line')}
                className="w-full text-left px-3 py-1.5 hover:bg-[#f0f3fa] flex items-center gap-2"
              >
                <LineChart size={14} /> Line
              </button>
            </div>
          )}
        </div>

        <div className="h-5 w-[1px] bg-[#e0e3eb] mx-1" />

        {/* Indicators */}
        <button className="flex items-center gap-1 px-2 py-1 hover:bg-[#f0f3fa] rounded cursor-pointer">
          <SlidersHorizontal size={15} />
          <span>Indicators</span>
          <ChevronDown size={12} className="text-gray-500" />
        </button>

        {/* Alert */}
        <button
          onClick={() => selectTool('hline')}
          className="flex items-center gap-1 px-2 py-1 hover:bg-[#f0f3fa] rounded cursor-pointer"
        >
          <AlarmClock size={15} />
          <span>Alert</span>
        </button>

        {/* Replay Button */}
        <button
          onClick={() => (replayMode === 'off' ? enterReplaySelectMode() : exitReplay())}
          className={`flex items-center gap-1 px-2 py-1 rounded cursor-pointer transition-colors ${
            replayMode !== 'off'
              ? 'bg-[#2962ff] text-white font-medium'
              : 'hover:bg-[#f0f3fa] text-[#131722]'
          }`}
        >
          <Rewind size={15} />
          <span>Replay</span>
        </button>

        <div className="h-5 w-[1px] bg-[#e0e3eb] mx-1" />

        {/* Undo / Redo */}
        <button
          title="Hoàn tác (Ctrl+Z)"
          onClick={() => drawingPrimitiveRef.current?.undoLast()}
          className="p-1.5 hover:bg-[#f0f3fa] rounded text-gray-600 cursor-pointer"
        >
          <Undo2 size={15} />
        </button>
        <button
          title="Làm lại"
          className="p-1.5 hover:bg-[#f0f3fa] rounded text-gray-400 cursor-pointer"
        >
          <Redo2 size={15} />
        </button>

        {/* RIGHT CLUSTER */}
        <div className="ml-auto flex items-center gap-1">
          {magnetEnabled && (
            <span className="text-[11px] text-amber-700 bg-amber-50 px-2 py-0.5 rounded font-medium">
              Magnet
            </span>
          )}
          {replayMode === 'selecting' && (
            <span className="text-[11px] text-[#2962ff] bg-[#e3effd] px-2 py-0.5 rounded font-medium">
              Click vào cây nến muốn tua ngược · ESC hủy
            </span>
          )}
          {activeTool !== 'cursor' && replayMode === 'off' && (
            <span className="text-[11px] text-[#2962ff] bg-[#e3effd] px-2 py-0.5 rounded">
              Click vẽ · ESC hủy
            </span>
          )}

          {/* Layout & Save */}
          <button
            title="Chọn bố cục khung"
            className="p-1.5 hover:bg-[#f0f3fa] rounded text-gray-700 cursor-pointer"
          >
            <Square size={15} />
          </button>

          <button className="flex items-center gap-1 px-2 py-1 hover:bg-[#f0f3fa] rounded font-medium cursor-pointer">
            <span>isan</span>
            <ChevronDown size={12} className="text-gray-500" />
          </button>

          <div className="h-5 w-[1px] bg-[#e0e3eb] mx-0.5" />

          {/* Quick Search, Settings, Fullscreen, Screenshot, Ideas */}
          <button
            title="Tìm kiếm nhanh"
            onClick={() => setShowSymbolMenu((v) => !v)}
            className="p-1.5 hover:bg-[#f0f3fa] rounded text-gray-700 cursor-pointer"
          >
            <Search size={15} />
          </button>
          <button
            title="Cài đặt biểu đồ"
            className="p-1.5 hover:bg-[#f0f3fa] rounded text-gray-700 cursor-pointer"
          >
            <Settings size={15} />
          </button>
          <button
            title="Chế độ toàn màn hình"
            onClick={handleFullscreen}
            className="p-1.5 hover:bg-[#f0f3fa] rounded text-gray-700 cursor-pointer"
          >
            <Maximize2 size={15} />
          </button>
          <button
            title="Chụp ảnh biểu đồ (PNG)"
            onClick={handleScreenshot}
            className="p-1.5 hover:bg-[#f0f3fa] rounded text-gray-700 cursor-pointer"
          >
            <Camera size={15} />
          </button>
          <button
            title="Ghi chú ý tưởng"
            onClick={() => selectTool('text')}
            className="p-1.5 hover:bg-[#f0f3fa] rounded text-gray-700 cursor-pointer"
          >
            <Lightbulb size={15} />
          </button>

          {/* Trạng thái Live + Nút Trade */}
          <div className="flex items-center gap-1.5 ml-1">
            <span
              title={wsConnected ? 'MT5 Live Connected' : 'MT5 Offline'}
              className={`w-2 h-2 rounded-full ${
                wsConnected ? 'bg-emerald-500 animate-pulse' : 'bg-gray-400'
              }`}
            />
            <button className="px-3 py-1 rounded-full border border-[#e0e3eb] hover:bg-[#f0f3fa] font-semibold text-xs cursor-pointer">
              Trade
            </button>
          </div>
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
        <main
          className={`relative flex-1 h-full ${
            activeTool !== 'cursor' || replayMode === 'selecting' ? 'cursor-crosshair' : ''
          }`}
        >
          {/* Vạch xanh dọc chỉ điểm cắt khi chọn Bar Replay */}
          <div
            ref={replayCutLineRef}
            style={{ display: 'none' }}
            className="pointer-events-none absolute top-0 bottom-0 left-0 w-[2px] bg-[#2962ff] z-20"
          >
            <div className="bg-[#2962ff] text-white text-[10px] font-semibold px-1.5 py-0.5 rounded-r whitespace-nowrap mt-12">
              Jump to bar
            </div>
          </div>

          <div className="absolute top-3 left-3 z-10 pointer-events-none flex flex-col gap-1">
            <div className="flex items-center gap-2 text-sm">
              <span className="font-semibold">
                {symbol === 'XAUUSD' ? 'Gold Spot / U.S. Dollar' : symbol}
              </span>
              <span className="text-gray-400">·</span>
              <span className="font-medium text-gray-600">{timeframe}</span>
              {SECOND_TFS.has(timeframe) && (
                <span className="text-[11px] bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded font-medium">
                  Seconds Stream
                </span>
              )}
              {replayMode === 'active' && (
                <span className="text-[11px] bg-blue-100 text-[#2962ff] px-2 py-0.5 rounded font-semibold">
                  Replay ({replayProgress.current}/{replayProgress.total})
                </span>
              )}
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

          {/* THANH ĐIỀU KHIỂN BAR REPLAY NỔI GIỐNG TRADINGVIEW */}
          {replayMode === 'active' && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 bg-white border border-[#e0e3eb] shadow-xl rounded-lg px-3 py-1.5 flex items-center gap-2 text-xs">
              <button
                title="Chọn lại cây nến bắt đầu"
                onClick={enterReplaySelectMode}
                className="flex items-center gap-1 px-2 py-1 rounded hover:bg-[#f0f3fa] text-[#131722] font-medium cursor-pointer"
              >
                <Scissors size={14} className="text-[#2962ff]" />
                <span>Select bar</span>
              </button>

              <div className="h-4 w-[1px] bg-[#e0e3eb]" />

              <button
                title={isReplayPlaying ? 'Tạm dừng' : 'Tự động chạy'}
                onClick={toggleReplayPlay}
                className="p-1.5 rounded hover:bg-[#f0f3fa] text-[#131722] cursor-pointer"
              >
                {isReplayPlaying ? <Pause size={15} /> : <Play size={15} />}
              </button>

              <button
                title="Tiến 1 nến (Shift + →)"
                onClick={stepReplayForward}
                className="p-1.5 rounded hover:bg-[#f0f3fa] text-[#131722] cursor-pointer"
              >
                <SkipForward size={15} />
              </button>

              <div className="h-4 w-[1px] bg-[#e0e3eb]" />

              {/* Tốc độ chạy Replay */}
              <div className="flex items-center gap-1">
                {[1, 2, 5, 10].map((spd) => (
                  <button
                    key={spd}
                    onClick={() => changeReplaySpeed(spd)}
                    className={`px-1.5 py-0.5 rounded font-mono text-[11px] cursor-pointer ${
                      replaySpeed === spd
                        ? 'bg-[#e3effd] text-[#2962ff] font-bold'
                        : 'hover:bg-[#f0f3fa] text-gray-600'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>

              <div className="h-4 w-[1px] bg-[#e0e3eb]" />

              <button
                title="Thoát chế độ Replay"
                onClick={exitReplay}
                className="p-1 rounded hover:bg-red-50 text-gray-500 hover:text-red-600 cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>
          )}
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