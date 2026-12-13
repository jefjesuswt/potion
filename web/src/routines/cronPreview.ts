// Vista previa en vivo de las próximas corridas de un cron de 5 campos
// (rutinas.md, estado 7). Solo orienta mientras se escribe: el que manda es el
// hub (croner) al guardar. Soporta `*`, números, rangos, listas y pasos; con
// día del mes y día de la semana restringidos vale cualquiera de los dos (como
// cron y croner). La zona va por Intl; null = la del dispositivo.

type FieldSet = Set<number>;

function parseField(raw: string, lo: number, hi: number): FieldSet | null {
  const out = new Set<number>();
  for (const part of raw.split(",")) {
    const m = /^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/.exec(part);
    if (!m) return null;
    const step = m[2] ? Number(m[2]) : 1;
    if (step < 1) return null;
    let a = lo;
    let b = hi;
    if (m[1] !== "*") {
      const [x, y] = m[1]!.split("-").map(Number) as [number, number | undefined];
      a = x;
      b = y ?? (m[2] ? hi : x);
    }
    if (a < lo || b > hi || a > b) return null;
    for (let v = a; v <= b; v += step) out.add(v);
  }
  return out;
}

interface Wall {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number;
}

const WD: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function wallClock(timezone: string | null): (ms: number) => Wall {
  if (!timezone) {
    return (ms) => {
      const d = new Date(ms);
      return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(), minute: d.getMinutes(), weekday: d.getDay() };
    };
  }
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    weekday: "short",
  });
  return (ms) => {
    const p = Object.fromEntries(fmt.formatToParts(ms).map((x) => [x.type, x.value]));
    return { year: +p.year!, month: +p.month!, day: +p.day!, hour: +p.hour! % 24, minute: +p.minute!, weekday: WD[p.weekday!] ?? 0 };
  };
}

/** Las `count` próximas corridas (epoch ms) después de `after`, o null si el cron no se entiende. */
export function nextCronRuns(expr: string, after: number, count = 3, timezone: string | null = null): number[] | null {
  const f = expr.trim().split(/\s+/);
  if (f.length !== 5) return null;
  const min = parseField(f[0]!, 0, 59);
  const hour = parseField(f[1]!, 0, 23);
  const dom = parseField(f[2]!, 1, 31);
  const mon = parseField(f[3]!, 1, 12);
  const dowRaw = parseField(f[4]!, 0, 7);
  if (!min || !hour || !dom || !mon || !dowRaw) return null;
  const dow = new Set([...dowRaw].map((d) => d % 7));
  const domAny = f[2] === "*";
  const dowAny = f[4] === "*";
  let clock: (ms: number) => Wall;
  try {
    clock = wallClock(timezone);
  } catch {
    return null;
  }
  const dayOk = (w: Wall): boolean => {
    if (domAny && dowAny) return true;
    if (domAny) return dow.has(w.weekday);
    if (dowAny) return dom.has(w.day);
    return dom.has(w.day) || dow.has(w.weekday);
  };
  const out: number[] = [];
  let t = Math.floor(after / 60_000) * 60_000 + 60_000;
  const limit = after + 366 * 86_400_000 * 2;
  while (out.length < count && t < limit) {
    const w = clock(t);
    // Saltos grandes cuando el día o la hora no valen (las zonas con media hora
    // se corrigen solas: se avanza hasta el siguiente minuto en punto).
    if (!mon.has(w.month) || !dayOk(w)) {
      t += ((23 - w.hour) * 60 + (60 - w.minute)) * 60_000;
      continue;
    }
    if (!hour.has(w.hour)) {
      t += (60 - w.minute) * 60_000;
      continue;
    }
    if (min.has(w.minute)) out.push(t);
    t += 60_000;
  }
  return out;
}

/** ¿La conoce Intl? (vacía = la del hub, siempre vale). */
export function isTimeZone(tz: string): boolean {
  if (!tz.trim()) return true;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
}
