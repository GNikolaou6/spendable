// Finds every t`…` in a file, written the way es.js lists them: t`${a} left` is '{0} left'.

export function textsIn(file) {
  const code = file.replace(/^\s*\/\/.*$/gm, '');
  const found = [];

  // Each of these starts at `i` and returns where it stopped.
  const template = i => {
    const translated = /(^|[^\w$.])t$/.test(code.slice(Math.max(0, i - 2), i));
    let key = '';
    let count = 0;
    for (i += 1; code[i] !== '`';) {
      if (code.startsWith('${', i)) {
        i = expression(i + 2);
        key += `{${count++}}`;
      } else key += code[i++];
    }
    if (translated) found.push(key);
    return i + 1;
  };
  const expression = i => {
    for (let depth = 0; ;) {
      if (code[i] === '`') i = template(i);
      else if (code[i] === "'") i = code.indexOf("'", i + 1) + 1;
      else if (code[i] === '}' && !depth) return i + 1;
      else {
        if (code[i] === '{') depth++;
        if (code[i] === '}') depth--;
        i++;
      }
    }
  };

  for (let i = code.indexOf('`'); i >= 0; i = code.indexOf('`', i)) i = template(i);
  return found;
}
