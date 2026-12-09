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
  type LineWidth,
  type Time,
} from 'lightweight-charts';
import {
  Play,
  Pause,
  SkipForward,
  Scissors,
  X,
  Trash2,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import {
  ChartDrawingPrimitive,
  type DrawingTool,
  type DrawingShape,
  type ChartPoint,
  type HitTarget,
} from './DrawingPrimitive';
import { compileAndRunPine } from './pineCompiler';
import { LuxOrderBlockPrimitive } from './OrderBlockIndicator';
import { DualBollingerBandsManager } from './BollingerBandsIndicator';
import {
  applyVsaBarColors,
  DEFAULT_VSA_CONFIG,
  type CandleWithVolume,
} from './VsaVolumeIndicator';
import { AsianRangePrimitive } from './AsianRangeIndicator';
import { SfpPrimitive } from './SfpIndicator';
import { TimingPrimitive, type M1BarLite } from './TimingIndicator';
import {
  DEFAULT_CHART_SETTINGS,
  type ChartSettingsConfig,
} from './ChartSettingsModal';

export const TF_SECONDS: Record<string, number> = {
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

export const SECOND_TFS = new Set(['5s', '15s', '30s']);
const API_BASE_URL = 'http://localhost:3001';
const WS_URL = 'ws://localhost:3001';

export type ReplayMode = 'off' | 'selecting' | 'active';

export interface ActivePineScript {
  id: string;
  name: string;
  code: string;
  visible: boolean;
}

export interface ChartPaneProps {
  paneId: string;
  symbol: string;
  timeframe: string;
  chartType: 'candles' | 'hollow' | 'line';
  chartSettings?: ChartSettingsConfig;
  isActive: boolean;
  showBorder: boolean;
  isMaximized?: boolean;
  onToggleMaximize?: () => void;
  onOpenSettings?: () => void;
  activeTool: DrawingTool;
  magnetEnabled: boolean;
  drawingsVisible: boolean;
  sharedShapes: DrawingShape[];
  selectedShapeId: string | null;
  onSelectShape: (id: string | null) => void;
  onAddShape: (shape: DrawingShape) => void;
  onUpdateShape: (shape: DrawingShape) => void;
  onDeleteShape: (id: string) => void;
  syncCrosshair: boolean;
  syncedTime: number | null;
  pineScripts: ActivePineScript[];
  showOrderBlocks: boolean;
  showBollingerBands: boolean;
  showVsaVolume: boolean;
  showAsianRange: boolean;
  showSfp: boolean;
  showTiming: boolean;
  replayMode: ReplayMode;
  replayCurrentTime: number | null;
  isReplayDriver: boolean;
  isReplayPlaying: boolean;
  replaySpeed: number;
  onReplayCutSelected: (timestamp: number) => void;
  onReplayTimeAdvance: (timestamp: number) => void;
  onReplayTogglePlay: () => void;
  onReplaySpeedChange: (speed: number) => void;
  onReplaySelectRequest: () => void;
  onReplayExit: () => void;
  screenshotSignal: number;
  pickingLimitPrice?: boolean;
  onPickLimitPrice?: (price: number) => void;
  onSelectPane: () => void;
  onToolUsed: () => void;
  onCrosshairTimeChange: (time: number | null) => void;
  onWsStatusChange?: (connected: boolean) => void;
  onMt5AccountSync?: (info: { login: string | null; server: string | null }) => void;
  onOrderResultMessage?: (msg: any) => void;
  onTogglePineScript: (id: string) => void;
  onRemovePineScript: (id: string) => void;
}

function normalizeRightOffset(rawOffset: unknown): number {
  const num = Number(rawOffset);
  if (!Number.isFinite(num)) return DEFAULT_CHART_SETTINGS.rightOffset ?? 10;
  return Math.min(500, Math.max(0, Math.round(num)));
}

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

const SHAPE_COLORS = ['#2962ff', '#f23645', '#089981', '#ff9800', '#9c27b0', '#131722'];

export default function ChartPane({
  paneId,
  symbol,
  timeframe,
  chartType,
  chartSettings = DEFAULT_CHART_SETTINGS,
  isActive,
  showBorder,
  isMaximized = false,
  onToggleMaximize,
  onOpenSettings,
  activeTool,
  magnetEnabled,
  drawingsVisible,
  sharedShapes,
  selectedShapeId,
  onSelectShape,
  onAddShape,
  onUpdateShape,
  onDeleteShape,
  syncCrosshair,
  syncedTime,
  pineScripts,
  showOrderBlocks,
  showBollingerBands,
  showVsaVolume,
  showAsianRange,
  showSfp,
  showTiming,
  replayMode,
  replayCurrentTime,
  isReplayDriver,
  isReplayPlaying,
  replaySpeed,
  onReplayCutSelected,
  onReplayTimeAdvance,
  onReplayTogglePlay,
  onReplaySpeedChange,
  onReplaySelectRequest,
  onReplayExit,
  screenshotSignal,
  pickingLimitPrice = false,
  onPickLimitPrice,
  onSelectPane,
  onToolUsed,
  onCrosshairTimeChange,
  onWsStatusChange,
  onMt5AccountSync,
  onOrderResultMessage,
  onTogglePineScript,
  onRemovePineScript,
}: ChartPaneProps) {
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const lineSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);

  const pineSeriesListRef = useRef<ISeriesApi<'Line'>[]>([]);
  const drawingPrimitiveRef = useRef<ChartDrawingPrimitive | null>(null);
  const obPrimitiveRef = useRef<LuxOrderBlockPrimitive | null>(null);
  const asianRangePrimitiveRef = useRef<AsianRangePrimitive | null>(null);
  const sfpPrimitiveRef = useRef<SfpPrimitive | null>(null);
  const timingPrimitiveRef = useRef<TimingPrimitive | null>(null);
  const bbManagerRef = useRef<DualBollingerBandsManager | null>(null);

  const fullCandlesRef = useRef<CandleWithVolume[]>([]);
  const candlesDataRef = useRef<CandleWithVolume[]>([]);
  const m1CandlesRef = useRef<M1BarLite[]>([]);
  const isFetchingHistoryRef = useRef<boolean>(false);

  const symbolRef = useRef(symbol);
  const timeframeRef = useRef(timeframe);
  const chartSettingsRef = useRef<ChartSettingsConfig>(chartSettings);
  const isActiveRef = useRef(isActive);
  const activeToolRef = useRef<DrawingTool>(activeTool);
  const magnetRef = useRef(magnetEnabled);
  const pickingLimitRef = useRef<boolean>(pickingLimitPrice);
  const onPickLimitPriceRef = useRef(onPickLimitPrice);
  const onMt5AccountSyncRef = useRef(onMt5AccountSync);
  const onOrderResultMessageRef = useRef(onOrderResultMessage);
  const firstPointRef = useRef<ChartPoint | null>(null);
  const pathPointsRef = useRef<ChartPoint[]>([]);
  const pineScriptsRef = useRef<ActivePineScript[]>(pineScripts);
  const showVsaRef = useRef<boolean>(showVsaVolume);
  const sharedShapesRef = useRef<DrawingShape[]>(sharedShapes);
  const selectedShapeIdRef = useRef<string | null>(selectedShapeId);
  const onSelectShapeRef = useRef(onSelectShape);
  const onAddShapeRef = useRef(onAddShape);
  const onUpdateShapeRef = useRef(onUpdateShape);
  const onToolUsedRef = useRef(onToolUsed);

  const dragStateRef = useRef<{
    shapeId: string;
    handle: NonNullable<HitTarget>['handle'];
    startPoint: ChartPoint;
    origShape: DrawingShape;
  } | null>(null);

  const replayModeRef = useRef<ReplayMode>(replayMode);
  const replayCurrentTimeRef = useRef<number | null>(replayCurrentTime);
  const isReplayDriverRef = useRef<boolean>(isReplayDriver);
  const replayTimerRef = useRef<number | null>(null);
  const replayCutLineRef = useRef<HTMLDivElement | null>(null);
  const syncLineRef = useRef<HTMLDivElement | null>(null);

  const [replayProgress, setReplayProgress] = useState({ current: 0, total: 0 });
  const [ohlc, setOhlc] = useState<{ o: number; h: number; l: number; c: number } | null>(null);
  const [hoveringShape, setHoveringShape] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    price: number | null;
  } | null>(null);
  const [copiedPriceToast, setCopiedPriceToast] = useState(false);

  const finishPathDrawing = () => {
    const pts = pathPointsRef.current;
    if (pts.length >= 2) {
      const newShape: DrawingShape = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'path',
        p1: pts[0],
        p2: pts[pts.length - 1],
        points: [...pts],
        color: '#2962ff',
        lineWidth: 2,
        lineStyle: 'solid',
      };
      onAddShapeRef.current(newShape);
      onSelectShapeRef.current(newShape.id);
    }
    pathPointsRef.current = [];
    firstPointRef.current = null;
    drawingPrimitiveRef.current?.setDraft(null);
    if (pts.length >= 2) {
      onToolUsedRef.current();
    }
  };

  const resetChartViewWithOffset = (
    chart: IChartApi | null,
    barsCount: number,
    rightMarginBars = normalizeRightOffset(chartSettingsRef.current?.rightOffset)
  ) => {
    if (!chart || barsCount <= 0) return;
    const safeOffset = normalizeRightOffset(rightMarginBars);
    chart.priceScale('right').applyOptions({ autoScale: true });
    chart.timeScale().applyOptions({ rightOffset: safeOffset });

    const visibleBars = Math.min(barsCount, 120);
    const toIndex = barsCount - 1 + safeOffset;
    const fromIndex = Math.max(0, toIndex - visibleBars);

    chart.timeScale().setVisibleLogicalRange({
      from: fromIndex,
      to: toIndex,
    });
  };

  const handleResetChartView = () => {
    resetChartViewWithOffset(
      chartRef.current,
      candlesDataRef.current.length,
      normalizeRightOffset(chartSettingsRef.current?.rightOffset)
    );
    setContextMenu(null);
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    onSelectPane();

    if (activeToolRef.current === 'path' && pathPointsRef.current.length > 0) {
      finishPathDrawing();
      return;
    }

    const container = chartContainerRef.current;
    const candleSeries = candleSeriesRef.current;
    if (!container || !candleSeries) return;

    const rect = container.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const priceAtCursor = candleSeries.coordinateToPrice(py);

    const menuWidth = 230;
    const menuHeight = 165;
    const clampedX = Math.max(8, Math.min(px, rect.width - menuWidth - 8));
    const clampedY = Math.max(8, Math.min(py, rect.height - menuHeight - 8));

    setContextMenu({
      x: clampedX,
      y: clampedY,
      price: priceAtCursor !== null ? Number(priceAtCursor) : null,
    });
  };

  const handleCopyPrice = async () => {
    if (contextMenu?.price === null || contextMenu?.price === undefined) return;
    const formatted = contextMenu.price.toFixed(2);
    try {
      await navigator.clipboard.writeText(formatted);
      setCopiedPriceToast(true);
      setTimeout(() => setCopiedPriceToast(false), 1400);
    } catch {
      // ignore clipboard permission error
    }
    setContextMenu(null);
  };

  const handleAddHLineAtPrice = () => {
    if (contextMenu?.price === null || contextMenu?.price === undefined) return;
    const list = candlesDataRef.current;
    const refTime =
      list.length > 0 ? Number(list[list.length - 1].time) : Math.floor(Date.now() / 1000);
    const newShape: DrawingShape = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'hline',
      p1: { time: refTime, price: Number(contextMenu.price.toFixed(2)) },
      color: '#2962ff',
      lineWidth: 2,
      lineStyle: 'solid',
    };
    onAddShape(newShape);
    onSelectShape(newShape.id);
    setContextMenu(null);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (contextMenu) setContextMenu(null);
        if (activeToolRef.current === 'path' && pathPointsRef.current.length > 0) {
          finishPathDrawing();
        }
      }
      if (e.key === 'Enter' && activeToolRef.current === 'path' && pathPointsRef.current.length >= 2) {
        e.preventDefault();
        finishPathDrawing();
      }
      if (isActive && e.altKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        handleResetChartView();
      }
    };
    const closeMenu = () => {
      if (contextMenu) setContextMenu(null);
    };
    window.addEventListener('mousedown', closeMenu);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', closeMenu);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [contextMenu, isActive]);

  useEffect(() => {
    symbolRef.current = symbol;
  }, [symbol]);

  useEffect(() => {
    timeframeRef.current = timeframe;
  }, [timeframe]);

  useEffect(() => {
    chartSettingsRef.current = chartSettings;
  }, [chartSettings]);

  useEffect(() => {
    isActiveRef.current = isActive;
  }, [isActive]);

  useEffect(() => {
    pickingLimitRef.current = pickingLimitPrice;
  }, [pickingLimitPrice]);

  useEffect(() => {
    onPickLimitPriceRef.current = onPickLimitPrice;
    onMt5AccountSyncRef.current = onMt5AccountSync;
    onOrderResultMessageRef.current = onOrderResultMessage;
    onToolUsedRef.current = onToolUsed;
  }, [onPickLimitPrice, onMt5AccountSync, onOrderResultMessage, onToolUsed]);

  useEffect(() => {
    activeToolRef.current = isActive ? activeTool : 'cursor';
    firstPointRef.current = null;
    pathPointsRef.current = [];
    drawingPrimitiveRef.current?.setDraft(null);
  }, [activeTool, isActive]);

  useEffect(() => {
    magnetRef.current = magnetEnabled;
  }, [magnetEnabled]);

  useEffect(() => {
    drawingPrimitiveRef.current?.setVisibility(drawingsVisible);
  }, [drawingsVisible]);

  useEffect(() => {
    onSelectShapeRef.current = onSelectShape;
    onAddShapeRef.current = onAddShape;
    onUpdateShapeRef.current = onUpdateShape;
  }, [onSelectShape, onAddShape, onUpdateShape]);

  useEffect(() => {
    sharedShapesRef.current = sharedShapes;
    drawingPrimitiveRef.current?.setShapes(sharedShapes);
  }, [sharedShapes]);

  useEffect(() => {
    selectedShapeIdRef.current = selectedShapeId;
    drawingPrimitiveRef.current?.setSelectedId(selectedShapeId);
  }, [selectedShapeId]);

  useEffect(() => {
    obPrimitiveRef.current?.setOptions(showOrderBlocks, 5);
  }, [showOrderBlocks]);

  useEffect(() => {
    asianRangePrimitiveRef.current?.setEnabled(showAsianRange);
  }, [showAsianRange]);

  useEffect(() => {
    sfpPrimitiveRef.current?.setEnabled(showSfp);
  }, [showSfp]);

  useEffect(() => {
    timingPrimitiveRef.current?.setEnabled(showTiming);
  }, [showTiming]);

  useEffect(() => {
    bbManagerRef.current?.setEnabled(showBollingerBands, candlesDataRef.current);
  }, [showBollingerBands]);

  useEffect(() => {
    showVsaRef.current = showVsaVolume;
    if (candlesDataRef.current.length > 0) {
      candleSeriesRef.current?.setData(
        applyVsaBarColors(candlesDataRef.current, {
          ...DEFAULT_VSA_CONFIG,
          enabled: showVsaVolume,
        })
      );
    }
  }, [showVsaVolume]);

  const recomputePineIndicators = (scripts = pineScriptsRef.current) => {
    const chart = chartRef.current;
    if (!chart) return;

    for (const s of pineSeriesListRef.current) {
      try {
        chart.removeSeries(s);
      } catch {
        // ignore
      }
    }
    pineSeriesListRef.current = [];

    const visibleCandles = candlesDataRef.current;
    if (visibleCandles.length === 0) return;

    for (const script of scripts) {
      if (!script.visible) continue;
      const result = compileAndRunPine(script.code, visibleCandles);
      if (result.error) continue;

      for (const plot of result.plots) {
        const series = chart.addSeries(LineSeries, {
          color: plot.color,
          lineWidth: Math.min(4, Math.max(1, plot.lineWidth)) as LineWidth,
          priceLineVisible: false,
          lastValueVisible: true,
        });
        series.setData(plot.data);
        pineSeriesListRef.current.push(series);
      }
    }
  };

  useEffect(() => {
    pineScriptsRef.current = pineScripts;
    recomputePineIndicators(pineScripts);
  }, [pineScripts]);

  useEffect(() => {
    if (screenshotSignal > 0 && isActiveRef.current && chartRef.current) {
      const canvas = chartRef.current.takeScreenshot();
      const link = document.createElement('a');
      link.download = `${symbolRef.current}_${timeframeRef.current}_${Date.now()}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    }
  }, [screenshotSignal]);

  useEffect(() => {
    if (!syncLineRef.current || !chartRef.current) return;
    if (!syncCrosshair || isActive || syncedTime === null) {
      syncLineRef.current.style.display = 'none';
      return;
    }

    const list = candlesDataRef.current;
    if (list.length === 0) {
      syncLineRef.current.style.display = 'none';
      return;
    }

    let closest = list[0];
    let minDiff = Math.abs(Number(closest.time) - syncedTime);
    for (let i = 1; i < list.length; i++) {
      const diff = Math.abs(Number(list[i].time) - syncedTime);
      if (diff < minDiff) {
        minDiff = diff;
        closest = list[i];
      }
    }

    const x = chartRef.current.timeScale().timeToCoordinate(closest.time);
    if (x !== null && Number(x) >= 0) {
      syncLineRef.current.style.display = 'block';
      syncLineRef.current.style.transform = `translateX(${Number(x)}px)`;
    } else {
      syncLineRef.current.style.display = 'none';
    }
  }, [syncedTime, syncCrosshair, isActive]);

  const renderVisibleCandles = (visibleData: CandleWithVolume[]) => {
    candlesDataRef.current = visibleData;
    candleSeriesRef.current?.setData(
      applyVsaBarColors(visibleData, {
        ...DEFAULT_VSA_CONFIG,
        enabled: showVsaRef.current,
      })
    );
    lineSeriesRef.current?.setData(
      visibleData.map((c) => ({ time: c.time, value: c.close }))
    );

    bbManagerRef.current?.update(visibleData);
    asianRangePrimitiveRef.current?.getParam()?.requestUpdate();
    sfpPrimitiveRef.current?.getParam()?.requestUpdate();
    timingPrimitiveRef.current?.getParam()?.requestUpdate();

    if (visibleData.length > 0) {
      const last = visibleData[visibleData.length - 1];
      setOhlc({ o: last.open, h: last.high, l: last.low, c: last.close });
    } else {
      setOhlc(null);
    }

    recomputePineIndicators();
  };

  const syncSeriesData = (data: CandleWithVolume[]) => {
    fullCandlesRef.current = data;
    if (replayModeRef.current === 'active' && replayCurrentTimeRef.current !== null) {
      applyReplayTimestamp(replayCurrentTimeRef.current);
    } else {
      renderVisibleCandles(data);
    }
  };

  const applyReplayTimestamp = (targetTs: number) => {
    const full = fullCandlesRef.current;
    if (full.length === 0) return;

    const sliced = full.filter((c) => Number(c.time) <= targetTs);
    if (sliced.length === 0) {
      renderVisibleCandles([full[0]]);
      setReplayProgress({ current: 1, total: full.length });
      return;
    }

    renderVisibleCandles(sliced);
    setReplayProgress({ current: sliced.length, total: full.length });
  };

  useEffect(() => {
    replayModeRef.current = replayMode;
    isReplayDriverRef.current = isReplayDriver;

    if (replayMode !== 'selecting' && replayCutLineRef.current) {
      replayCutLineRef.current.style.display = 'none';
    }

    if (replayMode === 'off') {
      if (replayTimerRef.current !== null) {
        window.clearInterval(replayTimerRef.current);
        replayTimerRef.current = null;
      }
      renderVisibleCandles([...fullCandlesRef.current]);
    }
  }, [replayMode, isReplayDriver]);

  useEffect(() => {
    replayCurrentTimeRef.current = replayCurrentTime;
    if (replayMode === 'active' && replayCurrentTime !== null) {
      applyReplayTimestamp(replayCurrentTime);
    }
  }, [replayCurrentTime, replayMode]);

  const stepDriverForward = () => {
    const full = fullCandlesRef.current;
    const curTs = replayCurrentTimeRef.current;
    if (full.length === 0 || curTs === null) return;

    const nextCandle = full.find((c) => Number(c.time) > curTs);
    if (!nextCandle) {
      if (replayTimerRef.current !== null) {
        window.clearInterval(replayTimerRef.current);
        replayTimerRef.current = null;
      }
      if (isReplayPlaying) {
        onReplayTogglePlay();
      }
      return;
    }

    onReplayTimeAdvance(Number(nextCandle.time));
  };

  useEffect(() => {
    if (replayTimerRef.current !== null) {
      window.clearInterval(replayTimerRef.current);
      replayTimerRef.current = null;
    }

    if (replayMode === 'active' && isReplayPlaying && isReplayDriver) {
      const intervalMs = Math.max(80, Math.round(600 / replaySpeed));
      replayTimerRef.current = window.setInterval(stepDriverForward, intervalMs);
    }

    return () => {
      if (replayTimerRef.current !== null) {
        window.clearInterval(replayTimerRef.current);
        replayTimerRef.current = null;
      }
    };
  }, [replayMode, isReplayPlaying, isReplayDriver, replaySpeed]);

  const fetchCandles = async (
    sym: string,
    tf: string,
    endTime?: number
  ): Promise<CandleWithVolume[]> => {
    try {
      const url = new URL(`${API_BASE_URL}/api/candles`);
      url.searchParams.set('symbol', sym);
      url.searchParams.set('timeframe', tf);
      if (endTime) url.searchParams.set('endTime', String(endTime));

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
        volume: Number(
          c.volume ?? c.tick_volume ?? c.tickVolume ?? c.real_volume ?? c.vol ?? c.v ?? 0
        ),
      }));
    } catch {
      return [];
    }
  };

  useEffect(() => {
    const container = chartContainerRef.current;
    if (!container) return;

    const initialRightOffset = normalizeRightOffset(chartSettingsRef.current?.rightOffset);

    const formatUtc7 = (unixSec: number, withSeconds = false, dateOnly = false) => {
      const d = new Date((unixSec + 7 * 3600) * 1000);
      const dd = String(d.getUTCDate()).padStart(2, '0');
      const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
      const hh = String(d.getUTCHours()).padStart(2, '0');
      const min = String(d.getUTCMinutes()).padStart(2, '0');
      const sec = String(d.getUTCSeconds()).padStart(2, '0');

      if (dateOnly) return `${dd}/${mm}`;
      if (withSeconds) return `${hh}:${min}:${sec}`;
      return `${hh}:${min}`;
    };

    const chart = createChart(container, {
      layout: {
        background: { type: ColorType.Solid, color: '#ffffff' },
        textColor: '#131722',
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif',
        attributionLogo: false,
      },
      localization: {
        timeFormatter: (time: Time) => {
          const t = Number(time);
          const d = new Date((t + 7 * 3600) * 1000);
          const dd = String(d.getUTCDate()).padStart(2, '0');
          const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
          const timeStr = formatUtc7(t, SECOND_TFS.has(timeframeRef.current), false);
          return `${dd}/${mm} ${timeStr}`;
        },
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
        secondsVisible: SECOND_TFS.has(timeframeRef.current),
        rightOffset: initialRightOffset,
        tickMarkFormatter: (time: Time, tickMarkType: number) => {
          const t = Number(time);
          if (tickMarkType <= 2) {
            return formatUtc7(t, false, true);
          }
          return formatUtc7(t, SECOND_TFS.has(timeframeRef.current), false);
        },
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

    const bbManager = new DualBollingerBandsManager(chart, {
      enabled: showBollingerBands,
      length1: 21,
      mult1: 2.0,
      offset1: 0,
      length2: 21,
      mult2: 3.0,
      offset2: 0,
    });
    bbManagerRef.current = bbManager;

    const asianRangePrimitive = new AsianRangePrimitive(() => candlesDataRef.current);
    asianRangePrimitive.setEnabled(showAsianRange);
    candleSeries.attachPrimitive(asianRangePrimitive);
    asianRangePrimitiveRef.current = asianRangePrimitive;

    const sfpPrimitive = new SfpPrimitive(() => candlesDataRef.current);
    sfpPrimitive.setEnabled(showSfp);
    candleSeries.attachPrimitive(sfpPrimitive);
    sfpPrimitiveRef.current = sfpPrimitive;

    const timingPrimitive = new TimingPrimitive(
      () => candlesDataRef.current,
      () => m1CandlesRef.current,
      () => TF_SECONDS[timeframeRef.current] || 900
    );
    timingPrimitive.setEnabled(showTiming);
    candleSeries.attachPrimitive(timingPrimitive);
    timingPrimitiveRef.current = timingPrimitive;

    const obPrimitive = new LuxOrderBlockPrimitive(() => candlesDataRef.current);
    obPrimitive.setOptions(showOrderBlocks, 5);
    candleSeries.attachPrimitive(obPrimitive);
    obPrimitiveRef.current = obPrimitive;

    const drawingPrimitive = new ChartDrawingPrimitive(() => candlesDataRef.current);
    drawingPrimitive.setShapes(sharedShapesRef.current);
    drawingPrimitive.setSelectedId(selectedShapeIdRef.current);
    drawingPrimitive.setVisibility(drawingsVisible);
    candleSeries.attachPrimitive(drawingPrimitive);
    drawingPrimitiveRef.current = drawingPrimitive;

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    lineSeriesRef.current = lineSeries;

    const resolveChartPoint = (
      point: { x: number; y: number },
      paramTime?: Time,
      useMagnet = true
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

      const finalPrice =
        useMagnet && magnetRef.current
          ? snapPriceToCandle(Number(rawPrice), resolvedTime, candlesDataRef.current)
          : Number(rawPrice);

      return { time: resolvedTime, price: finalPrice };
    };

    const handleMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      if (activeToolRef.current !== 'cursor' || replayModeRef.current !== 'off') return;

      const rect = container.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;

      const hit = drawingPrimitive.hitTestShape(px, py);
      if (hit) {
        const shape = sharedShapesRef.current.find((s) => s.id === hit.shapeId);
        const startPt = resolveChartPoint({ x: px, y: py }, undefined, false);
        if (shape && startPt) {
          onSelectShapeRef.current(shape.id);
          dragStateRef.current = {
            shapeId: shape.id,
            handle: hit.handle,
            startPoint: startPt,
            origShape: JSON.parse(JSON.stringify(shape)),
          };
          chart.applyOptions({ handleScroll: false });
        }
      }
    };

    const handleDoubleClick = () => {
      if (activeToolRef.current === 'path' && pathPointsRef.current.length >= 2) {
        finishPathDrawing();
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      const drag = dragStateRef.current;
      if (!drag) return;

      const rect = container.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const currentPt = resolveChartPoint({ x: px, y: py }, undefined, drag.handle !== 'body');
      if (!currentPt) return;

      const { origShape, handle, startPoint } = drag;
      const updated: DrawingShape = { ...origShape };

      if (handle.startsWith('node:') && origShape.type === 'path') {
        const nodeIndex = Number(handle.split(':')[1]);
        const basePts =
          origShape.points && origShape.points.length > 0
            ? [...origShape.points]
            : origShape.p2
            ? [origShape.p1, origShape.p2]
            : [origShape.p1];
        if (nodeIndex >= 0 && nodeIndex < basePts.length) {
          basePts[nodeIndex] = currentPt;
          updated.points = basePts;
          updated.p1 = basePts[0];
          updated.p2 = basePts[basePts.length - 1];
        }
      } else if (handle === 'tp' && (origShape.type === 'long' || origShape.type === 'short')) {
        updated.p2 = {
          time: origShape.p2 ? origShape.p2.time : origShape.p1.time,
          price: currentPt.price,
        };
      } else if (handle === 'sl' && (origShape.type === 'long' || origShape.type === 'short')) {
        updated.slPrice = currentPt.price;
      } else if (handle === 'right' && (origShape.type === 'long' || origShape.type === 'short')) {
        updated.p2 = {
          time: currentPt.time,
          price: origShape.p2 ? origShape.p2.price : origShape.p1.price,
        };
      } else if (handle === 'p1') {
        updated.p1 = currentPt;
      } else if (handle === 'p2' && origShape.p2) {
        updated.p2 = currentPt;
      } else if (handle === 'body') {
        const dt = currentPt.time - startPoint.time;
        const dp = currentPt.price - startPoint.price;
        updated.p1 = {
          time: origShape.p1.time + dt,
          price: origShape.p1.price + dp,
        };
        if (origShape.p2) {
          updated.p2 = {
            time: origShape.p2.time + dt,
            price: origShape.p2.price + dp,
          };
        }
        if (origShape.slPrice !== undefined) {
          updated.slPrice = origShape.slPrice + dp;
        }
        if (origShape.points && origShape.points.length > 0) {
          updated.points = origShape.points.map((pt) => ({
            time: pt.time + dt,
            price: pt.price + dp,
          }));
        }
      }

      onUpdateShapeRef.current(updated);
    };

    const handleMouseUp = () => {
      if (dragStateRef.current) {
        dragStateRef.current = null;
        chart.applyOptions({ handleScroll: true });
      }
    };

    container.addEventListener('mousedown', handleMouseDown, true);
    container.addEventListener('dblclick', handleDoubleClick);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    chart.subscribeClick((param) => {
      onSelectPane();
      if (!param.point) return;

      if (replayModeRef.current === 'selecting') {
        const full = fullCandlesRef.current;
        if (full.length === 0) return;

        let chosenTime: number | null = null;
        if (param.time) {
          chosenTime = Number(param.time);
        } else {
          const logical = chart.timeScale().coordinateToLogical(param.point.x);
          if (logical !== null) {
            const idx = Math.max(0, Math.min(Math.round(logical), full.length - 1));
            chosenTime = Number(full[idx].time);
          }
        }
        if (chosenTime !== null) {
          onReplayCutSelected(chosenTime);
        }
        return;
      }

      if (pickingLimitRef.current && replayModeRef.current === 'off') {
        const clickedPrice = candleSeries.coordinateToPrice(param.point.y);
        if (clickedPrice !== null && Number.isFinite(Number(clickedPrice))) {
          onPickLimitPriceRef.current?.(Number(clickedPrice));
        }
        return;
      }

      const tool = activeToolRef.current;

      if (tool === 'cursor') {
        const hit = drawingPrimitive.hitTestShape(param.point.x, param.point.y);
        onSelectShapeRef.current(hit ? hit.shapeId : null);
        return;
      }

      const clickedPoint = resolveChartPoint(param.point, param.time, true);
      if (!clickedPoint) return;

      if (tool === 'hline' || tool === 'vline') {
        const newShape: DrawingShape = {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          type: tool,
          p1: clickedPoint,
          color: '#2962ff',
          lineWidth: 2,
          lineStyle: tool === 'vline' ? 'dashed' : 'solid',
        };
        onAddShapeRef.current(newShape);
        onSelectShapeRef.current(newShape.id);
        onToolUsed();
        return;
      }

      if (tool === 'text') {
        const note = window.prompt('Nhập nội dung ghi chú trên chart:');
        if (note && note.trim()) {
          const newShape: DrawingShape = {
            id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            type: 'text',
            p1: clickedPoint,
            text: note.trim(),
            color: '#131722',
            lineWidth: 1,
          };
          onAddShapeRef.current(newShape);
          onSelectShapeRef.current(newShape.id);
        }
        onToolUsed();
        return;
      }

      if (tool === 'path') {
        const prevPts = pathPointsRef.current;
        const lastPt = prevPts[prevPts.length - 1];
        if (!lastPt || lastPt.time !== clickedPoint.time || lastPt.price !== clickedPoint.price) {
          const nextPts = [...prevPts, clickedPoint];
          pathPointsRef.current = nextPts;
          firstPointRef.current = nextPts[0];
          drawingPrimitive.setDraft({
            id: 'draft',
            type: 'path',
            p1: nextPts[0],
            p2: clickedPoint,
            points: nextPts,
            color: '#2962ff',
            lineWidth: 2,
            lineStyle: 'solid',
          });
        }
        return;
      }

      if (!firstPointRef.current) {
        firstPointRef.current = clickedPoint;
      } else {
        const newShape: DrawingShape = {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          type: tool,
          p1: firstPointRef.current,
          p2: clickedPoint,
          color: '#2962ff',
          lineWidth: 2,
          lineStyle: 'solid',
        };
        onAddShapeRef.current(newShape);
        onSelectShapeRef.current(newShape.id);
        firstPointRef.current = null;
        drawingPrimitive.setDraft(null);
        onToolUsed();
      }
    });

    chart.subscribeCrosshairMove((param) => {
      if (replayModeRef.current === 'selecting' && replayCutLineRef.current) {
        if (param.point && param.point.x >= 0) {
          replayCutLineRef.current.style.display = 'block';
          replayCutLineRef.current.style.transform = `translateX(${param.point.x}px)`;
        } else {
          replayCutLineRef.current.style.display = 'none';
        }
      }

      if (param.time) {
        if (isActiveRef.current) {
          onCrosshairTimeChange(Number(param.time));
        }
        if (param.seriesData) {
          const data = param.seriesData.get(candleSeries) as CandlestickData<Time> | undefined;
          if (data) {
            setOhlc({ o: data.open, h: data.high, l: data.low, c: data.close });
          }
        }
      } else if (isActiveRef.current) {
        onCrosshairTimeChange(null);
      }

      const tool = activeToolRef.current;

      if (tool === 'cursor' && param.point && replayModeRef.current === 'off') {
        const hit = drawingPrimitive.hitTestShape(param.point.x, param.point.y);
        setHoveringShape(Boolean(hit));
      } else {
        setHoveringShape(false);
      }

      if (tool === 'path' && pathPointsRef.current.length > 0 && param.point) {
        const hoverPoint = resolveChartPoint(param.point, param.time, true);
        if (hoverPoint) {
          const previewPts = [...pathPointsRef.current, hoverPoint];
          drawingPrimitive.setDraft({
            id: 'draft',
            type: 'path',
            p1: previewPts[0],
            p2: hoverPoint,
            points: previewPts,
            color: '#2962ff',
            lineWidth: 2,
            lineStyle: 'solid',
          });
        }
        return;
      }

      if (
        tool !== 'cursor' &&
        tool !== 'hline' &&
        tool !== 'vline' &&
        tool !== 'text' &&
        firstPointRef.current &&
        param.point
      ) {
        const hoverPoint = resolveChartPoint(param.point, param.time, true);
        if (hoverPoint) {
          drawingPrimitive.setDraft({
            id: 'draft',
            type: tool,
            p1: firstPointRef.current,
            p2: hoverPoint,
            color: '#2962ff',
            lineWidth: 2,
            lineStyle: 'solid',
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

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          chart.applyOptions({ width, height });
        }
      }
    });
    resizeObserver.observe(container);

    return () => {
      container.removeEventListener('mousedown', handleMouseDown, true);
      container.removeEventListener('dblclick', handleDoubleClick);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      if (replayTimerRef.current !== null) {
        window.clearInterval(replayTimerRef.current);
      }
      resizeObserver.disconnect();
      bbManager.destroy();
      pineSeriesListRef.current = [];
      chart.remove();
    };
  }, [paneId]);

  useEffect(() => {
    chartRef.current?.timeScale().applyOptions({
      secondsVisible: SECOND_TFS.has(timeframe),
    });

    fetchCandles(symbol, timeframe).then((newData) => {
      if (newData.length > 0 || SECOND_TFS.has(timeframe)) {
        syncSeriesData(newData);
        if (replayModeRef.current === 'off') {
          resetChartViewWithOffset(
            chartRef.current,
            newData.length,
            normalizeRightOffset(chartSettingsRef.current?.rightOffset)
          );
        }
      }
    });

    if (timeframe !== '1m' && !SECOND_TFS.has(timeframe)) {
      (async () => {
        let collected: M1BarLite[] = [];
        let endTime: number | undefined = undefined;

        for (let page = 0; page < 4; page++) {
          const batch = await fetchCandles(symbol, '1m', endTime);
          if (batch.length === 0) break;

          const mapped = batch.map((c) => ({
            time: Number(c.time),
            high: c.high,
            low: c.low,
          }));

          collected = [...mapped, ...collected];
          endTime = mapped[0].time;
          m1CandlesRef.current = collected;
          timingPrimitiveRef.current?.getParam()?.requestUpdate();
        }
      })();
    }
  }, [symbol, timeframe]);

  useEffect(() => {
    const chart = chartRef.current;
    const candleSeries = candleSeriesRef.current;
    if (!chart || !candleSeries) return;

    const { basicStyles, candles, scales, dataModification } = chartSettings;
    const safeRightOffset = normalizeRightOffset(chartSettings.rightOffset);

    chart.applyOptions({
      layout: {
        background:
          basicStyles.backgroundType === 'gradient'
            ? {
                type: ColorType.VerticalGradient,
                topColor: basicStyles.backgroundColor,
                bottomColor: '#f0f3fa',
              }
            : {
                type: ColorType.Solid,
                color: basicStyles.backgroundColor,
              },
        textColor: scales.textColor,
        fontSize: scales.fontSize,
      },
      grid: {
        vertLines: {
          visible: basicStyles.verticalGridEnabled,
          color: basicStyles.verticalGridColor,
        },
        horzLines: {
          visible: basicStyles.horizontalGridEnabled,
          color: basicStyles.horizontalGridColor,
        },
      },
      rightPriceScale: {
        borderColor: scales.borderColor,
      },
      timeScale: {
        borderColor: scales.borderColor,
        rightOffset: safeRightOffset,
      },
    });

    const isHollow = chartType === 'hollow';
    candleSeries.applyOptions({
      upColor: !candles.bodyEnabled
        ? 'transparent'
        : isHollow
        ? 'transparent'
        : candles.upBodyColor,
      downColor: !candles.bodyEnabled ? 'transparent' : candles.downBodyColor,
      borderVisible: candles.bordersEnabled || isHollow,
      borderUpColor: candles.upBorderColor,
      borderDownColor: candles.downBorderColor,
      wickVisible: candles.wickEnabled,
      wickUpColor: candles.upWickColor,
      wickDownColor: candles.downWickColor,
      ...(dataModification.precision !== 'default'
        ? {
            priceFormat: {
              type: 'price',
              precision: Number(dataModification.precision),
              minMove: Number((1 / Math.pow(10, Number(dataModification.precision))).toFixed(4)),
            },
          }
        : {}),
    });
  }, [chartSettings, chartType]);

  useEffect(() => {
    if (!candleSeriesRef.current || !lineSeriesRef.current) return;
    const { candles } = chartSettings;
    if (chartType === 'line') {
      candleSeriesRef.current.applyOptions({ visible: false });
      lineSeriesRef.current.applyOptions({ visible: true });
    } else if (chartType === 'hollow') {
      lineSeriesRef.current.applyOptions({ visible: false });
      candleSeriesRef.current.applyOptions({
        visible: true,
        upColor: 'transparent',
        downColor: candles.downBodyColor,
        borderVisible: true,
        borderUpColor: candles.upBorderColor,
        borderDownColor: candles.downBorderColor,
      });
    } else {
      lineSeriesRef.current.applyOptions({ visible: false });
      candleSeriesRef.current.applyOptions({
        visible: true,
        upColor: candles.bodyEnabled ? candles.upBodyColor : 'transparent',
        downColor: candles.bodyEnabled ? candles.downBodyColor : 'transparent',
        borderVisible: candles.bordersEnabled,
      });
    }
  }, [chartType, chartSettings]);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number;

    const connectWs = () => {
      ws = new WebSocket(WS_URL);
      ws.onopen = () => onWsStatusChange?.(true);
      ws.onclose = () => {
        onWsStatusChange?.(false);
        reconnectTimer = window.setTimeout(connectWs, 3000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);

          const rawLogin =
            msg.mt5Login ?? msg.accountLogin ?? msg.login ?? msg.account?.login ?? null;
          const hasLogin =
            rawLogin !== null && rawLogin !== undefined && String(rawLogin).trim() !== '';
          const rawServer = msg.mt5Server ?? msg.server ?? msg.account?.server ?? null;
          if (hasLogin || rawServer) {
            onMt5AccountSyncRef.current?.({
              login: hasLogin ? String(rawLogin).trim() : null,
              server: rawServer ? String(rawServer).trim() : null,
            });
          }

          if (msg.type === 'ORDER_RESULT') {
            onOrderResultMessageRef.current?.(msg);
            return;
          }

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
          const vol = Number(msg.volume ?? msg.tick_volume ?? 1);

          const m1BarTime = Math.floor(rawTime / 60) * 60;
          const m1List = m1CandlesRef.current;
          const lastM1 = m1List[m1List.length - 1];
          if (lastM1 && lastM1.time === m1BarTime) {
            lastM1.high = Math.max(lastM1.high, high);
            lastM1.low = Math.min(lastM1.low, low);
          } else if (!lastM1 || m1BarTime > lastM1.time) {
            m1List.push({ time: m1BarTime, high, low });
          }

          const full = fullCandlesRef.current;
          const lastCandle = full[full.length - 1];

          if (!isSecondTf && lastCandle && Number(candleTime) - Number(lastCandle.time) > tfSec * 2) {
            return;
          }

          if (lastCandle && Number(lastCandle.time) === Number(candleTime)) {
            const updated: CandleWithVolume = {
              time: candleTime,
              open: lastCandle.open,
              high: Math.max(lastCandle.high, high),
              low: Math.min(lastCandle.low, low),
              close: close,
              volume: (lastCandle.volume ?? 0) + vol,
            };
            full[full.length - 1] = updated;

            if (replayModeRef.current === 'off') {
              candlesDataRef.current[candlesDataRef.current.length - 1] = updated;
              const styledList = applyVsaBarColors(candlesDataRef.current, {
                ...DEFAULT_VSA_CONFIG,
                enabled: showVsaRef.current,
              });
              candleSeriesRef.current.update(styledList[styledList.length - 1]);
              lineSeriesRef.current?.update({ time: candleTime, value: close });
              bbManagerRef.current?.update(candlesDataRef.current);
              asianRangePrimitiveRef.current?.getParam()?.requestUpdate();
              sfpPrimitiveRef.current?.getParam()?.requestUpdate();
              timingPrimitiveRef.current?.getParam()?.requestUpdate();
              setOhlc({ o: updated.open, h: updated.high, l: updated.low, c: updated.close });
              if (pineScriptsRef.current.some((s) => s.visible)) {
                recomputePineIndicators();
              }
            }
          } else if (!lastCandle || Number(candleTime) > Number(lastCandle.time)) {
            const newCandle: CandleWithVolume = {
              time: candleTime,
              open: open,
              high: high,
              low: low,
              close: close,
              volume: vol,
            };
            full.push(newCandle);

            if (replayModeRef.current === 'off') {
              renderVisibleCandles([...full]);
            }

            if (!isSecondTf) {
              setTimeout(() => {
                fetchCandles(symbolRef.current, timeframeRef.current).then((fresh) => {
                  if (fresh.length > 0 && replayModeRef.current === 'off') {
                    syncSeriesData(fresh);
                  }
                });
              }, 1000);
            }
          }
        } catch {
          // ignore
        }
      };
    };

    connectWs();
    return () => {
      window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  const selectedShape = isActive
    ? sharedShapes.find((s) => s.id === selectedShapeId) || null
    : null;

  const showWatermark =
    chartSettings.basicStyles.watermarkMode === 'always' ||
    (chartSettings.basicStyles.watermarkMode === 'replay' && replayMode === 'active');

  const paneButtonVisibilityClass =
    chartSettings.buttons.paneVisibility === 'hover'
      ? 'opacity-0 group-hover:opacity-100'
      : 'opacity-100';

  return (
    <div
      onMouseDown={onSelectPane}
      onContextMenu={handleContextMenu}
      className={`group relative w-full h-full overflow-hidden bg-white ${
        activeTool !== 'cursor' || replayMode === 'selecting' || pickingLimitPrice
          ? 'cursor-crosshair'
          : hoveringShape
          ? 'cursor-pointer'
          : ''
      } ${
        showBorder
          ? isActive
            ? 'ring-2 ring-inset ring-[#2962ff]'
            : 'border border-[#e0e3eb]'
          : ''
      }`}
    >
      <div
        ref={syncLineRef}
        style={{
          display: 'none',
          borderColor: `${chartSettings.basicStyles.cursorLineColor}b3`,
          borderStyle: chartSettings.basicStyles.cursorLineStyle,
        }}
        className="pointer-events-none absolute top-0 bottom-0 left-0 w-[1px] border-l z-20"
      />

      <div
        ref={replayCutLineRef}
        style={{ display: 'none' }}
        className="pointer-events-none absolute top-0 bottom-0 left-0 w-[2px] bg-[#2962ff] z-20"
      >
        <div className="bg-[#2962ff] text-white text-[10px] font-semibold px-1.5 py-0.5 rounded-r whitespace-nowrap mt-10">
          Jump all TFs here
        </div>
      </div>

      {copiedPriceToast && (
        <div className="pointer-events-none absolute top-12 right-4 z-40 bg-[#131722] text-white text-[11px] font-medium px-2.5 py-1 rounded shadow">
          Đã copy giá
        </div>
      )}

      {contextMenu && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="absolute z-50 w-56 bg-white border border-[#e0e3eb] rounded-lg shadow-xl py-1 text-xs text-[#131722]"
        >
          <button
            type="button"
            onClick={handleResetChartView}
            className="w-full text-left px-3 py-2 hover:bg-[#f0f3fa] flex items-center justify-between font-medium cursor-pointer"
          >
            <span>Reset chart view</span>
            <span className="text-[10px] text-gray-400 font-mono">Alt + R</span>
          </button>

          {contextMenu.price !== null && (
            <>
              <button
                type="button"
                onClick={handleCopyPrice}
                className="w-full text-left px-3 py-2 hover:bg-[#f0f3fa] flex items-center justify-between cursor-pointer"
              >
                <span>Copy price {contextMenu.price.toFixed(2)}</span>
              </button>

              <button
                type="button"
                onClick={handleAddHLineAtPrice}
                className="w-full text-left px-3 py-2 hover:bg-[#f0f3fa] flex items-center justify-between cursor-pointer"
              >
                <span>Add line @ {contextMenu.price.toFixed(2)}</span>
              </button>
            </>
          )}

          <div className="border-t border-[#e0e3eb] my-1" />

          <button
            type="button"
            onClick={() => {
              setContextMenu(null);
              onOpenSettings?.();
            }}
            className="w-full text-left px-3 py-2 hover:bg-[#f0f3fa] flex items-center justify-between font-medium cursor-pointer"
          >
            <span>Settings...</span>
          </button>
        </div>
      )}

      {onToggleMaximize && (
        <button
          type="button"
          title={isMaximized ? 'Thu nhỏ khung biểu đồ (ESC)' : 'Phóng to khung biểu đồ'}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onToggleMaximize();
          }}
          className={`absolute top-2.5 ${
            selectedShape ? 'right-80' : 'right-16'
          } z-30 p-1.5 rounded border shadow-xs transition-opacity cursor-pointer ${
            isMaximized
              ? 'opacity-100 bg-[#e3effd] text-[#2962ff] border-[#b7d4fa]'
              : `${paneButtonVisibilityClass} bg-white/95 hover:bg-[#f0f3fa] text-gray-600 border-[#e0e3eb]`
          }`}
        >
          {isMaximized ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
        </button>
      )}

      {selectedShape && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute top-2.5 right-24 z-30 bg-white border border-[#e0e3eb] shadow-lg rounded-lg px-2.5 py-1 flex items-center gap-2 text-xs"
        >
          <span className="text-[10px] font-bold uppercase text-gray-500">
            {selectedShape.type}
          </span>

          <div className="flex items-center gap-1">
            {SHAPE_COLORS.map((clr) => (
              <button
                key={clr}
                title="Đổi màu"
                onClick={() => onUpdateShape({ ...selectedShape, color: clr })}
                style={{ backgroundColor: clr }}
                className={`w-3.5 h-3.5 rounded-full cursor-pointer transition-transform ${
                  selectedShape.color === clr ? 'scale-125 ring-2 ring-offset-1 ring-gray-400' : ''
                }`}
              />
            ))}
          </div>

          <div className="h-3.5 w-[1px] bg-[#e0e3eb]" />

          <div className="flex items-center gap-0.5" title="Độ dày nét">
            {[1, 2, 3, 4].map((w) => {
              const currentW = selectedShape.lineWidth ?? 2;
              return (
                <button
                  key={w}
                  onClick={() => onUpdateShape({ ...selectedShape, lineWidth: w })}
                  className={`px-1.5 py-0.5 rounded font-mono text-[10px] cursor-pointer ${
                    currentW === w
                      ? 'bg-[#e3effd] text-[#2962ff] font-bold'
                      : 'hover:bg-[#f0f3fa] text-gray-600'
                  }`}
                >
                  {w}px
                </button>
              );
            })}
          </div>

          <div className="h-3.5 w-[1px] bg-[#e0e3eb]" />

          <div className="flex items-center gap-0.5" title="Kiểu nét vẽ">
            {(
              [
                { id: 'solid', label: '━━', title: 'Nét liền' },
                { id: 'dashed', label: '╌╌', title: 'Nét đứt' },
                { id: 'dotted', label: '····', title: 'Nét chấm' },
              ] as const
            ).map((st) => {
              const currentStyle =
                selectedShape.lineStyle ?? (selectedShape.type === 'vline' ? 'dashed' : 'solid');
              return (
                <button
                  key={st.id}
                  title={st.title}
                  onClick={() => onUpdateShape({ ...selectedShape, lineStyle: st.id })}
                  className={`px-1.5 py-0.5 rounded font-mono text-[11px] leading-none cursor-pointer ${
                    currentStyle === st.id
                      ? 'bg-[#e3effd] text-[#2962ff] font-bold'
                      : 'hover:bg-[#f0f3fa] text-gray-600'
                  }`}
                >
                  {st.label}
                </button>
              );
            })}
          </div>

          <div className="h-3.5 w-[1px] bg-[#e0e3eb]" />

          <button
            title="Xóa hình vẽ này (Delete)"
            onClick={() => onDeleteShape(selectedShape.id)}
            className="flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-red-50 text-red-600 font-semibold cursor-pointer"
          >
            <Trash2 size={13} />
            <span>Xóa</span>
          </button>
        </div>
      )}

      <div className="absolute top-2.5 left-3 z-10 flex flex-col gap-0.5">
        <div className="pointer-events-none flex items-center gap-1.5 text-xs flex-wrap">
          <span className="font-semibold text-[#131722]">
            {symbol === 'XAUUSD' ? 'Gold Spot / U.S. Dollar' : symbol}
          </span>
          <span className="text-gray-400">·</span>
          <span
            className={`font-bold px-1 rounded ${
              isActive && showBorder ? 'bg-[#2962ff] text-white' : 'text-gray-600'
            }`}
          >
            {timeframe}
          </span>
          {activeTool === 'path' && isActive && (
            <span className="text-[10px] bg-blue-600 text-white px-1.5 py-0.5 rounded font-semibold">
              Click nối điểm · Double-click / Enter để xong
            </span>
          )}
          {pickingLimitPrice && (
            <span className="text-[10px] bg-blue-600 text-white px-1.5 py-0.5 rounded font-semibold">
              Click chart chọn giá Limit
            </span>
          )}
          {SECOND_TFS.has(timeframe) && (
            <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 rounded font-medium">
              Seconds
            </span>
          )}
          {showTiming && (
            <span className="text-[10px] bg-rose-100 text-rose-800 px-1.5 rounded font-semibold">
              8h · 12h30 · 20h30
            </span>
          )}
          {showSfp && (
            <span className="text-[10px] bg-slate-200 text-slate-800 px-1.5 rounded font-semibold">
              SFP (5)
            </span>
          )}
          {showAsianRange && (
            <span className="text-[10px] bg-indigo-100 text-indigo-800 px-1.5 rounded font-semibold">
              Asian / LDN / NY
            </span>
          )}
          {showVsaVolume && (
            <span className="text-[10px] bg-fuchsia-100 text-fuchsia-800 px-1.5 rounded font-semibold">
              VSA Wyckoff
            </span>
          )}
          {showBollingerBands && (
            <span className="text-[10px] bg-sky-100 text-sky-800 px-1.5 rounded font-semibold">
              BB (21, 2/3)
            </span>
          )}
          {showOrderBlocks && (
            <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 rounded font-semibold">
              OB LuxAlgo
            </span>
          )}
          {replayMode === 'active' && (
            <span className="text-[10px] bg-blue-100 text-[#2962ff] px-1.5 rounded font-semibold">
              Replay Sync ({replayProgress.current}/{replayProgress.total})
            </span>
          )}
        </div>

        {ohlc && (
          <div className="pointer-events-none flex items-center gap-2 text-[11px] font-mono">
            <span>O <b className="text-[#089981]">{ohlc.o}</b></span>
            <span>H <b className="text-[#089981]">{ohlc.h}</b></span>
            <span>L <b className="text-[#089981]">{ohlc.l}</b></span>
            <span>C <b className="text-[#089981]">{ohlc.c}</b></span>
          </div>
        )}

        {pineScripts.length > 0 && (
          <div className="flex flex-col gap-0.5 mt-0.5">
            {pineScripts.map((script) => (
              <div
                key={script.id}
                className="inline-flex items-center gap-1.5 bg-white/90 border border-[#e0e3eb] rounded px-1.5 py-0.5 text-[11px] w-fit shadow-xs"
              >
                <span
                  className={`font-medium ${
                    script.visible ? 'text-[#131722]' : 'text-gray-400 line-through'
                  }`}
                >
                  {script.name}
                </span>
                <button
                  title={script.visible ? 'Ẩn chỉ báo' : 'Hiện chỉ báo'}
                  onClick={(e) => {
                    e.stopPropagation();
                    onTogglePineScript(script.id);
                  }}
                  className="text-gray-500 hover:text-[#2962ff] cursor-pointer px-0.5"
                >
                  {script.visible ? '👁' : '🚫'}
                </button>
                <button
                  title="Xóa chỉ báo"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemovePineScript(script.id);
                  }}
                  className="text-gray-400 hover:text-red-500 cursor-pointer px-0.5"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {showWatermark && (
        <div className="pointer-events-none absolute bottom-8 left-3 z-10 flex items-center gap-1.5 opacity-60">
          <div className="w-5 h-5 rounded bg-[#131722] text-white font-black text-[10px] flex items-center justify-center tracking-tighter">
            IS
          </div>
          <span
            style={{ color: chartSettings.basicStyles.watermarkColor }}
            className="text-[11px] font-bold tracking-wider"
          >
            ISAN PRO
          </span>
        </div>
      )}

      <div ref={chartContainerRef} className="w-full h-full" />

      {replayMode === 'active' && isReplayDriver && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 bg-white border border-[#e0e3eb] shadow-xl rounded-lg px-2.5 py-1 flex items-center gap-1.5 text-xs">
          <button
            title="Chọn lại cây nến bắt đầu cho tất cả khung"
            onClick={onReplaySelectRequest}
            className="flex items-center gap-1 px-1.5 py-1 rounded hover:bg-[#f0f3fa] text-[#131722] font-medium cursor-pointer"
          >
            <Scissors size={13} className="text-[#2962ff]" />
            <span>Select</span>
          </button>

          <button
            title={isReplayPlaying ? 'Tạm dừng' : 'Tự động chạy đồng bộ tất cả khung'}
            onClick={onReplayTogglePlay}
            className="p-1 rounded hover:bg-[#f0f3fa] text-[#131722] cursor-pointer"
          >
            {isReplayPlaying ? <Pause size={14} /> : <Play size={14} />}
          </button>

          <button
            title="Tiến 1 nến"
            onClick={stepDriverForward}
            className="p-1 rounded hover:bg-[#f0f3fa] text-[#131722] cursor-pointer"
          >
            <SkipForward size={14} />
          </button>

          <div className="flex items-center gap-0.5">
            {[1, 2, 5, 10].map((spd) => (
              <button
                key={spd}
                onClick={() => onReplaySpeedChange(spd)}
                className={`px-1 py-0.5 rounded font-mono text-[10px] cursor-pointer ${
                  replaySpeed === spd
                    ? 'bg-[#e3effd] text-[#2962ff] font-bold'
                    : 'hover:bg-[#f0f3fa] text-gray-600'
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>

          <button
            title="Thoát Replay"
            onClick={onReplayExit}
            className="p-1 rounded hover:bg-red-50 text-gray-500 hover:text-red-600 cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}