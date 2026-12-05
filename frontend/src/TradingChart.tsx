import { useEffect, useState } from 'react';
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
  PanelLeft,
} from 'lucide-react';
import { type DrawingTool } from './DrawingPrimitive';
import ChartPane, { SECOND_TFS } from './ChartPane';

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

type LayoutType = '1' | '2v' | '2h' | '3r' | '4';

interface PaneConfig {
  id: string;
  symbol: string;
  timeframe: string;
}

export default function TradingChart() {
  const [layout, setLayout] = useState<LayoutType>('1');
  const [showLayoutMenu, setShowLayoutMenu] = useState(false);
  const [syncCrosshair, setSyncCrosshair] = useState(true);
  const [syncedTime, setSyncedTime] = useState<number | null>(null);

  // Cấu hình 4 pane độc lập (mặc định: 15m, 1m, 1h, 5s)
  const [panes, setPanes] = useState<PaneConfig[]>([
    { id: 'pane-1', symbol: 'XAUUSD', timeframe: '15m' },
    { id: 'pane-2', symbol: 'XAUUSD', timeframe: '1m' },
    { id: 'pane-3', symbol: 'XAUUSD', timeframe: '1h' },
    { id: 'pane-4', symbol: 'XAUUSD', timeframe: '5s' },
  ]);
  const [activePaneIndex, setActivePaneIndex] = useState<number>(0);

  const [chartType, setChartType] = useState<'candles' | 'hollow' | 'line'>('candles');
  const [showSymbolMenu, setShowSymbolMenu] = useState(false);
  const [showTfDropdown, setShowTfDropdown] = useState(false);
  const [showChartTypeMenu, setShowChartTypeMenu] = useState(false);

  const [activeTool, setActiveTool] = useState<DrawingTool>('cursor');
  const [magnetEnabled, setMagnetEnabled] = useState(false);
  const [drawingsVisible, setDrawingsVisible] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);

  // Signals truyền xuống pane đang active
  const [undoSignal, setUndoSignal] = useState(0);
  const [clearSignal, setClearSignal] = useState(0);
  const [screenshotSignal, setScreenshotSignal] = useState(0);
  const [replayTriggerSignal, setReplayTriggerSignal] = useState(0);

  const activePane = panes[activePaneIndex] || panes[0];

  const handleLayoutChange = (nextLayout: LayoutType) => {
    setLayout(nextLayout);
    setShowLayoutMenu(false);
    const maxCount =
      nextLayout === '1' ? 1 : nextLayout === '2v' || nextLayout === '2h' ? 2 : nextLayout === '3r' ? 3 : 4;
    if (activePaneIndex >= maxCount) {
      setActivePaneIndex(0);
    }
  };

  const handleTimeframeChange = (tf: string) => {
    setPanes((prev) =>
      prev.map((p, idx) => (idx === activePaneIndex ? { ...p, timeframe: tf } : p))
    );
    setShowTfDropdown(false);
  };

  const handleSymbolChange = (sym: string) => {
    // Đổi symbol cho toàn bộ các pane đang mở để phân tích đa khung cùng 1 cặp tiền
    setPanes((prev) => prev.map((p) => ({ ...p, symbol: sym })));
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
      if (e.key === 'Escape') {
        setActiveTool('cursor');
        setShowSymbolMenu(false);
        setShowTfDropdown(false);
        setShowChartTypeMenu(false);
        setShowLayoutMenu(false);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        setUndoSignal((n) => n + 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const drawingTools = [
    { id: 'cursor' as DrawingTool, icon: Crosshair, title: 'Con trỏ' },
    { id: 'trendline' as DrawingTool, icon: Slash, title: 'Đường xu hướng (Trend Line)' },
    { id: 'ray' as DrawingTool, icon: TrendingUp, title: 'Tia phóng thẳng (Ray)' },
    { id: 'arrow' as DrawingTool, icon: MoveUpRight, title: 'Mũi tên (Arrow)' },
    { id: 'hline' as DrawingTool, icon: Minus, title: 'Đường ngang (SNR)' },
    { id: 'vline' as DrawingTool, icon: SeparatorVertical, title: 'Đường dọc (Mốc phiên)' },
    { id: 'box' as DrawingTool, icon: Square, title: 'Vùng chữ nhật (Order Block / FVG)' },
    { id: 'fib' as DrawingTool, icon: AlignJustify, title: 'Fibonacci Retracement' },
    { id: 'long' as DrawingTool, icon: ArrowUpRight, title: 'Long Position (Tính RR)' },
    { id: 'short' as DrawingTool, icon: ArrowDownRight, title: 'Short Position (Tính RR)' },
    { id: 'text' as DrawingTool, icon: Type, title: 'Ghi chú chữ (Text)' },
    { id: 'ruler' as DrawingTool, icon: Ruler, title: 'Thước đo giá & thời gian' },
  ];

  const renderLayoutIcon = () => {
    if (layout === '2v') return <Columns2 size={15} />;
    if (layout === '2h') return <Rows2 size={15} />;
    if (layout === '3r') return <PanelLeft size={15} />;
    if (layout === '4') return <LayoutGrid size={15} />;
    return <Square size={15} />;
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-white text-[#131722] select-none overflow-hidden">
      {/* TOP NAVBAR GIỐNG TRADINGVIEW */}
      <header className="h-[38px] border-b border-[#e0e3eb] flex items-center px-2 gap-1 text-[13px] bg-white z-30">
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
            className="w-6 h-6 rounded-full border border-[#e0e3eb] flex items-center justify-center hover:bg-[#f0f3fa] text-gray-600 ml-0.5 cursor-pointer"
          >
            <Plus size={13} />
          </button>
        </div>

        <div className="h-5 w-[1px] bg-[#e0e3eb] mx-1" />

        {/* Timeframes Strip + Dropdown (Áp dụng cho khung đang chọn) */}
        <div className="relative flex items-center gap-0.5">
          {PINNED_TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              onClick={() => handleTimeframeChange(tf)}
              className={`px-1.5 py-1 rounded text-[13px] font-medium transition-colors cursor-pointer ${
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
                        activePane.timeframe === item ? 'text-[#2962ff] font-semibold bg-[#e3effd]/60' : ''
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

        {/* Chart Style Selector */}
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

        <div className="h-5 w-[1px] bg-[#e0e3eb] mx-1" />

        {/* Indicators */}
        <button className="flex items-center gap-1 px-2 py-1 hover:bg-[#f0f3fa] rounded cursor-pointer">
          <SlidersHorizontal size={15} />
          <span>Indicators</span>
          <ChevronDown size={12} className="text-gray-500" />
        </button>

        {/* Alert */}
        <button
          onClick={() => setActiveTool('hline')}
          className="flex items-center gap-1 px-2 py-1 hover:bg-[#f0f3fa] rounded cursor-pointer"
        >
          <AlarmClock size={15} />
          <span>Alert</span>
        </button>

        {/* Replay */}
        <button
          onClick={() => setReplayTriggerSignal((n) => n + 1)}
          className="flex items-center gap-1 px-2 py-1 hover:bg-[#f0f3fa] rounded cursor-pointer text-[#131722]"
        >
          <Rewind size={15} />
          <span>Replay</span>
        </button>

        <div className="h-5 w-[1px] bg-[#e0e3eb] mx-1" />

        {/* Undo / Redo */}
        <button
          title="Hoàn tác (Ctrl+Z)"
          onClick={() => setUndoSignal((n) => n + 1)}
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
          {activeTool !== 'cursor' && (
            <span className="text-[11px] text-[#2962ff] bg-[#e3effd] px-2 py-0.5 rounded">
              Click vẽ · ESC hủy
            </span>
          )}

          {/* MULTI-LAYOUT SELECTOR (ĐA KHUNG THỜI GIAN) */}
          <div className="relative">
            <button
              title="Chọn bố cục đa khung thời gian (Multi-Timeframe)"
              onClick={() => setShowLayoutMenu((v) => !v)}
              className={`flex items-center gap-1 p-1.5 rounded cursor-pointer ${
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

          <button className="flex items-center gap-1 px-2 py-1 hover:bg-[#f0f3fa] rounded font-medium cursor-pointer">
            <span>isan</span>
            <ChevronDown size={12} className="text-gray-500" />
          </button>

          <div className="h-5 w-[1px] bg-[#e0e3eb] mx-0.5" />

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
            title="Chụp ảnh khung đang chọn (PNG)"
            onClick={() => setScreenshotSignal((n) => n + 1)}
            className="p-1.5 hover:bg-[#f0f3fa] rounded text-gray-700 cursor-pointer"
          >
            <Camera size={15} />
          </button>
          <button
            title="Ghi chú ý tưởng"
            onClick={() => setActiveTool('text')}
            className="p-1.5 hover:bg-[#f0f3fa] rounded text-gray-700 cursor-pointer"
          >
            <Lightbulb size={15} />
          </button>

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

      {/* BODY: LEFT TOOLBAR + MULTI-PANE GRID */}
      <div className="flex flex-1 overflow-hidden">
        {/* LEFT TOOLBAR */}
        <aside className="w-12 border-r border-[#e0e3eb] flex flex-col items-center py-2 gap-1.5 overflow-y-auto shrink-0">
          {drawingTools.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                title={tool.title}
                onClick={() => setActiveTool(tool.id)}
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
            onClick={() => setUndoSignal((n) => n + 1)}
            className="p-2 rounded hover:bg-[#f0f3fa] text-[#131722] cursor-pointer"
          >
            <Undo2 size={17} strokeWidth={1.75} />
          </button>

          <div className="mt-auto">
            <button
              title="Xóa hình vẽ trên khung đang chọn"
              onClick={() => setClearSignal((n) => n + 1)}
              className="p-2 rounded hover:bg-[#f0f3fa] text-[#131722] cursor-pointer"
            >
              <Trash2 size={17} strokeWidth={1.75} />
            </button>
          </div>
        </aside>

        {/* MULTI-CHART GRID AREA */}
        <main className="flex-1 h-full overflow-hidden bg-[#f0f3fa]">
          {layout === '1' && (
            <ChartPane
              paneId={panes[0].id}
              symbol={panes[0].symbol}
              timeframe={panes[0].timeframe}
              chartType={chartType}
              isActive={true}
              showBorder={false}
              activeTool={activeTool}
              magnetEnabled={magnetEnabled}
              drawingsVisible={drawingsVisible}
              syncCrosshair={false}
              syncedTime={null}
              undoSignal={undoSignal}
              clearSignal={clearSignal}
              screenshotSignal={screenshotSignal}
              replayTriggerSignal={replayTriggerSignal}
              onSelectPane={() => setActivePaneIndex(0)}
              onToolUsed={() => setActiveTool('cursor')}
              onCrosshairTimeChange={setSyncedTime}
              onWsStatusChange={setWsConnected}
            />
          )}

          {layout === '2v' && (
            <div className="grid grid-cols-2 w-full h-full">
              {[0, 1].map((idx) => (
                <ChartPane
                  key={panes[idx].id}
                  paneId={panes[idx].id}
                  symbol={panes[idx].symbol}
                  timeframe={panes[idx].timeframe}
                  chartType={chartType}
                  isActive={activePaneIndex === idx}
                  showBorder={true}
                  activeTool={activeTool}
                  magnetEnabled={magnetEnabled}
                  drawingsVisible={drawingsVisible}
                  syncCrosshair={syncCrosshair}
                  syncedTime={syncedTime}
                  undoSignal={undoSignal}
                  clearSignal={clearSignal}
                  screenshotSignal={screenshotSignal}
                  replayTriggerSignal={replayTriggerSignal}
                  onSelectPane={() => setActivePaneIndex(idx)}
                  onToolUsed={() => setActiveTool('cursor')}
                  onCrosshairTimeChange={setSyncedTime}
                  onWsStatusChange={idx === 0 ? setWsConnected : undefined}
                />
              ))}
            </div>
          )}

          {layout === '2h' && (
            <div className="grid grid-rows-2 w-full h-full">
              {[0, 1].map((idx) => (
                <ChartPane
                  key={panes[idx].id}
                  paneId={panes[idx].id}
                  symbol={panes[idx].symbol}
                  timeframe={panes[idx].timeframe}
                  chartType={chartType}
                  isActive={activePaneIndex === idx}
                  showBorder={true}
                  activeTool={activeTool}
                  magnetEnabled={magnetEnabled}
                  drawingsVisible={drawingsVisible}
                  syncCrosshair={syncCrosshair}
                  syncedTime={syncedTime}
                  undoSignal={undoSignal}
                  clearSignal={clearSignal}
                  screenshotSignal={screenshotSignal}
                  replayTriggerSignal={replayTriggerSignal}
                  onSelectPane={() => setActivePaneIndex(idx)}
                  onToolUsed={() => setActiveTool('cursor')}
                  onCrosshairTimeChange={setSyncedTime}
                  onWsStatusChange={idx === 0 ? setWsConnected : undefined}
                />
              ))}
            </div>
          )}

          {layout === '3r' && (
            <div className="grid grid-cols-2 grid-rows-2 w-full h-full">
              {/* Khung lớn bên trái chiếm 2 hàng */}
              <div className="row-span-2 w-full h-full">
                <ChartPane
                  paneId={panes[0].id}
                  symbol={panes[0].symbol}
                  timeframe={panes[0].timeframe}
                  chartType={chartType}
                  isActive={activePaneIndex === 0}
                  showBorder={true}
                  activeTool={activeTool}
                  magnetEnabled={magnetEnabled}
                  drawingsVisible={drawingsVisible}
                  syncCrosshair={syncCrosshair}
                  syncedTime={syncedTime}
                  undoSignal={undoSignal}
                  clearSignal={clearSignal}
                  screenshotSignal={screenshotSignal}
                  replayTriggerSignal={replayTriggerSignal}
                  onSelectPane={() => setActivePaneIndex(0)}
                  onToolUsed={() => setActiveTool('cursor')}
                  onCrosshairTimeChange={setSyncedTime}
                  onWsStatusChange={setWsConnected}
                />
              </div>
              {/* 2 khung nhỏ bên phải */}
              {[1, 2].map((idx) => (
                <ChartPane
                  key={panes[idx].id}
                  paneId={panes[idx].id}
                  symbol={panes[idx].symbol}
                  timeframe={panes[idx].timeframe}
                  chartType={chartType}
                  isActive={activePaneIndex === idx}
                  showBorder={true}
                  activeTool={activeTool}
                  magnetEnabled={magnetEnabled}
                  drawingsVisible={drawingsVisible}
                  syncCrosshair={syncCrosshair}
                  syncedTime={syncedTime}
                  undoSignal={undoSignal}
                  clearSignal={clearSignal}
                  screenshotSignal={screenshotSignal}
                  replayTriggerSignal={replayTriggerSignal}
                  onSelectPane={() => setActivePaneIndex(idx)}
                  onToolUsed={() => setActiveTool('cursor')}
                  onCrosshairTimeChange={setSyncedTime}
                />
              ))}
            </div>
          )}

          {layout === '4' && (
            <div className="grid grid-cols-2 grid-rows-2 w-full h-full">
              {[0, 1, 2, 3].map((idx) => (
                <ChartPane
                  key={panes[idx].id}
                  paneId={panes[idx].id}
                  symbol={panes[idx].symbol}
                  timeframe={panes[idx].timeframe}
                  chartType={chartType}
                  isActive={activePaneIndex === idx}
                  showBorder={true}
                  activeTool={activeTool}
                  magnetEnabled={magnetEnabled}
                  drawingsVisible={drawingsVisible}
                  syncCrosshair={syncCrosshair}
                  syncedTime={syncedTime}
                  undoSignal={undoSignal}
                  clearSignal={clearSignal}
                  screenshotSignal={screenshotSignal}
                  replayTriggerSignal={replayTriggerSignal}
                  onSelectPane={() => setActivePaneIndex(idx)}
                  onToolUsed={() => setActiveTool('cursor')}
                  onCrosshairTimeChange={setSyncedTime}
                  onWsStatusChange={idx === 0 ? setWsConnected : undefined}
                />
              ))}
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