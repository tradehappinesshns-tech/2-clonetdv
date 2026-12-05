import { type CandlestickData, type Time } from 'lightweight-charts';

export interface CompiledPlot {
  title: string;
  color: string;
  lineWidth: number;
  data: { time: Time; value: number }[];
}

export interface CompiledPineResult {
  name: string;
  plots: CompiledPlot[];
  error?: string;
}

const COLOR_MAP: Record<string, string> = {
  'color.red': '#f23645',
  'color.green': '#089981',
  'color.blue': '#2962ff',
  'color.orange': '#ff9800',
  'color.yellow': '#fdd835',
  'color.purple': '#9c27b0',
  'color.aqua': '#00bcd4',
  'color.white': '#ffffff',
  'color.black': '#131722',
  'color.gray': '#787b86',
  'color.lime': '#00e676',
};

function resolveColor(raw?: string, fallback = '#2962ff'): string {
  if (!raw) return fallback;
  const clean = raw.trim().replace(/['"]/g, '');
  if (COLOR_MAP[clean]) return COLOR_MAP[clean];
  if (clean.startsWith('#')) return clean;
  return fallback;
}

// Các hàm tính toán chuẩn Pine Script (ta.*)
function calcSMA(src: number[], len: number): (number | null)[] {
  const out: (number | null)[] = new Array(src.length).fill(null);
  if (len <= 0) return out;
  let sum = 0;
  for (let i = 0; i < src.length; i++) {
    sum += src[i];
    if (i >= len) sum -= src[i - len];
    if (i >= len - 1) out[i] = sum / len;
  }
  return out;
}

function calcEMA(src: number[], len: number): (number | null)[] {
  const out: (number | null)[] = new Array(src.length).fill(null);
  if (len <= 0 || src.length === 0) return out;
  const k = 2 / (len + 1);
  let ema = src[0];
  out[0] = ema;
  for (let i = 1; i < src.length; i++) {
    ema = src[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

function calcWMA(src: number[], len: number): (number | null)[] {
  const out: (number | null)[] = new Array(src.length).fill(null);
  if (len <= 0) return out;
  const weightSum = (len * (len + 1)) / 2;
  for (let i = len - 1; i < src.length; i++) {
    let sum = 0;
    for (let j = 0; j < len; j++) {
      sum += src[i - j] * (len - j);
    }
    out[i] = sum / weightSum;
  }
  return out;
}

function calcRMA(src: number[], len: number): (number | null)[] {
  const out: (number | null)[] = new Array(src.length).fill(null);
  if (len <= 0 || src.length === 0) return out;
  const alpha = 1 / len;
  let rma = src[0];
  out[0] = rma;
  for (let i = 1; i < src.length; i++) {
    rma = alpha * src[i] + (1 - alpha) * rma;
    out[i] = rma;
  }
  return out;
}

function calcStdev(src: number[], len: number): (number | null)[] {
  const out: (number | null)[] = new Array(src.length).fill(null);
  const sma = calcSMA(src, len);
  for (let i = len - 1; i < src.length; i++) {
    const mean = sma[i]!;
    let variance = 0;
    for (let j = 0; j < len; j++) {
      const diff = src[i - j] - mean;
      variance += diff * diff;
    }
    out[i] = Math.sqrt(variance / len);
  }
  return out;
}

function calcHighest(src: number[], len: number): (number | null)[] {
  const out: (number | null)[] = new Array(src.length).fill(null);
  for (let i = len - 1; i < src.length; i++) {
    let max = -Infinity;
    for (let j = 0; j < len; j++) {
      if (src[i - j] > max) max = src[i - j];
    }
    out[i] = max;
  }
  return out;
}

function calcLowest(src: number[], len: number): (number | null)[] {
  const out: (number | null)[] = new Array(src.length).fill(null);
  for (let i = len - 1; i < src.length; i++) {
    let min = Infinity;
    for (let j = 0; j < len; j++) {
      if (src[i - j] < min) min = src[i - j];
    }
    out[i] = min;
  }
  return out;
}

function calcRSI(src: number[], len: number): (number | null)[] {
  const gains = src.map((v, i) => (i === 0 ? 0 : Math.max(0, v - src[i - 1])));
  const losses = src.map((v, i) => (i === 0 ? 0 : Math.max(0, src[i - 1] - v)));
  const avgGain = calcRMA(gains, len);
  const avgLoss = calcRMA(losses, len);
  return src.map((_, i) => {
    if (i < len || avgGain[i] === null || avgLoss[i] === null) return null;
    if (avgLoss[i] === 0) return 100;
    const rs = avgGain[i]! / avgLoss[i]!;
    return 100 - 100 / (1 + rs);
  });
}

// Đánh giá biểu thức chuỗi số học (hỗ trợ +, -, *, / giữa các mảng và hằng số)
function evalSeriesExpr(
  expr: string,
  env: Record<string, (number | null)[]>,
  len: number
): (number | null)[] {
  const trimmed = expr.trim();

  // Nếu là biến có sẵn trong env
  if (env[trimmed]) return env[trimmed];

  // Nếu là hằng số
  if (!isNaN(Number(trimmed))) {
    return new Array(len).fill(Number(trimmed));
  }

  // Hỗ trợ ta.ema(src, len), ta.sma(src, len), ta.wma, ta.rma, ta.stdev, ta.highest, ta.lowest, ta.rsi
  const fnMatch = trimmed.match(/^ta\.(ema|sma|wma|rma|stdev|highest|lowest|rsi)\(([^,]+),\s*(\d+)\)$/);
  if (fnMatch) {
    const [, fnName, srcName, periodStr] = fnMatch;
    const period = Number(periodStr);
    const srcSeries = evalSeriesExpr(srcName, env, len).map((v) => v ?? 0);
    if (fnName === 'ema') return calcEMA(srcSeries, period);
    if (fnName === 'sma') return calcSMA(srcSeries, period);
    if (fnName === 'wma') return calcWMA(srcSeries, period);
    if (fnName === 'rma') return calcRMA(srcSeries, period);
    if (fnName === 'stdev') return calcStdev(srcSeries, period);
    if (fnName === 'highest') return calcHighest(srcSeries, period);
    if (fnName === 'lowest') return calcLowest(srcSeries, period);
    if (fnName === 'rsi') return calcRSI(srcSeries, period);
  }

  // Hỗ trợ phép toán cơ bản: A + B, A - B, A * B, A / B (ví dụ: basis + 2 * dev)
  const out: (number | null)[] = new Array(len).fill(null);
  const varNames = Object.keys(env).sort((a, b) => b.length - a.length);

  try {
    const fnBody = `return ${trimmed};`;
    const evaluator = new Function(...varNames, fnBody);
    for (let i = 0; i < len; i++) {
      const args = varNames.map((k) => env[k][i]);
      if (args.some((v) => v === null || v === undefined)) {
        out[i] = null;
      } else {
        const res = evaluator(...args);
        out[i] = typeof res === 'number' && !isNaN(res) ? res : null;
      }
    }
    return out;
  } catch {
    throw new Error(`Không hiểu biểu thức: "${trimmed}"`);
  }
}

export function compileAndRunPine(
  code: string,
  candles: CandlestickData<Time>[]
): CompiledPineResult {
  if (!candles || candles.length === 0) {
    return { name: 'Custom Script', plots: [] };
  }

  const len = candles.length;
  const open = candles.map((c) => c.open);
  const high = candles.map((c) => c.high);
  const low = candles.map((c) => c.low);
  const close = candles.map((c) => c.close);
  const hl2 = candles.map((c) => (c.high + c.low) / 2);
  const hlc3 = candles.map((c) => (c.high + c.low + c.close) / 3);
  const ohlc4 = candles.map((c) => (c.open + c.high + c.low + c.close) / 4);

  const env: Record<string, (number | null)[]> = {
    open,
    high,
    low,
    close,
    hl2,
    hlc3,
    ohlc4,
  };

  let scriptName = 'Pine Script';
  const plots: CompiledPlot[] = [];
  const defaultPalette = ['#2962ff', '#ff9800', '#f23645', '#089981', '#9c27b0'];

  const lines = code.split('\n');

  try {
    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      let line = lines[lineIdx].trim();
      if (!line || line.startsWith('//') || line.startsWith('//@')) continue;

      // Bỏ comment cuối dòng
      const commentPos = line.indexOf('//');
      if (commentPos > 0) line = line.slice(0, commentPos).trim();

      // Lấy tên indicator("...")
      const indMatch = line.match(/^indicator\(\s*["']([^"']+)["']/);
      if (indMatch) {
        scriptName = indMatch[1];
        continue;
      }

      // Lệnh plot(...)
      if (line.startsWith('plot(') && line.endsWith(')')) {
        const inner = line.slice(5, -1);
        const parts = inner.split(',').map((p) => p.trim());
        const expr = parts[0];

        let title = `Plot ${plots.length + 1}`;
        let color = defaultPalette[plots.length % defaultPalette.length];
        let lineWidth = 2;

        for (let i = 1; i < parts.length; i++) {
          const p = parts[i];
          if (p.startsWith('title=')) {
            title = p.replace('title=', '').replace(/['"]/g, '').trim();
          } else if (p.startsWith('color=')) {
            color = resolveColor(p.replace('color=', ''), color);
          } else if (p.startsWith('linewidth=')) {
            lineWidth = Math.max(1, Number(p.replace('linewidth=', '')) || 2);
          } else if (p.startsWith('color.') || p.startsWith('#')) {
            color = resolveColor(p, color);
          }
        }

        const seriesValues = evalSeriesExpr(expr, env, len);
        const plotData: { time: Time; value: number }[] = [];
        for (let i = 0; i < len; i++) {
          if (seriesValues[i] !== null) {
            plotData.push({ time: candles[i].time, value: seriesValues[i]! });
          }
        }

        plots.push({ title, color, lineWidth, data: plotData });
        continue;
      }

      // Phép gán biến: varName = expr
      const assignMatch = line.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(.+)$/);
      if (assignMatch) {
        const [, varName, expr] = assignMatch;
        env[varName] = evalSeriesExpr(expr, env, len);
      }
    }

    return { name: scriptName, plots };
  } catch (err: any) {
    return {
      name: scriptName,
      plots: [],
      error: err?.message || 'Lỗi cú pháp Pine Script',
    };
  }
}

export const PINE_TEMPLATES = [
  {
    name: 'EMA 20 / 50 / 200',
    code: `//@version=5
indicator("EMA Ribbon 20/50/200", overlay=true)

ema20 = ta.ema(close, 20)
ema50 = ta.ema(close, 50)
ema200 = ta.ema(close, 200)

plot(ema20, title="EMA 20", color=#2962ff, linewidth=2)
plot(ema50, title="EMA 50", color=#ff9800, linewidth=2)
plot(ema200, title="EMA 200", color=#f23645, linewidth=2)`,
  },
  {
    name: 'Bollinger Bands (20, 2)',
    code: `//@version=5
indicator("Bollinger Bands", overlay=true)

basis = ta.sma(close, 20)
dev = 2 * ta.stdev(close, 20)
upper = basis + dev
lower = basis - dev

plot(basis, title="Basis", color=#ff9800, linewidth=1)
plot(upper, title="Upper", color=#2962ff, linewidth=2)
plot(lower, title="Lower", color=#2962ff, linewidth=2)`,
  },
  {
    name: 'Donchian Channel (20)',
    code: `//@version=5
indicator("Donchian High/Low", overlay=true)

upper = ta.highest(high, 20)
lower = ta.lowest(low, 20)
mid = (upper + lower) / 2

plot(upper, title="20 High", color=#089981, linewidth=2)
plot(lower, title="20 Low", color=#f23645, linewidth=2)
plot(mid, title="Mid", color=#787b86, linewidth=1)`,
  },
];