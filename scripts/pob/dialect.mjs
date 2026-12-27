// PoB is written for a LuaJIT fork that adds "x += 1", "a?.b" and "continue". Plain Lua needs them spelled out.
const CHAIN = String.raw`(?:\((?:[^()\n]|\([^()\n]*\))*\)|[A-Za-z_]\w*)(?:\.[A-Za-z_]\w*|\[(?:[^\[\]\n]|\[[^\[\]\n]*\])*\])*`;
const OPTIONAL = new RegExp(`(${CHAIN})\\?\\.(?=[A-Za-z_\\[])`, 'g');
const QUIET = /--\[(=*)\[[\s\S]*?\]\1\]|--[^\n]*|\[(=*)\[[\s\S]*?\]\2\]|"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'/g;
export function fix(src) {
  // Strings and comments are set aside, so only code is rewritten.
  const kept = [];
  let code = src.replace(QUIET, (m) => `\x01${kept.push(m) - 1}\x02`);
  // "continue" becomes a jump to a label placed before the end of the loop it is in.
  const stack = []; let labels = 0;
  code = code.replace(/\b(function|if|for|while|repeat|do|end|until|continue)\b/g, (word, _w, i, all) => {
    if (word === 'for' || word === 'while') stack.push({ loop: true, wait: true });
    else if (word === 'do') { const top = stack[stack.length - 1]; if (top?.wait) top.wait = false; else stack.push({}); }
    else if (word === 'function' || word === 'if') stack.push({});
    else if (word === 'repeat') stack.push({ loop: true });
    else if (word === 'end' || word === 'until') { const b = stack.pop(); if (b?.label) return `::${b.label}:: ${word}`; }
    else if (!/^\s*[=.:(\[,]/.test(all.slice(i + word.length, i + word.length + 20)) && !/(goto\s+|::|[.:])$/.test(all.slice(Math.max(0, i - 12), i))) {
      const loop = stack.findLast((b) => b.loop);
      if (loop) return `goto ${(loop.label ??= `continue_${++labels}`)}`;
    }
    return word;
  });
  // "|a, b| -> a + b" is a function that returns one expression, which ends at a comma, a closing bracket or the end of the line.
  for (let m; (m = /\|([\w\s,.]*)\|\s*->\s*/.exec(code));) {
    let end = m.index + m[0].length, depth = 0;
    for (; end < code.length; end++) { const c = code[end]; if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) { if (!depth) break; depth--; } else if (!depth && (c === ',' || c === '\n' || c === ';')) break; }
    code = `${code.slice(0, m.index)}function(${m[1]}) return ${code.slice(m.index + m[0].length, end).trimEnd()} end${code.slice(end)}`;
  }
  code = code.replace(/(^|[\n;])([ \t]*)const[ \t]+(?=[A-Za-z_])/g, '$1$2local ').replace(/\?\.:/g, ':').replace(OPTIONAL, (_, e) => `(${e} or {})`).replace(/\(([^()\n]*) or \{\}\)(?=[A-Za-z_])/g, '($1 or {}).')
    .replace(/([A-Za-z_][\w.]*(?:\[[^\]\n]*\])?)[ \t]*(\+|-|\*|\/|\.\.)=[ \t]+((?:(?![ \t]+(?:end|else|elseif)\b)[^\n])+)/g, '$1 = $1 $2 ($3)');
  return code.replace(/\x01(\d+)\x02/g, (_, n) => kept[n]);
}
