import { useEffect, useMemo, useRef, useState } from 'react';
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
  Columns2,
  Rows2,
  LayoutGrid,
  Grid3X3,
  PanelLeft,
  Code2,
  Play,
  X,
  Save,
  Check,
  FolderOpen,
} from 'lucide-react';
import {
  resolvePositionLevels,
  type DrawingTool,
  type DrawingShape,
} from './DrawingPrimitive';
import ChartPane, {
  SECOND_TFS,
  TF_SECONDS,
  type ActivePineScript,
  type ReplayMode,
} from './ChartPane';
import { PINE_TEMPLATES, compileAndRunPine } from './pineCompiler';
import ChartSettingsModal, {
  DEFAULT_CHART_SETTINGS,
  type ChartSettingsConfig,
} from './ChartSettingsModal';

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

const SYMBOLS = ['XAUUSD', 'BTCUSD', 'EURUSD', 'GBPUSD', 'US30'];
const DRAWINGS_STORAGE_KEY = 'isan_pro_synced_drawings_v1';
const LAST_TEMPLATE_KEY = 'isan_pro_last_chart_state_v1';
const SAVED_TEMPLATES_KEY = 'isan_pro_saved_templates_v1';
const MT5_LOGIN_STORAGE_KEY = 'isan_pro_mt5_login_v1';

type LayoutType = '1' | '2v' | '2h' | '3r' | '4' | '6';

interface PaneConfig {
  id: string;
  symbol: string;
  timeframe: string;
}

interface ChartTemplateData {
  layout: LayoutType;
  syncCrosshair: boolean;
  panes: PaneConfig[];
  activePaneIndex: number;
  chartType: 'candles' | 'hollow' | 'line';
  indicators: {
    showTiming: boolean;
    showSfp: boolean;
    showAsianRange: boolean;
    showVsaVolume: boolean;
    showBollingerBands: boolean;
    showOrderBlocks: boolean;
  };
  pineScripts: ActivePineScript[];
  magnetEnabled: boolean;
  drawingsVisible: boolean;
  chartSettings: ChartSettingsConfig;
}

interface NamedChartTemplate {
  id: string;
  name: string;
  updatedAt: number;
  data: ChartTemplateData;
}

const DEFAULT_PANES: PaneConfig[] = [
  { id: 'pane-1', symbol: 'XAUUSD', timeframe: '15s' },
  { id: 'pane-2', symbol: 'XAUUSD', timeframe: '1m' },
  { id: 'pane-3', symbol: 'XAUUSD', timeframe: '5m' },
  { id: 'pane-4', symbol: 'XAUUSD', timeframe: '15m' },
  { id: 'pane-5', symbol: 'XAUUSD', timeframe: '1h' },
  { id: 'pane-6', symbol: 'XAUUSD', timeframe: '4h' },
];

function normalizeRightOffset(rawOffset: unknown, fallback: number): number {
  const num = Number(rawOffset);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(500, Math.max(0, Math.round(num)));
}

function mergeChartSettings(rawSettings: any): ChartSettingsConfig {
  const defaultRightOffset = normalizeRightOffset(
    (DEFAULT_CHART_SETTINGS as any).rightOffset,
    10
  );

  return {
    ...(DEFAULT_CHART_SETTINGS as any),
    ...(rawSettings || {}),
    rightOffset: normalizeRightOffset(rawSettings?.rightOffset, defaultRightOffset),
    syncTimeframes: Boolean(
      rawSettings?.syncTimeframes ?? (DEFAULT_CHART_SETTINGS as any).syncTimeframes
    ),
    candles: {
      ...DEFAULT_CHART_SETTINGS.candles,
      ...(rawSettings?.candles || {}),
    },
    dataModification: {
      ...DEFAULT_CHART_SETTINGS.dataModification,
      ...(rawSettings?.dataModification || {}),
    },
    basicStyles: {
      ...DEFAULT_CHART_SETTINGS.basicStyles,
      ...(rawSettings?.basicStyles || {}),
    },
    scales: {
      ...DEFAULT_CHART_SETTINGS.scales,
      ...(rawSettings?.scales || {}),
    },
    buttons: {
      ...DEFAULT_CHART_SETTINGS.buttons,
      ...(rawSettings?.buttons || {}),
    },
  } as ChartSettingsConfig;
}

function loadInitialChartState(): ChartTemplateData {
  try {
    const raw = localStorage.getItem(LAST_TEMPLATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        layout: parsed.layout || '1',
        syncCrosshair: parsed.syncCrosshair ?? true,
        panes:
          Array.isArray(parsed.panes) && parsed.panes.length === 6
            ? parsed.panes
            : DEFAULT_PANES,
        activePaneIndex:
          typeof parsed.activePaneIndex === 'number' ? parsed.activePaneIndex : 0,
        chartType: parsed.chartType || 'candles',
        indicators: {
          showTiming: parsed.indicators?.showTiming ?? true,
          showSfp: parsed.indicators?.showSfp ?? true,
          showAsianRange: parsed.indicators?.showAsianRange ?? true,
          showVsaVolume: parsed.indicators?.showVsaVolume ?? true,
          showBollingerBands: parsed.indicators?.showBollingerBands ?? true,
          showOrderBlocks: parsed.indicators?.showOrderBlocks ?? false,
        },
        pineScripts: Array.isArray(parsed.pineScripts) ? parsed.pineScripts : [],
        magnetEnabled: parsed.magnetEnabled ?? false,
        drawingsVisible: parsed.drawingsVisible ?? true,
        chartSettings: mergeChartSettings(parsed.chartSettings),
      };
    }
  } catch {
    // ignore corrupted storage
  }

  return {
    layout: '1',
    syncCrosshair: true,
    panes: DEFAULT_PANES,
    activePaneIndex: 0,
    chartType: 'candles',
    indicators: {
      showTiming: true,
      showSfp: true,
      showAsianRange: true,
      showVsaVolume: true,
      showBollingerBands: true,
      showOrderBlocks: false,
    },
    pineScripts: [],
    magnetEnabled: false,
    drawingsVisible: true,
    chartSettings: mergeChartSettings(DEFAULT_CHART_SETTINGS),
  };
}

