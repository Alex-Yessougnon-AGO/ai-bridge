// output.mjs — sortie stdout (texte ou JSON). stdout = résultat, stderr = logs.

export function print(data, { json = false } = {}) {
  if (json || typeof data !== 'string') {
    console.log(JSON.stringify(data, null, 2));
  } else {
    console.log(data);
  }
}

export function table(rows, headers) {
  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => String(r[i] ?? '').length)));
  const line = (cells) => cells.map((c, i) => String(c ?? '').padEnd(widths[i])).join('  ');
  return [line(headers), widths.map((w) => '-'.repeat(w)).join('  '), ...rows.map((r) => line(r))].join('\n');
}
