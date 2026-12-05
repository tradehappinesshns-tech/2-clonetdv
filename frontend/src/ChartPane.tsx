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
} from 'lucide-react';
import {
  ChartDrawingPrimitive,
  type DrawingTool,
  type DrawingShape,
  type ChartPoint,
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
  isActive: boolean;
  showBorder: boolean;
  activeTool: DrawingTool;
  magnetEnabled: boolean;
  drawingsVisible: boolean;
  sharedShapes: DrawingShape[];
  onAddShape: (shape: DrawingShape) => void;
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
  onSelectPane: () => void;
  onToolUsed: () => void;
  onCrosshairTimeChange: (time: number | null) => void;
  onWsStatusChange?: (connected: boolean) => void;
  onTogglePineScript: (id: string) => void;
  onRemovePineScript: (id: string) => void;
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

export default function ChartPane({
  paneId,
  symbol,
  timeframe,
  chartType,
  isActive,
  showBorder,
  activeTool,
  magnetEnabled,
  drawingsVisible,
  sharedShapes,
  onAddShape,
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
  onSelectPane,
  onToolUsed,
  onCrosshairTimeChange,
  onWsStatusChange,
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
  const isActiveRef = useRef(isActive);
  const activeToolRef = useRef<DrawingTool>(activeTool);
  const magnetRef = useRef(magnetEnabled);
  const firstPointRef = useRef<ChartPoint | null>(null);
  const pineScriptsRef = useRef<ActivePineScript[]>(pineScripts);
  const showVsaRef = useRef<boolean>(showVsaVolume);
  const sharedShapesRef = useRef<DrawingShape[]>(sharedShapes);
  const onAddShapeRef = useRef(onAddShape);

  const replayModeRef = useRef<ReplayMode>(replayMode);
  const replayCurrentTimeRef = useRef<number | null>(replayCurrentTime);
  const isReplayDriverRef = useRef<boolean>(isReplayDriver);
  const replayTimerRef = useRef<number | null>(null);
  const replayCutLineRef = useRef<HTMLDivElement | null>(null);
  const syncLineRef = useRef<HTMLDivElement | null>(null);

  const [replayProgress, setReplayProgress] = useState({ current: 0, total: 0 });
  const [ohlc, setOhlc] = useState<{ o: number; h: number; l: number; c: number } | null>(null);

  useEffect(() => {
    symbolRef.current = symbol;
  }, [symbol]);

  useEffect(() => {
    timeframeRef.current = timeframe;
  }, [timeframe]);

  useEffect(() => {
    isActiveRef.current = isActive;
  }, [isActive]);

  useEffect(() => {
    activeToolRef.current = isActive ? activeTool : 'cursor';
    firstPointRef.current = null;
    drawingPrimitiveRef.current?.setDraft(null);
  }, [activeTool, isActive]);

  useEffect(() => {
    magnetRef.current = magnetEnabled;
  }, [magnetEnabled]);

  useEffect(() => {
    drawingPrimitiveRef.current?.setVisibility(drawingsVisible);
  }, [drawingsVisible]);

  useEffect(() => {
    onAddShapeRef.current = onAddShape;
  }, [onAddShape]);

  // Đồng bộ toàn bộ nét vẽ chung sang primitive của từng khung
  useEffect(() => {
    sharedShapesRef.current = sharedShapes;
    drawingPrimitiveRef.current?.setShapes(sharedShapes);
  }, [sharedShapes]);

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
    if (!chartContainerRef.current) return;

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

    const chart = createChart(chartContainerRef.current, {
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

    // Khởi tạo Dual Bollinger Bands (21, 2.0 & 21, 3.0)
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

    // Gắn Asian / London / NY Session Range Primitive
    const asianRangePrimitive = new AsianRangePrimitive(() => candlesDataRef.current);
    asianRangePrimitive.setEnabled(showAsianRange);
    candleSeries.attachPrimitive(asianRangePrimitive);
    asianRangePrimitiveRef.current = asianRangePrimitive;

    // Gắn SFP (Swing Failure Pattern) Primitive
    const sfpPrimitive = new SfpPrimitive(() => candlesDataRef.current);
    sfpPrimitive.setEnabled(showSfp);
    candleSeries.attachPrimitive(sfpPrimitive);
    sfpPrimitiveRef.current = sfpPrimitive;

    // Gắn 3 Mốc Giờ UTC+7 (8h / 12h30 / 20h30) + Line M1 High/Low
    const timingPrimitive = new TimingPrimitive(
      () => candlesDataRef.current,
      () => m1CandlesRef.current,
      () => TF_SECONDS[timeframeRef.current] || 900
    );
    timingPrimitive.setEnabled(showTiming);
    candleSeries.attachPrimitive(timingPrimitive);
    timingPrimitiveRef.current = timingPrimitive;

    // Gắn LuxAlgo Order Block Primitive
    const obPrimitive = new LuxOrderBlockPrimitive(() => candlesDataRef.current);
    obPrimitive.setOptions(showOrderBlocks, 5);
    candleSeries.attachPrimitive(obPrimitive);
    obPrimitiveRef.current = obPrimitive;

    // Gắn bộ công cụ vẽ tay (khởi tạo sẵn với danh sách nét vẽ chung)
    const drawingPrimitive = new ChartDrawingPrimitive(() => candlesDataRef.current);
    drawingPrimitive.setShapes(sharedShapesRef.current);
    drawingPrimitive.setVisibility(drawingsVisible);
    candleSeries.attachPrimitive(drawingPrimitive);
    drawingPrimitiveRef.current = drawingPrimitive;

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    lineSeriesRef.current = lineSeries;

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

      const tool = activeToolRef.current;
      if (tool === 'cursor') return;

      const clickedPoint = resolveChartPoint(param.point, param.time);
      if (!clickedPoint) return;

      if (tool === 'hline' || tool === 'vline') {
        onAddShapeRef.current({
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          type: tool,
          p1: clickedPoint,
          color: '#2962ff',
        });
        onToolUsed();
        return;
      }

      if (tool === 'text') {
        const note = window.prompt('Nhập nội dung ghi chú trên chart:');
        if (note && note.trim()) {
          onAddShapeRef.current({
            id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            type: 'text',
            p1: clickedPoint,
            text: note.trim(),
            color: '#131722',
          });
        }
        onToolUsed();
        return;
      }

      if (!firstPointRef.current) {
        firstPointRef.current = clickedPoint;
      } else {
        onAddShapeRef.current({
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          type: tool,
          p1: firstPointRef.current,
          p2: clickedPoint,
          color: '#2962ff',
        });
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

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          chart.applyOptions({ width, height });
        }
      }
    });
    resizeObserver.observe(chartContainerRef.current);

    return () => {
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
          chartRef.current?.timeScale().fitContent();
        }
      }
    });

    // Tải ngầm nhiều batch dữ liệu M1 để phủ đủ High/Low tại 8h, 12h30, 20h30 cho các ngày trước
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
    if (!candleSeriesRef.current || !lineSeriesRef.current) return;
    if (chartType === 'line') {
      candleSeriesRef.current.applyOptions({ visible: false });
      lineSeriesRef.current.applyOptions({ visible: true });
    } else if (chartType === 'hollow') {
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
  }, [chartType]);

  // Nhận Tick Real-time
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

          // Cập nhật nến M1 cho Timing 8h / 12h30 / 20h30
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

  return (
    <div
      onMouseDown={onSelectPane}
      className={`relative w-full h-full overflow-hidden bg-white ${
        activeTool !== 'cursor' || replayMode === 'selecting' ? 'cursor-crosshair' : ''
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
        style={{ display: 'none' }}
        className="pointer-events-none absolute top-0 bottom-0 left-0 w-[1px] border-l border-dashed border-[#2962ff]/70 z-20"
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
                <span className={`font-medium ${script.visible ? 'text-[#131722]' : 'text-gray-400 line-through'}`}>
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

      <div className="pointer-events-none absolute bottom-8 left-3 z-10 flex items-center gap-1.5 opacity-60">
        <div className="w-5 h-5 rounded bg-[#131722] text-white font-black text-[10px] flex items-center justify-center tracking-tighter">
          IS
        </div>
        <span className="text-[11px] font-bold tracking-wider text-[#131722]">
          ISAN PRO
        </span>
      </div>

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