export default function TradingChart() {
  const initialState = useMemo(() => loadInitialChartState(), []);
  const topNavRef = useRef<HTMLDivElement | null>(null);

  const [layout, setLayout] = useState<LayoutType>(initialState.layout);
  const [maximizedPaneIndex, setMaximizedPaneIndex] = useState<number | null>(null);
  const [showLayoutMenu, setShowLayoutMenu] = useState(false);
  const [syncCrosshair, setSyncCrosshair] = useState(initialState.syncCrosshair);
  const [syncedTime, setSyncedTime] = useState<number | null>(null);

  const [panes, setPanes] = useState<PaneConfig[]>(initialState.panes);
  const [activePaneIndex, setActivePaneIndex] = useState<number>(initialState.activePaneIndex);

  const [chartSettings, setChartSettings] = useState<ChartSettingsConfig>(
    initialState.chartSettings
  );
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  const [savedTemplates, setSavedTemplates] = useState<NamedChartTemplate[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_TEMPLATES_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [activeTemplateName, setActiveTemplateName] = useState<string>(() => {
    return localStorage.getItem('isan_pro_active_tpl_name_v1') || 'isan';
  });
  const [showTemplateMenu, setShowTemplateMenu] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [templateSavedToast, setTemplateSavedToast] = useState(false);

  const [shapesBySymbol, setShapesBySymbol] = useState<Record<string, DrawingShape[]>>(() => {
    try {
      const saved = localStorage.getItem(DRAWINGS_STORAGE_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [redoBySymbol, setRedoBySymbol] = useState<Record<string, DrawingShape[]>>({});
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
  const [showTrashMenu, setShowTrashMenu] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(DRAWINGS_STORAGE_KEY, JSON.stringify(shapesBySymbol));
    } catch {
      // ignore storage quota error
    }
  }, [shapesBySymbol]);

  const [chartType, setChartType] = useState<'candles' | 'hollow' | 'line'>(
    initialState.chartType
  );
  const [showSymbolMenu, setShowSymbolMenu] = useState(false);
  const [showTfDropdown, setShowTfDropdown] = useState(false);
  const [showChartTypeMenu, setShowChartTypeMenu] = useState(false);
  const [showIndicatorsMenu, setShowIndicatorsMenu] = useState(false);

  const [showTiming, setShowTiming] = useState(initialState.indicators.showTiming);
  const [showSfp, setShowSfp] = useState(initialState.indicators.showSfp);
  const [showAsianRange, setShowAsianRange] = useState(initialState.indicators.showAsianRange);
  const [showVsaVolume, setShowVsaVolume] = useState(initialState.indicators.showVsaVolume);
  const [showBollingerBands, setShowBollingerBands] = useState(
    initialState.indicators.showBollingerBands
  );
  const [showOrderBlocks, setShowOrderBlocks] = useState(initialState.indicators.showOrderBlocks);

  const [replayMode, setReplayMode] = useState<ReplayMode>('off');
  const [replayCurrentTime, setReplayCurrentTime] = useState<number | null>(null);
  const [isReplayPlaying, setIsReplayPlaying] = useState<boolean>(false);
  const [replaySpeed, setReplaySpeed] = useState<number>(1);

  const [showPineEditor, setShowPineEditor] = useState(false);
  const [pineCode, setPineCode] = useState<string>(PINE_TEMPLATES[0].code);
  const [pineError, setPineError] = useState<string | null>(null);
  const [pineScripts, setPineScripts] = useState<ActivePineScript[]>(initialState.pineScripts);

  const [activeTool, setActiveTool] = useState<DrawingTool>('cursor');
  const [magnetEnabled, setMagnetEnabled] = useState(initialState.magnetEnabled);
  const [drawingsVisible, setDrawingsVisible] = useState(initialState.drawingsVisible);
  const [wsConnected, setWsConnected] = useState(false);

  const [screenshotSignal, setScreenshotSignal] = useState(0);

  // ===== TRADE PANEL & MT5 CONNECTION STATE =====
  const [showTradePanel, setShowTradePanel] = useState(false);
  const [detectedMt5Login, setDetectedMt5Login] = useState<string | null>(null);
  const [detectedMt5Server, setDetectedMt5Server] = useState<string | null>(null);
  const [mt5LoginInput, setMt5LoginInput] = useState<string>(() => {
    try {
      return localStorage.getItem(MT5_LOGIN_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [connectedMt5Login, setConnectedMt5Login] = useState<string | null>(null);
  const [isConnectingMt5, setIsConnectingMt5] = useState<boolean>(false);
  const [mt5ConnectStatus, setMt5ConnectStatus] = useState<{
    type: 'connected' | 'disconnected' | 'error';
    text: string;
  }>({
    type: 'disconnected',
    text: 'Chưa kết nối tài khoản giao dịch',
  });

  const [orderExecution, setOrderExecution] = useState<'MARKET' | 'LIMIT'>('MARKET');
  const [orderLot, setOrderLot] = useState<string>('0.01');
  const [limitPrice, setLimitPrice] = useState<string>('');
  const [pickingLimitPrice, setPickingLimitPrice] = useState<boolean>(false);
  const [stopLossPrice, setStopLossPrice] = useState<string>('');
  const [takeProfitPrice, setTakeProfitPrice] = useState<string>('');
  const [isSubmittingOrder, setIsSubmittingOrder] = useState<boolean>(false);
  const [tradeFeedback, setTradeFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const hasOpenTopMenu =
    showSymbolMenu ||
    showTfDropdown ||
    showChartTypeMenu ||
    showIndicatorsMenu ||
    showLayoutMenu ||
    showTemplateMenu;

  const handleTopNavWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (hasOpenTopMenu) return;
    const el = topNavRef.current;
    if (!el) return;
    if (el.scrollWidth > el.clientWidth && e.deltaY !== 0) {
      el.scrollLeft += e.deltaY;
    }
  };

  useEffect(() => {
    try {
      localStorage.setItem(MT5_LOGIN_STORAGE_KEY, mt5LoginInput);
    } catch {
      // ignore
    }
  }, [mt5LoginInput]);

  useEffect(() => {
    if (!wsConnected) {
      setDetectedMt5Login(null);
      setDetectedMt5Server(null);
      setConnectedMt5Login(null);
      setMt5ConnectStatus({
        type: 'disconnected',
        text: 'Mất kết nối Bridge / MT5 Offline',
      });
    }
  }, [wsConnected]);

  useEffect(() => {
    if (!connectedMt5Login) return;
    const typed = mt5LoginInput.trim();
    if (
      typed !== connectedMt5Login ||
      (detectedMt5Login && detectedMt5Login !== connectedMt5Login)
    ) {
      setConnectedMt5Login(null);
      setMt5ConnectStatus({
        type: 'disconnected',
        text: 'Thông tin tài khoản thay đổi. Vui lòng bấm Kết nối lại.',
      });
    }
  }, [connectedMt5Login, mt5LoginInput, detectedMt5Login]);

  const normalizedTypedLogin = mt5LoginInput.trim();
  const isTradeReady =
    Boolean(wsConnected) &&
    Boolean(connectedMt5Login) &&
    connectedMt5Login === normalizedTypedLogin &&
    (!detectedMt5Login || connectedMt5Login === detectedMt5Login);

  const handleConnectMt5Account = async () => {
    setTradeFeedback(null);

    if (!wsConnected) {
      setConnectedMt5Login(null);
      setMt5ConnectStatus({
        type: 'error',
        text: 'Chưa kết nối được: Server Bridge (port 3001/9000) đang Offline.',
      });
      return;
    }

    setIsConnectingMt5(true);
    try {
      let liveLogin = detectedMt5Login;
      let liveServer = detectedMt5Server;

      if (!liveLogin) {
        const res = await fetch('http://localhost:3001/api/mt5-status').catch(() => null);
        if (res && res.ok) {
          const data = await res.json();
          if (data?.login) {
            liveLogin = String(data.login).trim();
            liveServer = data.server ? String(data.server) : null;
            setDetectedMt5Login(liveLogin);
            setDetectedMt5Server(liveServer);
          }
        }
      }

      if (!liveLogin) {
        setConnectedMt5Login(null);
        setMt5ConnectStatus({
          type: 'error',
          text: 'Chưa kết nối được: Không nhận được tín hiệu ID từ EA trên MT5.',
        });
        return;
      }

      const targetLogin = normalizedTypedLogin || liveLogin;
      if (!normalizedTypedLogin) {
        setMt5LoginInput(liveLogin);
      }

      if (targetLogin !== liveLogin) {
        setConnectedMt5Login(null);
        setMt5ConnectStatus({
          type: 'error',
          text: `Sai ID! Bạn nhập #${targetLogin}, nhưng MT5 đang mở #${liveLogin}.`,
        });
        return;
      }

      setConnectedMt5Login(targetLogin);
      setMt5ConnectStatus({
        type: 'connected',
        text: `Đã kết nối MT5 #${targetLogin}${liveServer ? ` (${liveServer})` : ''} — Sẵn sàng giao dịch`,
      });
    } finally {
      setIsConnectingMt5(false);
    }
  };

  const buildCurrentTemplateData = (): ChartTemplateData => ({
    layout,
    syncCrosshair,
    panes,
    activePaneIndex,
    chartType,
    indicators: {
      showTiming,
      showSfp,
      showAsianRange,
      showVsaVolume,
      showBollingerBands,
      showOrderBlocks,
    },
    pineScripts,
    magnetEnabled,
    drawingsVisible,
    chartSettings,
  });

  useEffect(() => {
    try {
      localStorage.setItem(LAST_TEMPLATE_KEY, JSON.stringify(buildCurrentTemplateData()));
    } catch {
      // ignore storage quota error
    }
  }, [
    layout,
    syncCrosshair,
    panes,
    activePaneIndex,
    chartType,
    showTiming,
    showSfp,
    showAsianRange,
    showVsaVolume,
    showBollingerBands,
    showOrderBlocks,
    pineScripts,
    magnetEnabled,
    drawingsVisible,
    chartSettings,
  ]);

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_TEMPLATES_KEY, JSON.stringify(savedTemplates));
    } catch {
      // ignore
    }
  }, [savedTemplates]);

  const triggerSavedToast = () => {
    setTemplateSavedToast(true);
    setTimeout(() => setTemplateSavedToast(false), 1800);
  };

  const handleQuickSaveCurrentTemplate = () => {
    const currentData = buildCurrentTemplateData();
    localStorage.setItem(LAST_TEMPLATE_KEY, JSON.stringify(currentData));

    setSavedTemplates((prev) => {
      const existingIdx = prev.findIndex((t) => t.name === activeTemplateName);
      if (existingIdx >= 0) {
        const next = [...prev];
        next[existingIdx] = {
          ...next[existingIdx],
          updatedAt: Date.now(),
          data: currentData,
        };
        return next;
      }
      return [
        {
          id: `tpl_${Date.now()}`,
          name: activeTemplateName,
          updatedAt: Date.now(),
          data: currentData,
        },
        ...prev,
      ];
    });

    triggerSavedToast();
  };

  const handleSaveAsNewTemplate = () => {
    const trimmed = newTemplateName.trim();
    if (!trimmed) return;
    const currentData = buildCurrentTemplateData();

    setSavedTemplates((prev) => {
      const filtered = prev.filter((t) => t.name.toLowerCase() !== trimmed.toLowerCase());
      return [
        {
          id: `tpl_${Date.now()}`,
          name: trimmed,
          updatedAt: Date.now(),
          data: currentData,
        },
        ...filtered,
      ];
    });

    setActiveTemplateName(trimmed);
    localStorage.setItem('isan_pro_active_tpl_name_v1', trimmed);
    setNewTemplateName('');
    setShowTemplateMenu(false);
    triggerSavedToast();
  };

  const handleApplyTemplate = (tpl: NamedChartTemplate) => {
    const d = tpl.data;
    setLayout(d.layout);
    setMaximizedPaneIndex(null);
    setSyncCrosshair(d.syncCrosshair);
    setPanes(d.panes);
    setActivePaneIndex(d.activePaneIndex);
    setChartType(d.chartType);
    setShowTiming(d.indicators.showTiming);
    setShowSfp(d.indicators.showSfp);
    setShowAsianRange(d.indicators.showAsianRange);
    setShowVsaVolume(d.indicators.showVsaVolume);
    setShowBollingerBands(d.indicators.showBollingerBands);
    setShowOrderBlocks(d.indicators.showOrderBlocks);
    setPineScripts(d.pineScripts || []);
    setMagnetEnabled(d.magnetEnabled);
    setDrawingsVisible(d.drawingsVisible);
    setChartSettings(mergeChartSettings(d.chartSettings));

    setActiveTemplateName(tpl.name);
    localStorage.setItem('isan_pro_active_tpl_name_v1', tpl.name);
    setShowTemplateMenu(false);
  };

  const handleDeleteTemplate = (id: string) => {
    setSavedTemplates((prev) => prev.filter((t) => t.id !== id));
  };

  const activePane = panes[activePaneIndex] || panes[0];
  const currentRedoCount = (redoBySymbol[activePane.symbol] || []).length;
  const currentShapesCount = (shapesBySymbol[activePane.symbol] || []).length;

  // ===== ĐỒNG BỘ CÔNG CỤ LONG / SHORT POSITION TRÊN CHART -> TAB TRADE =====
  const activePositionTool = useMemo(() => {
    if (!selectedShapeId) return null;
    const list = shapesBySymbol[activePane.symbol] || [];
    const shape = list.find((s) => s.id === selectedShapeId);
    if (!shape || (shape.type !== 'long' && shape.type !== 'short') || !shape.p2) {
      return null;
    }

    const { isLong, entryPrice, tpPrice, slPrice, rewardDist, riskDist } =
      resolvePositionLevels(shape);
    const rr = riskDist > 0 ? (rewardDist / riskDist).toFixed(2) : '0.00';

    return {
      side: (isLong ? 'BUY' : 'SELL') as 'BUY' | 'SELL',
      label: isLong ? 'LONG' : 'SHORT',
      rr,
      entry: entryPrice.toFixed(2),
      sl: slPrice.toFixed(2),
      tp: tpPrice.toFixed(2),
    };
  }, [selectedShapeId, shapesBySymbol, activePane.symbol]);

  const applyPositionToolToTrade = (
    tool: NonNullable<typeof activePositionTool>,
    autoSwitchLimit = true
  ) => {
    if (autoSwitchLimit) {
      setOrderExecution('LIMIT');
      setPickingLimitPrice(false);
    }
    setLimitPrice(tool.entry);
    setStopLossPrice(tool.sl);
    setTakeProfitPrice(tool.tp);
    setTradeFeedback(null);
  };

  useEffect(() => {
    if (activePositionTool) {
      applyPositionToolToTrade(activePositionTool, true);
    }
  }, [activePositionTool]);

  const handleFillCurrentPriceToLimit = async () => {
    try {
      const url = new URL('http://localhost:3001/api/candles');
      url.searchParams.set('symbol', activePane.symbol);
      url.searchParams.set('timeframe', activePane.timeframe);
      const res = await fetch(url.toString());
      if (res.ok) {
        const list = await res.json();
        if (Array.isArray(list) && list.length > 0) {
          const latestClose = Number(list[list.length - 1].close);
          if (Number.isFinite(latestClose) && latestClose > 0) {
            setLimitPrice(latestClose.toFixed(2));
            return;
          }
        }
      }
    } catch {
      // ignore fetch error
    }
    setTradeFeedback({
      type: 'error',
      text: 'Chưa lấy được giá mới nhất, bạn có thể nhập tay hoặc bấm "Chart" để chọn.',
    });
  };

  const handleSubmitOrder = async (side: 'BUY' | 'SELL', execution: 'MARKET' | 'LIMIT') => {
    if (!isTradeReady || !connectedMt5Login) {
      setTradeFeedback({
        type: 'error',
        text: 'Vui lòng bấm nút "Kết nối" với tài khoản MT5 trước khi đặt lệnh.',
      });
      return;
    }

    const lotNum = Number(orderLot);
    if (!Number.isFinite(lotNum) || lotNum <= 0) {
      setTradeFeedback({ type: 'error', text: 'Khối lượng (Lot) phải lớn hơn 0.' });
      return;
    }

    const parsedLimit = execution === 'LIMIT' ? Number(limitPrice) : undefined;
    if (
      execution === 'LIMIT' &&
      (!parsedLimit || !Number.isFinite(parsedLimit) || parsedLimit <= 0)
    ) {
      setTradeFeedback({ type: 'error', text: 'Vui lòng nhập mức giá Limit hợp lệ.' });
      return;
    }

    const parsedSl = stopLossPrice.trim() ? Number(stopLossPrice) : undefined;
    const parsedTp = takeProfitPrice.trim() ? Number(takeProfitPrice) : undefined;

    if (parsedSl !== undefined && (!Number.isFinite(parsedSl) || parsedSl < 0)) {
      setTradeFeedback({ type: 'error', text: 'Stop Loss không hợp lệ.' });
      return;
    }
    if (parsedTp !== undefined && (!Number.isFinite(parsedTp) || parsedTp < 0)) {
      setTradeFeedback({ type: 'error', text: 'Take Profit không hợp lệ.' });
      return;
    }

    const clientOrderId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const orderType = execution === 'MARKET' ? side : `${side}_LIMIT`;

    setPickingLimitPrice(false);
    setIsSubmittingOrder(true);
    setTradeFeedback(null);

    try {
      const res = await fetch('http://localhost:3001/api/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientOrderId,
          mt5Login: connectedMt5Login,
          symbol: activePane.symbol,
          timeframe: activePane.timeframe,
          side,
          execution,
          orderType,
          lot: lotNum,
          price: parsedLimit,
          sl: parsedSl,
          tp: parsedTp,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.ok === false) {
        setTradeFeedback({
          type: 'error',
          text: data?.error || data?.message || `Gửi lệnh thất bại (HTTP ${res.status}).`,
        });
        return;
      }

      const priceText =
        execution === 'LIMIT' && parsedLimit !== undefined ? ` @ ${parsedLimit}` : ' (Market)';
      setTradeFeedback({
        type: 'success',
        text: `Đã gửi ${orderType} ${lotNum} lot ${activePane.symbol}${priceText} cho TK #${connectedMt5Login} — chờ MT5 khớp...`,
      });
    } catch {
      setTradeFeedback({
        type: 'error',
        text: 'Không kết nối được tới server (localhost:3001).',
      });
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  const handleAddShapeForSymbol = (sym: string, shape: DrawingShape) => {
    setShapesBySymbol((prev) => ({
      ...prev,
      [sym]: [...(prev[sym] || []), shape],
    }));
    setRedoBySymbol((prev) => ({
      ...prev,
      [sym]: [],
    }));
  };

  const handleUpdateShapeForSymbol = (sym: string, updated: DrawingShape) => {
    setShapesBySymbol((prev) => ({
      ...prev,
      [sym]: (prev[sym] || []).map((s) => (s.id === updated.id ? updated : s)),
    }));
  };

  const handleDeleteShapeForSymbol = (sym: string, id: string) => {
    setShapesBySymbol((prev) => {
      const list = prev[sym] || [];
      const target = list.find((s) => s.id === id);
      if (target) {
        setRedoBySymbol((rPrev) => ({
          ...rPrev,
          [sym]: [...(rPrev[sym] || []), target],
        }));
      }
      return {
        ...prev,
        [sym]: list.filter((s) => s.id !== id),
      };
    });
    if (selectedShapeId === id) {
      setSelectedShapeId(null);
    }
  };

  const handleUndoDrawing = () => {
    const sym = activePane.symbol;
    setShapesBySymbol((prev) => {
      const list = prev[sym] || [];
      if (list.length === 0) return prev;
      const last = list[list.length - 1];
      setRedoBySymbol((rPrev) => ({
        ...rPrev,
        [sym]: [...(rPrev[sym] || []), last],
      }));
      if (selectedShapeId === last.id) setSelectedShapeId(null);
      return {
        ...prev,
        [sym]: list.slice(0, -1),
      };
    });
  };

  const handleRedoDrawing = () => {
    const sym = activePane.symbol;
    setRedoBySymbol((prev) => {
      const rList = prev[sym] || [];
      if (rList.length === 0) return prev;
      const restored = rList[rList.length - 1];
      setShapesBySymbol((sPrev) => ({
        ...sPrev,
        [sym]: [...(sPrev[sym] || []), restored],
      }));
      return {
        ...prev,
        [sym]: rList.slice(0, -1),
      };
    });
  };

  const handleClearDrawings = () => {
    const sym = activePane.symbol;
    setShapesBySymbol((prev) => ({
      ...prev,
      [sym]: [],
    }));
    setRedoBySymbol((prev) => ({
      ...prev,
      [sym]: [],
    }));
    setSelectedShapeId(null);
    setShowTrashMenu(false);
  };

  const getPaneCount = (l: LayoutType) => {
    if (l === '1') return 1;
    if (l === '2v' || l === '2h') return 2;
    if (l === '3r') return 3;
    if (l === '4') return 4;
    return 6;
  };

  const visiblePaneCount = getPaneCount(layout);

  const replayDriverIndex = useMemo(() => {
    let minIdx = 0;
    let minSec = Infinity;
    for (let i = 0; i < visiblePaneCount; i++) {
      const sec = TF_SECONDS[panes[i].timeframe] || 900;
      if (sec < minSec) {
        minSec = sec;
        minIdx = i;
      }
    }
    return minIdx;
  }, [panes, visiblePaneCount]);

  const handleToggleReplayButton = () => {
    if (replayMode === 'off') {
      setActiveTool('cursor');
      setSelectedShapeId(null);
      setIsReplayPlaying(false);
      setReplayMode('selecting');
    } else {
      setIsReplayPlaying(false);
      setReplayCurrentTime(null);
      setReplayMode('off');
    }
  };

  const handleReplayCutSelected = (timestamp: number) => {
    setIsReplayPlaying(false);
    setReplayCurrentTime(timestamp);
    setReplayMode('active');
  };

  const handleAddPineToChart = (codeToRun = pineCode) => {
    const testResult = compileAndRunPine(codeToRun, [
      { time: 1700000000 as any, open: 100, high: 105, low: 95, close: 102 },
    ]);
    if (testResult.error) {
      setPineError(testResult.error);
      return;
    }
    setPineError(null);

    const newScript: ActivePineScript = {
      id: `pine_${Date.now()}`,
      name: testResult.name,
      code: codeToRun,
      visible: true,
    };
    setPineScripts((prev) => [...prev, newScript]);
  };

  const handleTogglePineScript = (id: string) => {
    setPineScripts((prev) =>
      prev.map((s) => (s.id === id ? { ...s, visible: !s.visible } : s))
    );
  };

  const handleRemovePineScript = (id: string) => {
    setPineScripts((prev) => prev.filter((s) => s.id !== id));
  };

  const handleLayoutChange = (nextLayout: LayoutType) => {
    setLayout(nextLayout);
    setMaximizedPaneIndex(null);
    setShowLayoutMenu(false);
    const maxCount = getPaneCount(nextLayout);
    if (activePaneIndex >= maxCount) {
      setActivePaneIndex(0);
    }
  };

  const handleToggleMaximizePane = (idx: number) => {
    setActivePaneIndex(idx);
    setMaximizedPaneIndex((prev) => (prev === idx ? null : idx));
  };

  const handleTimeframeChange = (tf: string) => {
    setPanes((prev) =>
      prev.map((p, idx) =>
        (chartSettings as any).syncTimeframes || idx === activePaneIndex
          ? { ...p, timeframe: tf }
          : p
      )
    );
    setShowTfDropdown(false);
  };

  const handleSymbolChange = (sym: string) => {
    setPanes((prev) => prev.map((p) => ({ ...p, symbol: sym })));
    setSelectedShapeId(null);
    setShowSymbolMenu(false);
  };

  const handleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isTyping =
        document.activeElement?.tagName === 'TEXTAREA' ||
        document.activeElement?.tagName === 'INPUT';

      if (e.key === 'Escape') {
        if (pickingLimitPrice) {
          setPickingLimitPrice(false);
          return;
        }
        if (showSettingsModal) {
          setShowSettingsModal(false);
          return;
        }
        if (maximizedPaneIndex !== null && activeTool === 'cursor' && !selectedShapeId) {
          setMaximizedPaneIndex(null);
        }
        setActiveTool('cursor');
        setSelectedShapeId(null);
        setShowSymbolMenu(false);
        setShowTfDropdown(false);
        setShowChartTypeMenu(false);
        setShowLayoutMenu(false);
        setShowTemplateMenu(false);
        setShowIndicatorsMenu(false);
        setShowTrashMenu(false);
        if (replayMode === 'selecting') {
          setReplayMode('off');
        }
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleQuickSaveCurrentTemplate();
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && !isTyping && selectedShapeId) {
        e.preventDefault();
        handleDeleteShapeForSymbol(activePane.symbol, selectedShapeId);
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !isTyping) {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedoDrawing();
        } else {
          handleUndoDrawing();
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !isTyping) {
        e.preventDefault();
        handleRedoDrawing();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    pickingLimitPrice,
    showSettingsModal,
    replayMode,
    activePane.symbol,
    selectedShapeId,
    maximizedPaneIndex,
    activeTool,
    layout,
    panes,
    activePaneIndex,
    chartType,
    showTiming,
    showSfp,
    showAsianRange,
    showVsaVolume,
    showBollingerBands,
    showOrderBlocks,
    pineScripts,
    activeTemplateName,
    chartSettings,
  ]);

  const drawingTools = [
    { id: 'cursor' as DrawingTool, icon: Crosshair, title: 'Con trỏ (Click chọn & kéo sửa hình)' },
    { id: 'trendline' as DrawingTool, icon: Slash, title: 'Đường xu hướng (Trend Line)' },
    { id: 'path' as DrawingTool, icon: TrendingUp, title: 'Đường gấp khúc nhiều đoạn (Path — Nhấp đúp để kết thúc)' },
    { id: 'arrow' as DrawingTool, icon: MoveUpRight, title: 'Mũi tên (Arrow)' },
    { id: 'hline' as DrawingTool, icon: Minus, title: 'Đường ngang (SNR)' },
    { id: 'vline' as DrawingTool, icon: SeparatorVertical, title: 'Đường dọc (Mốc phiên)' },
    { id: 'box' as DrawingTool, icon: Square, title: 'Vùng chữ nhật (Order Block / FVG)' },
    { id: 'fib' as DrawingTool, icon: AlignJustify, title: 'Fibonacci Retracement' },
    { id: 'long' as DrawingTool, icon: ArrowUpRight, title: 'Long Position (Click 1 điểm lên chart)' },
    { id: 'short' as DrawingTool, icon: ArrowDownRight, title: 'Short Position (Click 1 điểm lên chart)' },
    { id: 'text' as DrawingTool, icon: Type, title: 'Ghi chú chữ (Text)' },
    { id: 'ruler' as DrawingTool, icon: Ruler, title: 'Thước đo giá & thời gian' },
  ];

  const renderLayoutIcon = () => {
    if (layout === '2v') return <Columns2 size={15} />;
    if (layout === '2h') return <Rows2 size={15} />;
    if (layout === '3r') return <PanelLeft size={15} />;
    if (layout === '4') return <LayoutGrid size={15} />;
    if (layout === '6') return <Grid3X3 size={15} />;
    return <Square size={15} />;
  };

  const renderPane = (idx: number, showBorder: boolean) => {
    const paneSym = panes[idx].symbol;
    const isMaximized = maximizedPaneIndex === idx;
    const isEffectiveSingle = layout === '1' || isMaximized;
    const isPaneActive = isEffectiveSingle ? true : activePaneIndex === idx;

    return (
      <div
        key={panes[idx].id}
        className={`relative w-full h-full ${
          maximizedPaneIndex !== null && !isMaximized ? 'hidden' : 'block'
        }`}
      >
        <ChartPane
          paneId={panes[idx].id}
          symbol={paneSym}
          timeframe={panes[idx].timeframe}
          chartType={chartType}
          chartSettings={chartSettings}
          isActive={isPaneActive}
          showBorder={isMaximized ? false : showBorder}
          isMaximized={isMaximized}
          onToggleMaximize={() => handleToggleMaximizePane(idx)}
          onOpenSettings={() => setShowSettingsModal(true)}
          activeTool={activeTool}
          magnetEnabled={magnetEnabled}
          drawingsVisible={drawingsVisible}
          sharedShapes={shapesBySymbol[paneSym] || []}
          selectedShapeId={selectedShapeId}
          onSelectShape={setSelectedShapeId}
          onAddShape={(shape: DrawingShape) => handleAddShapeForSymbol(paneSym, shape)}
          onUpdateShape={(shape: DrawingShape) => handleUpdateShapeForSymbol(paneSym, shape)}
          onDeleteShape={(id: string) => handleDeleteShapeForSymbol(paneSym, id)}
          syncCrosshair={isEffectiveSingle ? false : syncCrosshair}
          syncedTime={isEffectiveSingle ? null : syncedTime}
          pineScripts={pineScripts}
          showOrderBlocks={showOrderBlocks}
          showBollingerBands={showBollingerBands}
          showVsaVolume={showVsaVolume}
          showAsianRange={showAsianRange}
          showSfp={showSfp}
          showTiming={showTiming}
          replayMode={replayMode}
          replayCurrentTime={replayCurrentTime}
          isReplayDriver={idx === replayDriverIndex}
          isReplayPlaying={isReplayPlaying}
          replaySpeed={replaySpeed}
          onReplayCutSelected={handleReplayCutSelected}
          onReplayTimeAdvance={setReplayCurrentTime}
          onReplayTogglePlay={() => setIsReplayPlaying((v) => !v)}
          onReplaySpeedChange={setReplaySpeed}
          onReplaySelectRequest={() => {
            setIsReplayPlaying(false);
            setReplayMode('selecting');
          }}
          onReplayExit={() => {
            setIsReplayPlaying(false);
            setReplayCurrentTime(null);
            setReplayMode('off');
          }}
          screenshotSignal={screenshotSignal}
          pickingLimitPrice={isPaneActive && pickingLimitPrice}
          onPickLimitPrice={(price: number) => {
            setLimitPrice(price.toFixed(2));
            setPickingLimitPrice(false);
          }}
          onSelectPane={() => setActivePaneIndex(idx)}
          onToolUsed={() => setActiveTool('cursor')}
          onCrosshairTimeChange={setSyncedTime}
          onWsStatusChange={idx === 0 ? setWsConnected : undefined}
          onMt5AccountSync={(info) => {
            if (info?.login) {
              const incoming = String(info.login).trim();
              setDetectedMt5Login(incoming);
              setMt5LoginInput((prev) => (prev.trim() ? prev : incoming));
            }
            if (info?.server) {
              setDetectedMt5Server(String(info.server).trim());
            }
          }}
          onOrderResultMessage={(msg: any) => {
            if (msg?.ok) {
              setTradeFeedback({
                type: 'success',
                text: `MT5 xác nhận ${msg.orderType} ${msg.lot} ${msg.symbol} (TK #${
                  msg.mt5Login || connectedMt5Login
                }, Ticket #${msg.ticket ?? 'N/A'})`,
              });
            } else {
              setTradeFeedback({
                type: 'error',
                text: `MT5 từ chối lệnh: ${msg?.error || 'Lỗi không xác định'}`,
              });
            }
          }}
          onTogglePineScript={handleTogglePineScript}
          onRemovePineScript={handleRemovePineScript}
        />
      </div>
    );
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-white text-[#131722] select-none overflow-hidden">
      {/* TOP NAVBAR (HỖ TRỢ SCROLL NGANG MỎNG BẰNG CON LĂN CHUỘT) */}
      <header className="relative h-[38px] border-b border-[#e0e3eb] bg-white z-30 shrink-0">
        <div
          ref={topNavRef}
          onWheel={handleTopNavWheel}
          className={`thin-top-scroll h-full w-full flex items-center px-2 gap-1 text-[13px] whitespace-nowrap ${
            hasOpenTopMenu ? 'overflow-visible' : 'overflow-x-auto overflow-y-hidden'
          }`}
        >
          <div
            title="Profile"
            className="w-6 h-6 rounded-full bg-gradient-to-tr from-emerald-600 to-teal-400 text-white font-bold text-xs flex items-center justify-center mr-1 cursor-pointer shrink-0"
          >
            I
          </div>

          {/* Symbol Selector */}
          <div className="relative flex items-center shrink-0">
            <button
              onClick={() => {
                setShowSymbolMenu((v) => !v);
                setShowTfDropdown(false);
                setShowChartTypeMenu(false);
                setShowIndicatorsMenu(false);
                setShowLayoutMenu(false);
                setShowTemplateMenu(false);
              }}
              className="flex items-center gap-1.5 font-bold px-2 py-1 hover:bg-[#f0f3fa] rounded-full cursor-pointer text-[#131722] shrink-0"
            >
              <span>{activePane.symbol}</span>
              <CandlestickChart size={14} className="text-gray-500" />
            </button>

            {showSymbolMenu && (
              <div className="absolute top-8 left-0 w-40 bg-white border border-[#e0e3eb] rounded-md shadow-lg py-1 z-50">
                {SYMBOLS.map((s) => (
                  <button
                    key={s}
                    onClick={() => handleSymbolChange(s)}
                    className={`w-full text-left px-3 py-1.5 text-xs hover:bg-[#f0f3fa] flex items-center justify-between ${
                      activePane.symbol === s ? 'font-bold text-[#2962ff] bg-[#e3effd]/50' : ''
                    }`}
                  >
                    <span>{s}</span>
                    {activePane.symbol === s && <span>✓</span>}
                  </button>
                ))}
              </div>
            )}

            <button
              title="Compare or Add Symbol"
              onClick={() => setShowSymbolMenu((v) => !v)}
              className="w-6 h-6 rounded-full border border-[#e0e3eb] flex items-center justify-center hover:bg-[#f0f3fa] text-gray-600 ml-0.5 cursor-pointer shrink-0"
            >
              <Plus size={13} />
            </button>
          </div>

          <div className="h-5 w-[1px] bg-[#e0e3eb] mx-1 shrink-0" />

          {/* Timeframes Strip */}
          <div className="relative flex items-center gap-0.5 shrink-0">
            {PINNED_TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                onClick={() => handleTimeframeChange(tf)}
                className={`px-1.5 py-1 rounded text-[13px] font-medium transition-colors cursor-pointer shrink-0 ${
                  activePane.timeframe === tf
                    ? 'bg-[#f0f3fa] text-[#131722] font-semibold'
                    : 'hover:bg-[#f0f3fa] text-[#131722]'
                }`}
              >
                {tf}
              </button>
            ))}

            <button
              title="Chọn khung thời gian khác"
              onClick={() => {
                setShowTfDropdown((v) => !v);
                setShowSymbolMenu(false);
                setShowChartTypeMenu(false);
                setShowIndicatorsMenu(false);
                setShowLayoutMenu(false);
                setShowTemplateMenu(false);
              }}
              className="p-1 rounded hover:bg-[#f0f3fa] text-gray-600 cursor-pointer shrink-0"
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
                          activePane.timeframe === item
                            ? 'text-[#2962ff] font-semibold bg-[#e3effd]/60'
                            : ''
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

          <div className="h-5 w-[1px] bg-[#e0e3eb] mx-1 shrink-0" />

          {/* Chart Style Selector */}
          <div className="relative flex items-center shrink-0">
            <button
              title="Loại biểu đồ"
              onClick={() => {
                setShowChartTypeMenu((v) => !v);
                setShowSymbolMenu(false);
                setShowTfDropdown(false);
                setShowIndicatorsMenu(false);
                setShowLayoutMenu(false);
                setShowTemplateMenu(false);
              }}
              className="flex items-center gap-0.5 px-1.5 py-1 rounded bg-[#f0f3fa] hover:bg-[#e0e3eb]/60 cursor-pointer shrink-0"
            >
              {chartType === 'line' ? <LineChart size={16} /> : <CandlestickChart size={16} />}
              <ChevronDown size={12} className="text-gray-500" />
            </button>

            {showChartTypeMenu && (
              <div className="absolute top-8 left-0 w-40 bg-white border border-[#e0e3eb] rounded-md shadow-lg py-1 z-50 text-xs">
                <button
                  onClick={() => {
                    setChartType('candles');
                    setShowChartTypeMenu(false);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#f0f3fa] flex items-center gap-2"
                >
                  <CandlestickChart size={14} /> Candles
                </button>
                <button
                  onClick={() => {
                    setChartType('hollow');
                    setShowChartTypeMenu(false);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#f0f3fa] flex items-center gap-2"
                >
                  <CandlestickChart size={14} className="text-emerald-600" /> Hollow Candles
                </button>
                <button
                  onClick={() => {
                    setChartType('line');
                    setShowChartTypeMenu(false);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#f0f3fa] flex items-center gap-2"
                >
                  <LineChart size={14} /> Line
                </button>
              </div>
            )}
          </div>

          <div className="h-5 w-[1px] bg-[#e0e3eb] mx-1 shrink-0" />

          {/* Indicators Dropdown */}
          <div className="relative shrink-0">
            <button
              onClick={() => {
                setShowIndicatorsMenu((v) => !v);
                setShowSymbolMenu(false);
                setShowTfDropdown(false);
                setShowChartTypeMenu(false);
                setShowLayoutMenu(false);
                setShowTemplateMenu(false);
              }}
              className={`flex items-center gap-1 px-2 py-1 rounded cursor-pointer shrink-0 ${
                showTiming ||
                showSfp ||
                showAsianRange ||
                showVsaVolume ||
                showBollingerBands ||
                showOrderBlocks
                  ? 'bg-[#e3effd] text-[#2962ff] font-medium'
                  : 'hover:bg-[#f0f3fa]'
              }`}
            >
              <SlidersHorizontal size={15} />
              <span>Indicators</span>
              <ChevronDown size={12} className="text-gray-500" />
            </button>

            {showIndicatorsMenu && (
              <div className="absolute top-8 left-0 w-72 bg-white border border-[#e0e3eb] rounded-md shadow-xl py-1.5 z-50 text-xs">
                <div className="px-3 py-1 text-[10px] font-semibold text-gray-400 tracking-wider">
                  CHỈ BÁO TÍCH HỢP
                </div>

                <button
                  onClick={() => setShowTiming((v) => !v)}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#f0f3fa] flex items-center justify-between font-medium cursor-pointer"
                >
                  <span>3 Mốc Giờ UTC+7 (8h / 12h30 / 20h30)</span>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                      showTiming
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-gray-100 text-gray-500'
                    }`}
                  >
                    {showTiming ? 'BẬT' : 'TẮT'}
                  </span>
                </button>

                <button
                  onClick={() => setShowSfp((v) => !v)}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#f0f3fa] flex items-center justify-between font-medium cursor-pointer"
                >
                  <span>Swing Failure Pattern (SFP 5)</span>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                      showSfp
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-gray-100 text-gray-500'
                    }`}
                  >
                    {showSfp ? 'BẬT' : 'TẮT'}
                  </span>
                </button>

                <button
                  onClick={() => setShowAsianRange((v) => !v)}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#f0f3fa] flex items-center justify-between font-medium cursor-pointer"
                >
                  <span>Asian / London / NY Range</span>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                      showAsianRange
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-gray-100 text-gray-500'
                    }`}
                  >
                    {showAsianRange ? 'BẬT' : 'TẮT'}
                  </span>
                </button>

                <button
                  onClick={() => setShowVsaVolume((v) => !v)}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#f0f3fa] flex items-center justify-between font-medium cursor-pointer"
                >
                  <span>VSA Wyckoff Bar Color (MA20)</span>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                      showVsaVolume
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-gray-100 text-gray-500'
                    }`}
                  >
                    {showVsaVolume ? 'BẬT' : 'TẮT'}
                  </span>
                </button>

                <button
                  onClick={() => setShowBollingerBands((v) => !v)}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#f0f3fa] flex items-center justify-between font-medium cursor-pointer"
                >
                  <span>Dual Bollinger Bands (21, 2.0 & 3.0)</span>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                      showBollingerBands
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-gray-100 text-gray-500'
                    }`}
                  >
                    {showBollingerBands ? 'BẬT' : 'TẮT'}
                  </span>
                </button>

                <button
                  onClick={() => setShowOrderBlocks((v) => !v)}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#f0f3fa] flex items-center justify-between font-medium cursor-pointer"
                >
                  <span>Order Block Detector [LuxAlgo]</span>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                      showOrderBlocks
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-gray-100 text-gray-500'
                    }`}
                  >
                    {showOrderBlocks ? 'BẬT' : 'TẮT'}
                  </span>
                </button>

                <div className="border-t border-[#e0e3eb] my-1" />

                <div className="px-3 py-1 text-[10px] font-semibold text-gray-400 tracking-wider">
                  MẪU PINE SCRIPT CÓ SẴN
                </div>
                {PINE_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.name}
                    onClick={() => {
                      setPineCode(tpl.code);
                      handleAddPineToChart(tpl.code);
                      setShowIndicatorsMenu(false);
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-[#f0f3fa] flex items-center justify-between"
                  >
                    <span>{tpl.name}</span>
                    <span className="text-[10px] text-[#2962ff] font-medium">+ Thêm</span>
                  </button>
                ))}

                <div className="border-t border-[#e0e3eb] my-1" />

                <button
                  onClick={() => {
                    setShowPineEditor(true);
                    setShowIndicatorsMenu(false);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#f0f3fa] text-[#2962ff] font-semibold flex items-center gap-1.5"
                >
                  <Code2 size={14} /> Mở Pine Editor tự viết code...
                </button>
              </div>
            )}
          </div>

          {/* Alert */}
          <button
            onClick={() => setActiveTool('hline')}
            className="flex items-center gap-1 px-2 py-1 hover:bg-[#f0f3fa] rounded cursor-pointer shrink-0"
          >
            <AlarmClock size={15} />
            <span>Alert</span>
          </button>

          {/* Replay */}
          <button
            onClick={handleToggleReplayButton}
            className={`flex items-center gap-1 px-2 py-1 rounded cursor-pointer shrink-0 ${
              replayMode !== 'off'
                ? 'bg-[#e3effd] text-[#2962ff] font-semibold'
                : 'hover:bg-[#f0f3fa] text-[#131722]'
            }`}
          >
            <Rewind size={15} />
            <span>Replay</span>
          </button>

          <div className="h-5 w-[1px] bg-[#e0e3eb] mx-1 shrink-0" />

          {/* Undo / Redo */}
          <button
            title="Hoàn tác hình vừa vẽ (Ctrl+Z)"
            onClick={handleUndoDrawing}
            className="p-1.5 hover:bg-[#f0f3fa] rounded text-gray-600 cursor-pointer shrink-0"
          >
            <Undo2 size={15} />
          </button>
          <button
            title="Khôi phục hình vừa hoàn tác (Ctrl+Y)"
            onClick={handleRedoDrawing}
            className={`p-1.5 hover:bg-[#f0f3fa] rounded cursor-pointer shrink-0 ${
              currentRedoCount > 0 ? 'text-gray-600' : 'text-gray-400'
            }`}
          >
            <Redo2 size={15} />
          </button>

          {/* RIGHT CLUSTER */}
          <div className="ml-auto flex items-center gap-1 shrink-0">
            {maximizedPaneIndex !== null && (
              <button
                onClick={() => setMaximizedPaneIndex(null)}
                className="text-[11px] text-[#2962ff] bg-[#e3effd] hover:bg-[#d2e5fc] px-2 py-0.5 rounded font-medium cursor-pointer shrink-0"
              >
                Thu nhỏ khung {maximizedPaneIndex + 1} (ESC)
              </button>
            )}
            {templateSavedToast && (
              <span className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded font-medium flex items-center gap-1 shrink-0">
                <Check size={12} /> Đã lưu Template
              </span>
            )}
            {replayMode === 'selecting' && (
              <span className="text-[11px] text-[#2962ff] bg-[#e3effd] px-2 py-0.5 rounded font-medium shrink-0">
                Click chọn nến cắt cho tất cả khung
              </span>
            )}
            {magnetEnabled && (
              <span className="text-[11px] text-amber-700 bg-amber-50 px-2 py-0.5 rounded font-medium shrink-0">
                Magnet
              </span>
            )}
            {activeTool !== 'cursor' && (
              <span className="text-[11px] text-[#2962ff] bg-[#e3effd] px-2 py-0.5 rounded shrink-0">
                {activeTool === 'long' || activeTool === 'short'
                  ? `Click 1 điểm đặt ${activeTool.toUpperCase()} · ESC hủy`
                  : activeTool === 'path'
                  ? 'Click nối từng đỉnh · Nhấp đúp kết thúc'
                  : 'Click vẽ (Sync all TFs) · ESC hủy'}
              </span>
            )}

            {/* MULTI-LAYOUT SELECTOR */}
            <div className="relative shrink-0">
              <button
                title="Chọn bố cục đa khung thời gian (Multi-Timeframe)"
                onClick={() => {
                  setShowLayoutMenu((v) => !v);
                  setShowSymbolMenu(false);
                  setShowTfDropdown(false);
                  setShowChartTypeMenu(false);
                  setShowIndicatorsMenu(false);
                  setShowTemplateMenu(false);
                }}
                className={`flex items-center gap-1 p-1.5 rounded cursor-pointer shrink-0 ${
                  layout !== '1'
                    ? 'bg-[#e3effd] text-[#2962ff]'
                    : 'hover:bg-[#f0f3fa] text-gray-700'
                }`}
              >
                {renderLayoutIcon()}
                <ChevronDown size={11} />
              </button>

              {showLayoutMenu && (
                <div className="absolute top-8 right-0 w-56 bg-white border border-[#e0e3eb] rounded-md shadow-xl py-2 z-50 text-xs">
                  <div className="px-3 py-1 text-[10px] font-semibold text-gray-400 tracking-wider">
                    CHỌN BỐ CỤC KHUNG (LAYOUT)
                  </div>

                  <button
                    onClick={() => handleLayoutChange('1')}
                    className={`w-full text-left px-3 py-1.5 hover:bg-[#f0f3fa] flex items-center gap-2.5 ${
                      layout === '1' ? 'text-[#2962ff] font-semibold bg-[#e3effd]/50' : ''
                    }`}
                  >
                    <Square size={15} />
                    <span>1 khung (Đơn)</span>
                  </button>

                  <button
                    onClick={() => handleLayoutChange('2v')}
                    className={`w-full text-left px-3 py-1.5 hover:bg-[#f0f3fa] flex items-center gap-2.5 ${
                      layout === '2v' ? 'text-[#2962ff] font-semibold bg-[#e3effd]/50' : ''
                    }`}
                  >
                    <Columns2 size={15} />
                    <span>2 khung dọc (Trái / Phải)</span>
                  </button>

                  <button
                    onClick={() => handleLayoutChange('2h')}
                    className={`w-full text-left px-3 py-1.5 hover:bg-[#f0f3fa] flex items-center gap-2.5 ${
                      layout === '2h' ? 'text-[#2962ff] font-semibold bg-[#e3effd]/50' : ''
                    }`}
                  >
                    <Rows2 size={15} />
                    <span>2 khung ngang (Trên / Dưới)</span>
                  </button>

                  <button
                    onClick={() => handleLayoutChange('3r')}
                    className={`w-full text-left px-3 py-1.5 hover:bg-[#f0f3fa] flex items-center gap-2.5 ${
                      layout === '3r' ? 'text-[#2962ff] font-semibold bg-[#e3effd]/50' : ''
                    }`}
                  >
                    <PanelLeft size={15} />
                    <span>3 khung (1 lớn trái + 2 phải)</span>
                  </button>

                  <button
                    onClick={() => handleLayoutChange('4')}
                    className={`w-full text-left px-3 py-1.5 hover:bg-[#f0f3fa] flex items-center gap-2.5 ${
                      layout === '4' ? 'text-[#2962ff] font-semibold bg-[#e3effd]/50' : ''
                    }`}
                  >
                    <LayoutGrid size={15} />
                    <span>4 khung (Lưới 2x2)</span>
                  </button>

                  <button
                    onClick={() => handleLayoutChange('6')}
                    className={`w-full text-left px-3 py-1.5 hover:bg-[#f0f3fa] flex items-center gap-2.5 ${
                      layout === '6' ? 'text-[#2962ff] font-semibold bg-[#e3effd]/50' : ''
                    }`}
                  >
                    <Grid3X3 size={15} />
                    <span>6 khung (Lưới 3x2)</span>
                  </button>

                  <div className="border-t border-[#e0e3eb] my-1.5" />

                  <label className="px-3 py-1 flex items-center justify-between cursor-pointer hover:bg-[#f0f3fa]">
                    <span className="text-gray-700">Đồng bộ con trỏ (Sync)</span>
                    <input
                      type="checkbox"
                      checked={syncCrosshair}
                      onChange={(e) => setSyncCrosshair(e.target.checked)}
                      className="accent-[#2962ff] cursor-pointer"
                    />
                  </label>
                </div>
              )}
            </div>

            {/* TEMPLATE SAVE / LOAD MENU */}
            <div className="relative flex items-center shrink-0">
              <button
                title="Lưu nhanh Template hiện tại (Ctrl+S)"
                onClick={handleQuickSaveCurrentTemplate}
                className="flex items-center gap-1 px-2 py-1 hover:bg-[#f0f3fa] rounded-l font-medium cursor-pointer text-[#131722] shrink-0"
              >
                <Save size={13} className="text-[#2962ff]" />
                <span>{activeTemplateName}</span>
              </button>
              <button
                title="Quản lý danh sách Template biểu đồ"
                onClick={() => {
                  setShowTemplateMenu((v) => !v);
                  setShowSymbolMenu(false);
                  setShowTfDropdown(false);
                  setShowChartTypeMenu(false);
                  setShowIndicatorsMenu(false);
                  setShowLayoutMenu(false);
                }}
                className="px-1 py-1 hover:bg-[#f0f3fa] rounded-r cursor-pointer text-gray-500 shrink-0"
              >
                <ChevronDown size={12} />
              </button>

              {showTemplateMenu && (
                <div className="absolute top-8 right-0 w-64 bg-white border border-[#e0e3eb] rounded-md shadow-xl py-2 z-50 text-xs">
                  <div className="px-3 py-1 text-[10px] font-semibold text-gray-400 tracking-wider">
                    CHART TEMPLATE (TỰ LƯU KHI F5)
                  </div>

                  <button
                    onClick={() => {
                      handleQuickSaveCurrentTemplate();
                      setShowTemplateMenu(false);
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-[#f0f3fa] flex items-center justify-between font-medium text-[#2962ff] cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <Save size={13} /> Lưu đè "{activeTemplateName}"
                    </span>
                    <span className="text-[10px] text-gray-400 font-mono">Ctrl+S</span>
                  </button>

                  <div className="px-3 py-1.5 flex items-center gap-1 border-t border-b border-[#e0e3eb] my-1">
                    <input
                      type="text"
                      value={newTemplateName}
                      onChange={(e) => setNewTemplateName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveAsNewTemplate();
                      }}
                      placeholder="Tên template mới..."
                      className="flex-1 px-2 py-1 text-xs border border-[#e0e3eb] rounded focus:outline-none focus:border-[#2962ff] select-text"
                    />
                    <button
                      onClick={handleSaveAsNewTemplate}
                      className="px-2 py-1 bg-[#2962ff] hover:bg-[#1e53e5] text-white rounded font-semibold cursor-pointer"
                    >
                      Lưu
                    </button>
                  </div>

                  <div className="px-3 py-1 text-[10px] font-semibold text-gray-400 tracking-wider">
                    TEMPLATE ĐÃ LƯU ({savedTemplates.length})
                  </div>

                  {savedTemplates.length === 0 ? (
                    <div className="px-3 py-2 text-[11px] text-gray-400 italic whitespace-normal">
                      Chưa có template đặt tên. Trạng thái hiện tại vẫn tự động khôi phục khi F5.
                    </div>
                  ) : (
                    <div className="max-h-48 overflow-y-auto">
                      {savedTemplates.map((tpl) => {
                        const count = getPaneCount(tpl.data.layout);
                        const tfs = tpl.data.panes
                          .slice(0, count)
                          .map((p) => p.timeframe)
                          .join(' · ');
                        return (
                          <div
                            key={tpl.id}
                            className={`px-3 py-1.5 hover:bg-[#f0f3fa] flex items-center justify-between group ${
                              activeTemplateName === tpl.name ? 'bg-[#e3effd]/50' : ''
                            }`}
                          >
                            <button
                              onClick={() => handleApplyTemplate(tpl)}
                              className="flex-1 text-left cursor-pointer pr-2"
                            >
                              <div className="font-semibold text-[#131722] flex items-center gap-1.5">
                                <FolderOpen size={12} className="text-[#2962ff]" />
                                <span>{tpl.name}</span>
                              </div>
                              <div className="text-[10px] text-gray-500 mt-0.5">
                                {count} khung ({tfs})
                              </div>
                            </button>

                            <button
                              title="Xóa template này"
                              onClick={() => handleDeleteTemplate(tpl.id)}
                              className="p-1 text-gray-400 hover:text-red-600 rounded cursor-pointer"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="h-5 w-[1px] bg-[#e0e3eb] mx-0.5 shrink-0" />

            <button
              title="Tìm kiếm nhanh"
              onClick={() => setShowSymbolMenu((v) => !v)}
              className="p-1.5 hover:bg-[#f0f3fa] rounded text-gray-700 cursor-pointer shrink-0"
            >
              <Search size={15} />
            </button>
            <button
              title="Cài đặt biểu đồ"
              onClick={() => setShowSettingsModal(true)}
              className="p-1.5 hover:bg-[#f0f3fa] rounded text-gray-700 cursor-pointer shrink-0"
            >
              <Settings size={15} />
            </button>
            <button
              title="Chế độ toàn màn hình"
              onClick={handleFullscreen}
              className="p-1.5 hover:bg-[#f0f3fa] rounded text-gray-700 cursor-pointer shrink-0"
            >
              <Maximize2 size={15} />
            </button>
            <button
              title="Chụp ảnh khung đang chọn (PNG)"
              onClick={() => setScreenshotSignal((n) => n + 1)}
              className="p-1.5 hover:bg-[#f0f3fa] rounded text-gray-700 cursor-pointer shrink-0"
            >
              <Camera size={15} />
            </button>
            <button
              title="Ghi chú ý tưởng"
              onClick={() => setActiveTool('text')}
              className="p-1.5 hover:bg-[#f0f3fa] rounded text-gray-700 cursor-pointer shrink-0"
            >
              <Lightbulb size={15} />
            </button>

            <div className="h-5 w-[1px] bg-[#e0e3eb] mx-0.5 shrink-0" />

            {/* NÚT ĐẶT NHANH LONG / SHORT POSITION */}
            <button
              type="button"
              title="Đặt vùng Long Position (Click 1 điểm lên chart — Tự điền Entry / SL / TP)"
              onClick={() => {
                setSelectedShapeId(null);
                setActiveTool((prev) => (prev === 'long' ? 'cursor' : 'long'));
                setShowTradePanel(true);
              }}
              className={`px-2 py-1 rounded text-[11px] font-bold cursor-pointer transition-colors shrink-0 ${
                activeTool === 'long'
                  ? 'bg-[#089981] text-white'
                  : 'bg-emerald-50 text-[#089981] hover:bg-emerald-100 border border-emerald-200'
              }`}
            >
              + Long
            </button>

            <button
              type="button"
              title="Đặt vùng Short Position (Click 1 điểm lên chart — Tự điền Entry / SL / TP)"
              onClick={() => {
                setSelectedShapeId(null);
                setActiveTool((prev) => (prev === 'short' ? 'cursor' : 'short'));
                setShowTradePanel(true);
              }}
              className={`px-2 py-1 rounded text-[11px] font-bold cursor-pointer transition-colors shrink-0 ${
                activeTool === 'short'
                  ? 'bg-[#f23645] text-white'
                  : 'bg-red-50 text-[#f23645] hover:bg-red-100 border border-red-200'
              }`}
            >
              + Short
            </button>

            <div className="flex items-center gap-1.5 ml-1 shrink-0">
              <span
                title={wsConnected ? 'MT5 Live Connected' : 'MT5 Offline'}
                className={`w-2 h-2 rounded-full shrink-0 ${
                  wsConnected ? 'bg-emerald-500 animate-pulse' : 'bg-gray-400'
                }`}
              />
              <button
                type="button"
                onClick={() => {
                  setTradeFeedback(null);
                  setPickingLimitPrice(false);
                  setShowTradePanel((v) => !v);
                }}
                className={`px-3 py-1 rounded-full border font-semibold text-xs cursor-pointer transition-colors shrink-0 ${
                  showTradePanel
                    ? 'bg-[#131722] text-white border-[#131722]'
                    : 'border-[#e0e3eb] hover:bg-[#f0f3fa] text-[#131722]'
                }`}
              >
                Trade
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* FLOATING TRADE PANEL (TỰ ĐIỀN / GÕ TAY ID MT5 + ĐỒNG BỘ LONG/SHORT + BUY / SELL) */}
      {showTradePanel && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="fixed top-[46px] right-3 z-40 w-80 bg-white border border-[#e0e3eb] rounded-xl shadow-2xl p-3.5 text-xs text-[#131722] space-y-3"
        >
          <div className="flex items-center justify-between border-b border-[#e0e3eb] pb-2">
            <div>
              <div className="font-bold text-sm">{activePane.symbol}</div>
              <div className="text-[11px] text-gray-500">
                Khung {activePane.timeframe} · {wsConnected ? 'MT5 Online' : 'MT5 Offline'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setPickingLimitPrice(false);
                setShowTradePanel(false);
              }}
              className="p-1 rounded hover:bg-[#f0f3fa] text-gray-500 cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>

          {/* Khối nhập / tự nhận ID MT5 + nút Kết nối */}
          <div className="bg-[#f8f9fd] border border-[#e0e3eb] rounded-lg p-2.5 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-[#131722]">Tài khoản MT5</span>
              {detectedMt5Login && normalizedTypedLogin !== detectedMt5Login ? (
                <button
                  type="button"
                  onClick={() => {
                    setMt5LoginInput(detectedMt5Login);
                    setTradeFeedback(null);
                  }}
                  className="text-[10px] text-[#2962ff] hover:underline font-semibold cursor-pointer"
                >
                  Lấy ID MT5 (#{detectedMt5Login})
                </button>
              ) : (
                <span className="text-[10px] text-gray-500">
                  {detectedMt5Server ||
                    (detectedMt5Login ? `EA #${detectedMt5Login}` : 'Tự nhận hoặc gõ tay')}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                inputMode="numeric"
                value={mt5LoginInput}
                onChange={(e) => {
                  setMt5LoginInput(e.target.value);
                  setTradeFeedback(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConnectMt5Account();
                }}
                placeholder="ID tự điền hoặc gõ tay..."
                className={`flex-1 min-w-0 px-2.5 py-1.5 border rounded-lg font-mono text-xs bg-white focus:outline-none select-text ${
                  isTradeReady
                    ? 'border-emerald-500'
                    : mt5ConnectStatus.type === 'error'
                    ? 'border-red-400'
                    : 'border-[#d1d4dc] focus:border-[#2962ff]'
                }`}
              />

              <button
                type="button"
                disabled={isConnectingMt5}
                onClick={handleConnectMt5Account}
                className={`px-3 py-1.5 rounded-lg font-semibold text-xs cursor-pointer shrink-0 transition-colors ${
                  isTradeReady
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-[#2962ff] hover:bg-[#1e53e5] text-white'
                }`}
              >
                {isConnectingMt5
                  ? 'Đang nối...'
                  : isTradeReady
                  ? 'Đã kết nối ✓'
                  : 'Kết nối'}
              </button>
            </div>

            <div
              className={`px-2 py-1.5 rounded-md text-[11px] font-medium flex items-center gap-1.5 ${
                mt5ConnectStatus.type === 'connected'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : mt5ConnectStatus.type === 'error'
                  ? 'bg-red-50 text-red-700 border border-red-200'
                  : 'bg-gray-100 text-gray-600'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  mt5ConnectStatus.type === 'connected'
                    ? 'bg-emerald-500'
                    : mt5ConnectStatus.type === 'error'
                    ? 'bg-red-500'
                    : 'bg-gray-400'
                }`}
              />
              <span>{mt5ConnectStatus.text}</span>
            </div>
          </div>

          {/* Đồng bộ trực tiếp từ công cụ Long / Short Position đang chọn trên biểu đồ */}
          {activePositionTool && (
            <div className="bg-[#f0f7ff] border border-[#b7d4fa] rounded-lg px-2.5 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-[#2962ff]">
                  Đang gắn {activePositionTool.label} (RR 1:{activePositionTool.rr})
                </div>
                <div className="text-[10px] font-mono text-gray-600 truncate mt-0.5">
                  In: {activePositionTool.entry} · SL: {activePositionTool.sl} · TP:{' '}
                  {activePositionTool.tp}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => applyPositionToolToTrade(activePositionTool, true)}
                  className="px-2 py-1 rounded bg-[#2962ff] hover:bg-[#1e53e5] text-white font-semibold text-[10px] cursor-pointer"
                >
                  Nạp lại
                </button>
                <button
                  type="button"
                  title="Bỏ gắn vùng trên chart"
                  onClick={() => setSelectedShapeId(null)}
                  className="p-1 rounded hover:bg-[#dceafb] text-gray-500 cursor-pointer"
                >
                  <X size={12} />
                </button>
              </div>
            </div>
          )}

          {/* Market / Limit */}
          <div className="grid grid-cols-2 gap-1 bg-[#f0f3fa] p-1 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setPickingLimitPrice(false);
                setOrderExecution('MARKET');
              }}
              className={`py-1.5 rounded-md font-semibold cursor-pointer ${
                orderExecution === 'MARKET'
                  ? 'bg-white text-[#131722] shadow-xs'
                  : 'text-gray-600 hover:text-[#131722]'
              }`}
            >
              Tức thì (Market)
            </button>
            <button
              type="button"
              onClick={() => {
                setOrderExecution('LIMIT');
                if (!limitPrice) {
                  handleFillCurrentPriceToLimit();
                }
              }}
              className={`py-1.5 rounded-md font-semibold cursor-pointer ${
                orderExecution === 'LIMIT'
                  ? 'bg-white text-[#2962ff] shadow-xs'
                  : 'text-gray-600 hover:text-[#131722]'
              }`}
            >
              Chờ khớp (Limit)
            </button>
          </div>

          {/* Lot, Limit Price, SL, TP */}
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-[11px] text-gray-500 font-medium">Khối lượng (Lot)</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={orderLot}
                onChange={(e) => setOrderLot(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-[#d1d4dc] rounded-lg font-mono focus:outline-none focus:border-[#2962ff] select-text"
              />
            </label>

            {orderExecution === 'LIMIT' ? (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] text-gray-500 font-medium">Giá Limit</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleFillCurrentPriceToLimit}
                      className="text-[10px] text-[#2962ff] hover:underline font-semibold cursor-pointer"
                    >
                      Lấy giá
                    </button>
                    <button
                      type="button"
                      onClick={() => setPickingLimitPrice((v) => !v)}
                      className={`text-[10px] font-semibold cursor-pointer ${
                        pickingLimitPrice
                          ? 'text-emerald-600 underline'
                          : 'text-gray-600 hover:underline'
                      }`}
                    >
                      {pickingLimitPrice ? 'Đang chọn...' : 'Chart'}
                    </button>
                  </div>
                </div>
                <input
                  type="number"
                  step="0.01"
                  value={limitPrice}
                  onChange={(e) => setLimitPrice(e.target.value)}
                  placeholder="Nhập giá..."
                  className="w-full px-2.5 py-1.5 border border-[#2962ff] rounded-lg font-mono focus:outline-none select-text"
                />
              </div>
            ) : (
              <div className="space-y-1">
                <span className="text-[11px] text-gray-500 font-medium">Khớp lệnh</span>
                <div className="px-2.5 py-1.5 bg-[#f8f9fd] border border-[#e0e3eb] rounded-lg text-gray-600 font-medium">
                  Giá thị trường
                </div>
              </div>
            )}

            <label className="space-y-1">
              <span className="text-[11px] text-gray-500 font-medium">Stop Loss (SL)</span>
              <input
                type="number"
                step="0.01"
                value={stopLossPrice}
                onChange={(e) => setStopLossPrice(e.target.value)}
                placeholder="Tùy chọn"
                className="w-full px-2.5 py-1.5 border border-[#d1d4dc] rounded-lg font-mono focus:outline-none focus:border-[#2962ff] select-text"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] text-gray-500 font-medium">Take Profit (TP)</span>
              <input
                type="number"
                step="0.01"
                value={takeProfitPrice}
                onChange={(e) => setTakeProfitPrice(e.target.value)}
                placeholder="Tùy chọn"
                className="w-full px-2.5 py-1.5 border border-[#d1d4dc] rounded-lg font-mono focus:outline-none focus:border-[#2962ff] select-text"
              />
            </label>
          </div>

          {/* Buy / Sell Buttons */}
          {orderExecution === 'MARKET' ? (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={
                  isSubmittingOrder ||
                  !isTradeReady ||
                  activePositionTool?.side === 'BUY'
                }
                onClick={() => handleSubmitOrder('SELL', 'MARKET')}
                className="py-2 rounded-lg bg-[#f23645] hover:bg-[#d92b3a] disabled:opacity-35 disabled:cursor-not-allowed text-white font-bold cursor-pointer"
              >
                Sell Market
              </button>
              <button
                type="button"
                disabled={
                  isSubmittingOrder ||
                  !isTradeReady ||
                  activePositionTool?.side === 'SELL'
                }
                onClick={() => handleSubmitOrder('BUY', 'MARKET')}
                className="py-2 rounded-lg bg-[#089981] hover:bg-[#077f6b] disabled:opacity-35 disabled:cursor-not-allowed text-white font-bold cursor-pointer"
              >
                Buy Market
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={
                  isSubmittingOrder ||
                  !isTradeReady ||
                  activePositionTool?.side === 'BUY'
                }
                onClick={() => handleSubmitOrder('SELL', 'LIMIT')}
                className="py-2 rounded-lg bg-[#f23645] hover:bg-[#d92b3a] disabled:opacity-35 disabled:cursor-not-allowed text-white font-bold cursor-pointer"
              >
                Sell Limit
              </button>
              <button
                type="button"
                disabled={
                  isSubmittingOrder ||
                  !isTradeReady ||
                  activePositionTool?.side === 'SELL'
                }
                onClick={() => handleSubmitOrder('BUY', 'LIMIT')}
                className="py-2 rounded-lg bg-[#089981] hover:bg-[#077f6b] disabled:opacity-35 disabled:cursor-not-allowed text-white font-bold cursor-pointer"
              >
                Buy Limit
              </button>
            </div>
          )}

          {tradeFeedback && (
            <div
              className={`px-2.5 py-2 rounded-lg text-[11px] font-medium ${
                tradeFeedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-red-50 text-red-700 border border-red-200'
              }`}
            >
              {tradeFeedback.text}
            </div>
          )}
        </div>
      )}

      {/* BODY: LEFT TOOLBAR + MULTI-PANE GRID + PINE EDITOR */}
      <div className="flex flex-1 overflow-hidden">
        {/* LEFT TOOLBAR */}
        <aside className="w-12 border-r border-[#e0e3eb] flex flex-col items-center py-2 gap-1.5 overflow-y-auto shrink-0">
          {drawingTools.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                title={tool.title}
                onClick={() => {
                  setActiveTool(tool.id);
                  if (tool.id !== 'cursor') setSelectedShapeId(null);
                }}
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
            onClick={() => setMagnetEnabled((v) => !v)}
            className={`p-2 rounded hover:bg-[#f0f3fa] cursor-pointer ${
              magnetEnabled ? 'text-[#2962ff] bg-[#e3effd]' : 'text-[#131722]'
            }`}
          >
            <Magnet size={17} strokeWidth={1.75} />
          </button>

          <button
            title={drawingsVisible ? 'Ẩn tất cả hình vẽ' : 'Hiện tất cả hình vẽ'}
            onClick={() => setDrawingsVisible((v) => !v)}
            className={`p-2 rounded hover:bg-[#f0f3fa] cursor-pointer ${
              !drawingsVisible ? 'text-[#2962ff] bg-[#e3effd]' : 'text-[#131722]'
            }`}
          >
            {drawingsVisible ? <Eye size={17} strokeWidth={1.75} /> : <EyeOff size={17} strokeWidth={1.75} />}
          </button>

          <button
            title="Hoàn tác hình vừa vẽ (Ctrl+Z)"
            onClick={handleUndoDrawing}
            className="p-2 rounded hover:bg-[#f0f3fa] text-[#131722] cursor-pointer"
          >
            <Undo2 size={17} strokeWidth={1.75} />
          </button>

          {/* NÚT THÙNG RÁC THÔNG MINH */}
          <div className="relative mt-auto">
            <button
              title={
                selectedShapeId
                  ? 'Xóa hình vẽ đang chọn (hoặc mở tùy chọn xóa)'
                  : 'Tùy chọn xóa hình vẽ'
              }
              onClick={() => {
                if (selectedShapeId) {
                  handleDeleteShapeForSymbol(activePane.symbol, selectedShapeId);
                } else {
                  setShowTrashMenu((v) => !v);
                }
              }}
              className={`p-2 rounded hover:bg-[#f0f3fa] cursor-pointer ${
                selectedShapeId ? 'text-red-600 bg-red-50' : 'text-[#131722]'
              }`}
            >
              <Trash2 size={17} strokeWidth={1.75} />
            </button>

            {showTrashMenu && (
              <div className="fixed left-13 bottom-9 w-52 bg-white border border-[#e0e3eb] rounded-md shadow-xl py-1 z-50 text-xs">
                <button
                  disabled={!selectedShapeId}
                  onClick={() => {
                    if (selectedShapeId) {
                      handleDeleteShapeForSymbol(activePane.symbol, selectedShapeId);
                    }
                    setShowTrashMenu(false);
                  }}
                  className={`w-full text-left px-3 py-1.5 flex items-center justify-between ${
                    selectedShapeId
                      ? 'hover:bg-red-50 text-red-600 font-medium cursor-pointer'
                      : 'text-gray-400 cursor-not-allowed'
                  }`}
                >
                  <span>Xóa hình đang chọn</span>
                  <span className="text-[10px] font-mono">Del</span>
                </button>

                <button
                  disabled={currentShapesCount === 0}
                  onClick={handleClearDrawings}
                  className={`w-full text-left px-3 py-1.5 flex items-center justify-between ${
                    currentShapesCount > 0
                      ? 'hover:bg-red-50 text-red-600 font-medium cursor-pointer'
                      : 'text-gray-400 cursor-not-allowed'
                  }`}
                >
                  <span>Xóa tất cả ({currentShapesCount})</span>
                </button>
              </div>
            )}
          </div>
        </aside>

        {/* CENTER COLUMN: CHART GRID + PINE EDITOR PANEL */}
        <div className="flex flex-col flex-1 h-full overflow-hidden">
          <main className="flex-1 overflow-hidden bg-[#f0f3fa]">
            {maximizedPaneIndex !== null ? (
              <div className="w-full h-full">
                {[0, 1, 2, 3, 4, 5].map((idx) => renderPane(idx, false))}
              </div>
            ) : (
              <>
                {layout === '1' && renderPane(0, false)}

                {layout === '2v' && (
                  <div className="grid grid-cols-2 w-full h-full">
                    {[0, 1].map((idx) => renderPane(idx, true))}
                  </div>
                )}

                {layout === '2h' && (
                  <div className="grid grid-rows-2 w-full h-full">
                    {[0, 1].map((idx) => renderPane(idx, true))}
                  </div>
                )}

                {layout === '3r' && (
                  <div className="grid grid-cols-2 grid-rows-2 w-full h-full">
                    <div className="row-span-2 w-full h-full">{renderPane(0, true)}</div>
                    {[1, 2].map((idx) => renderPane(idx, true))}
                  </div>
                )}

                {layout === '4' && (
                  <div className="grid grid-cols-2 grid-rows-2 w-full h-full">
                    {[0, 1, 2, 3].map((idx) => renderPane(idx, true))}
                  </div>
                )}

                {layout === '6' && (
                  <div className="grid grid-cols-3 grid-rows-2 w-full h-full">
                    {[0, 1, 2, 3, 4, 5].map((idx) => renderPane(idx, true))}
                  </div>
                )}
              </>
            )}
          </main>

          {/* PINE EDITOR MINI PANEL Ở ĐÁY BIỂU ĐỒ */}
          {showPineEditor && (
            <section className="h-56 border-t border-[#e0e3eb] bg-[#1e222d] text-gray-100 flex flex-col shrink-0 z-20">
              <div className="h-8 px-3 border-b border-[#2a2e39] flex items-center justify-between text-xs">
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-white flex items-center gap-1.5">
                    <Code2 size={14} className="text-[#2962ff]" /> Pine Editor
                  </span>
                  <div className="flex items-center gap-1">
                    {PINE_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.name}
                        onClick={() => {
                          setPineCode(tpl.code);
                          setPineError(null);
                        }}
                        className="px-2 py-0.5 rounded bg-[#2a2e39] hover:bg-[#363a45] text-[11px] text-gray-300 cursor-pointer"
                      >
                        {tpl.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleAddPineToChart()}
                    className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#2962ff] hover:bg-[#1e53e5] text-white font-semibold cursor-pointer"
                  >
                    <Play size={12} /> Add to chart
                  </button>
                  <button
                    title="Đóng Pine Editor"
                    onClick={() => setShowPineEditor(false)}
                    className="p-1 hover:bg-[#2a2e39] rounded text-gray-400 hover:text-white cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>

              <textarea
                value={pineCode}
                onChange={(e) => setPineCode(e.target.value)}
                spellCheck={false}
                placeholder="// Viết mã Pine Script v5 tại đây (hỗ trợ ta.ema, ta.sma, ta.wma, ta.rma, ta.rsi, ta.stdev, ta.highest, ta.lowest, plot...)"
                className="flex-1 w-full bg-[#131722] text-emerald-300 font-mono text-xs p-3 resize-none focus:outline-none select-text"
              />

              {pineError && (
                <div className="px-3 py-1 bg-red-950/90 text-red-300 text-[11px] font-mono border-t border-red-800">
                  Lỗi biên dịch: {pineError}
                </div>
              )}
            </section>
          )}
        </div>
      </div>

      {/* BOTTOM STATUS BAR */}
      <footer className="h-7 border-t border-[#e0e3eb] flex items-center justify-between px-3 text-xs text-gray-600 shrink-0 bg-white">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-3">
            {['1D', '5D', '1M', '3M', '6M', 'YTD', '1Y', 'All'].map((range) => (
              <button key={range} className="hover:text-[#2962ff] font-medium">
                {range}
              </button>
            ))}
          </div>

          <div className="h-3.5 w-[1px] bg-[#e0e3eb]" />

          <button
            onClick={() => setShowPineEditor((v) => !v)}
            className={`flex items-center gap-1 font-semibold cursor-pointer ${
              showPineEditor ? 'text-[#2962ff]' : 'text-gray-700 hover:text-[#2962ff]'
            }`}
          >
            <Code2 size={13} />
            <span>Pine Editor</span>
          </button>
        </div>

        <div className="font-mono">{chartSettings.dataModification.timezone}</div>
      </footer>

      {/* CHART SETTINGS MODAL */}
      <ChartSettingsModal
        isOpen={showSettingsModal}
        value={chartSettings}
        onClose={() => setShowSettingsModal(false)}
        onApply={setChartSettings}
      />
    </div>
  );
}