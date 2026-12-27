// Lua's string.format as Path of Building uses it, in one place for every part of the calculation.
/** Fixed notation with `dec` decimals, as C writes it. toFixed alone turns to exponents from 1e21 and drops the sign of -0. */
function fixed(x: number, dec: number): string {
  if (Object.is(x, -0)) return `-${(0).toFixed(dec)}`;
  if (Math.abs(x) < 1e21) {
    // C rounds an exact half to the even digit; toFixed rounds it away from zero. toFixed with more digits shows whether it is exact.
    const more = Math.min(100, dec + 30), long = Math.abs(x).toFixed(more), rest = long.slice(long.length - (more - dec));
    if (/^50*$/.test(rest)) {
      const cut = long.slice(0, long.length - (more - dec)).replace(/\.$/, ''), last = Number(cut[cut.length - 1]);
      if (last % 2 === 0) return (x < 0 && /[1-9]/.test(cut) ? '-' : x < 0 ? '-' : '') + cut;
    }
    return x.toFixed(dec);
  }
  return BigInt(x).toString() + (dec > 0 ? `.${'0'.repeat(dec)}` : '');
}
/** Exponents have at least two digits in C. */
const exponent = (s: string) => s.replace(/e([+-])(\d)$/, 'e$10$2');
/** %g: `precision` significant digits without trailing zeros, with an exponent for very large and very small numbers. */
function general(x: number, precision: number): string {
  if (x === 0) return Object.is(x, -0) ? '-0' : '0';
  const digits = precision || 1, sci = x.toExponential(digits - 1), exp = Number(sci.slice(sci.indexOf('e') + 1));
  const trim = (s: string) => (s.includes('.') ? s.replace(/\.?0+$/, '') : s);
  if (exp < -4 || exp >= digits) { const [mantissa, power] = sci.split('e'); return exponent(`${trim(mantissa)}e${power}`); }
  return trim(x.toFixed(Math.max(digits - 1 - exp, 0)));
}
/** string.format, for the conversions Path of Building uses (%d %i %s %f %e %g %x %c %%) with their flags, width and precision. */
export function s_format(format: string, ...args: any[]): string {
  let used = 0;
  return format.replace(/%([-+ #0]*)(\d*)(?:\.(\d*))?([a-zA-Z%])/g, (_, flags: string, width: string, prec: string | undefined, conv: string) => {
    if (conv === '%') return '%';
    const at = ++used, arg = args[at - 1], precision = prec === undefined ? undefined : Number(prec);
    let text: string, numeric = true, finite = true;
    if (conv === 's') {
      numeric = false;
      text = arg === undefined || arg === null ? 'nil' : typeof arg === 'number' ? (Number.isFinite(arg) ? general(arg, 14) : Number.isNaN(arg) ? 'nan' : arg > 0 ? 'inf' : '-inf') : String(arg);
      if (precision !== undefined) text = text.slice(0, precision);
    } else {
      const x = typeof arg === 'string' && arg.trim() !== '' ? Number(arg) : typeof arg === 'bigint' ? Number(arg) : arg;
      // Lua raises an error here too, so a value that went missing is noticed.
      if (typeof x !== 'number' || (typeof arg === 'string' && Number.isNaN(x))) throw new TypeError(`bad argument #${at + 1} to 'format' (number expected, got ${arg === undefined || arg === null ? 'nil' : typeof arg}) in "${format}"`);
      if (conv === 'c') { numeric = false; text = String.fromCharCode(x); }
      else if (conv === 'd' || conv === 'i' || conv === 'x' || conv === 'X') {
        // The fraction is cut off. The Lua the site compares with writes 0 for a value that is not a number, and its integer limits for infinity.
        const n = Number.isNaN(x) ? 0n : Number.isFinite(x) && Math.abs(x) < 2 ** 63 ? BigInt(Math.trunc(x)) : x > 0 ? 2147483647n : -2147483648n;
        text = conv === 'x' ? BigInt.asUintN(64, n).toString(16) : conv === 'X' ? BigInt.asUintN(64, n).toString(16).toUpperCase() : n.toString();
        if (precision !== undefined) text = text.replace(/\w+/, (digits) => digits.padStart(precision, '0'));
      } else if (!Number.isFinite(x)) { finite = false; text = Number.isNaN(x) ? 'nan' : x > 0 ? 'inf' : '-inf'; }
      else if (conv === 'f') text = fixed(x, precision ?? 6);
      else if (conv === 'e') text = exponent(x.toExponential(precision ?? 6));
      else if (conv === 'g') text = general(x, precision ?? 6);
      else throw new TypeError(`invalid option '%${conv}' to 'format'`);
      if (numeric && conv !== 'x' && conv !== 'X' && !text.startsWith('-')) text = (flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : '') + text;
    }
    const size = Number(width || 0);
    if (text.length >= size) return text;
    if (flags.includes('-')) return text.padEnd(size);
    if (flags.includes('0') && numeric && finite) { const sign = /^[-+ ]/.test(text) ? text[0] : ''; return sign + text.slice(sign.length).padStart(size - sign.length, '0'); }
    return text.padStart(size);
  });
}

/** Lua's math.min: a value that is not a number is passed over unless it comes first, where Math.min would give NaN. */
export function m_min(first: number, ...rest: number[]): number { let r = first; for (const v of rest) if (v < r) r = v; return r; }
/** Lua's math.max, with the same handling of values that are not numbers. */
export function m_max(first: number, ...rest: number[]): number { let r = first; for (const v of rest) if (v > r) r = v; return r; }
