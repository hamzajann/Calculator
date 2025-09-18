(function() {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  const inputEl = $('#input');
  const outputEl = $('#output');
  const historyEl = $('#history');
  const themeToggle = $('#themeToggle');
  const degBtn = $('#degBtn');
  const radBtn = $('#radBtn');
  const autoEvalToggle = document.getElementById('autoEvalToggle');

  const state = {
    angleMode: 'DEG', // 'DEG' | 'RAD'
    memory: 0,
    history: [],
    theme: localStorage.getItem('theme') || 'dark',
    autoEval: (localStorage.getItem('autoEval') ?? 'true') === 'true',
  };

  // Theme setup
  function applyTheme(theme) {
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.add('light');
    } else {
      root.classList.remove('light');
    }
    localStorage.setItem('theme', theme);
  }
  applyTheme(state.theme);

  // Initialize auto-eval toggle UI
  function applyAutoEvalUI() {
    if (!autoEvalToggle) return;
    autoEvalToggle.setAttribute('aria-pressed', state.autoEval ? 'true' : 'false');
    autoEvalToggle.textContent = state.autoEval ? 'Auto' : 'Manual';
  }
  applyAutoEvalUI();

  if (autoEvalToggle) {
    autoEvalToggle.addEventListener('click', () => {
      state.autoEval = !state.autoEval;
      localStorage.setItem('autoEval', String(state.autoEval));
      applyAutoEvalUI();
      if (state.autoEval) tryEvaluate(); else outputEl.textContent = '0';
    });
  }

  themeToggle.addEventListener('click', () => {
    state.theme = state.theme === 'light' ? 'dark' : 'light';
    applyTheme(state.theme);
  });

  // Angle mode
  function setAngleMode(mode) {
    state.angleMode = mode;
    if (mode === 'DEG') {
      degBtn.classList.add('active');
      radBtn.classList.remove('active');
      degBtn.setAttribute('aria-selected', 'true');
      radBtn.setAttribute('aria-selected', 'false');
    } else {
      radBtn.classList.add('active');
      degBtn.classList.remove('active');
      radBtn.setAttribute('aria-selected', 'true');
      degBtn.setAttribute('aria-selected', 'false');
    }
    tryEvaluate();
  }
  degBtn.addEventListener('click', () => setAngleMode('DEG'));
  radBtn.addEventListener('click', () => setAngleMode('RAD'));

  // History rendering
  function pushHistory(expr, value) {
    const item = `${expr} = ${value}`;
    state.history.unshift(item);
    state.history = state.history.slice(0, 5);
    historyEl.textContent = state.history.join('   •   ');
  }

  // Input helpers
  function insertText(text) {
    const start = inputEl.selectionStart ?? inputEl.value.length;
    const end = inputEl.selectionEnd ?? inputEl.value.length;
    const before = inputEl.value.slice(0, start);
    const after = inputEl.value.slice(end);
    inputEl.value = before + text + after;
    const caret = start + text.length;
    inputEl.setSelectionRange(caret, caret);
    inputEl.focus();
    if (state.autoEval) tryEvaluate();
  }

  function backspace() {
    const start = inputEl.selectionStart ?? inputEl.value.length;
    const end = inputEl.selectionEnd ?? inputEl.value.length;
    if (start !== end) {
      const before = inputEl.value.slice(0, start);
      const after = inputEl.value.slice(end);
      inputEl.value = before + after;
      inputEl.setSelectionRange(start, start);
    } else if (start > 0) {
      const before = inputEl.value.slice(0, start - 1);
      const after = inputEl.value.slice(start);
      inputEl.value = before + after;
      inputEl.setSelectionRange(start - 1, start - 1);
    }
    inputEl.focus();
    tryEvaluate();
  }

  function clearAll() {
    inputEl.value = '';
    outputEl.textContent = '0';
  }

  function clearEntry() {
    // Clears last token or the selection
    const start = inputEl.selectionStart ?? inputEl.value.length;
    const end = inputEl.selectionEnd ?? inputEl.value.length;
    if (start !== end) {
      const before = inputEl.value.slice(0, start);
      const after = inputEl.value.slice(end);
      inputEl.value = before + after;
      inputEl.setSelectionRange(start, start);
    } else {
      // remove last contiguous number/function/op
      const s = inputEl.value;
      const m = /(.+?)([A-Za-z]+\(?|\d*\.?\d+|[+\-*/^%!(),])\s*$/.exec(s);
      if (m) {
        inputEl.value = m[1];
      } else {
        inputEl.value = '';
      }
    }
    tryEvaluate();
  }

  function toggleSign() {
    const s = inputEl.value;
    if (!s) { insertText('-'); return; }
    // If last number exists, toggle its sign
    const m = /(.*?)(\(?)(\-?)(\d*\.?\d+)([^\d.]*)$/.exec(s);
    if (m) {
      const [ , head, open, neg, num, tail ] = m;
      const newNeg = neg ? '' : '-';
      inputEl.value = `${head}${open}${newNeg}${num}${tail}`;
    } else {
      inputEl.value = s.startsWith('-') ? s.slice(1) : '-' + s;
    }
    tryEvaluate();
  }

  // Memory
  function memoryAction(kind) {
    const val = getOutputNumber();
    switch (kind) {
      case 'MC': state.memory = 0; break;
      case 'MR': insertText(String(state.memory)); return;
      case 'M+': state.memory += val; break;
      case 'M-': state.memory -= val; break;
    }
  }

  function getOutputNumber() {
    const n = Number(outputEl.textContent.replace(/\s/g, ''));
    return Number.isFinite(n) ? n : 0;
  }

  // Tokenizer
  const isDigit = (ch) => /[0-9]/.test(ch);
  const isLetter = (ch) => /[A-Za-z]/.test(ch) || ch === 'π' || ch === 'e';
  const isSpace = (ch) => /\s/.test(ch);

  function tokenize(expr) {
    const tokens = [];
    let i = 0;
    while (i < expr.length) {
      const ch = expr[i];
      if (isSpace(ch)) { i++; continue; }
      if (isDigit(ch) || (ch === '.' && isDigit(expr[i+1] || ''))) {
        let num = ch; i++;
        while (i < expr.length && /[0-9_]/.test(expr[i])) { num += expr[i]; i++; }
        if (expr[i] === '.') { num += expr[i++]; while (i < expr.length && /[0-9_]/.test(expr[i])) { num += expr[i++]; } }
        if (/e|E/.test(expr[i] || '')) {
          num += expr[i++];
          if (/[+\-]/.test(expr[i] || '')) num += expr[i++];
          while (i < expr.length && /[0-9_]/.test(expr[i])) { num += expr[i]; i++; }
        }
        tokens.push({ type: 'num', value: num.replace(/_/g, '') });
        continue;
      }
      if (isLetter(ch)) {
        let id = ch; i++;
        while (i < expr.length && /[A-Za-z]/.test(expr[i])) { id += expr[i]; i++; }
        tokens.push({ type: 'id', value: id });
        continue;
      }
      if (',()'.includes(ch)) {
        tokens.push({ type: ch, value: ch }); i++; continue;
      }
      if ('+-*/^%!'.includes(ch)) {
        tokens.push({ type: 'op', value: ch }); i++; continue;
      }
      throw new Error(`Unexpected character: ${ch}`);
    }
    return tokens;
  }

  // Shunting-yard to RPN
  const precedence = {
    '!': 5,
    '^': 4,
    '*': 3, '/': 3,
    '+': 2, '-': 2,
    '%': 2.5, // treat percent as postfix with medium precedence
  };
  const rightAssociative = { '^': true };
  const postfixOps = new Set(['!', '%']);

  function toRPN(tokens) {
    const output = [];
    const stack = [];
    let prev = null;

    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (t.type === 'num') {
        output.push(t);
      } else if (t.type === 'id') {
        // implicit multiplication if previous is number or )
        if (prev && (prev.type === 'num' || prev.type === ')')) {
          while (stack.length && stack[stack.length-1].type === 'op' && precedence['*'] <= precedence[stack[stack.length-1].value] && !rightAssociative[stack[stack.length-1].value]) {
            output.push(stack.pop());
          }
          stack.push({ type: 'op', value: '*' });
        }
        stack.push(t);
      } else if (t.type === ',') {
        while (stack.length && stack[stack.length-1].type !== '(') {
          output.push(stack.pop());
        }
        if (!stack.length) throw new Error('Misplaced comma');
      } else if (t.type === '(') {
        // implicit multiplication
        if (prev && (prev.type === 'num' || prev.type === ')' || prev.type === 'id')) {
          while (stack.length && stack[stack.length-1].type === 'op' && precedence['*'] <= precedence[stack[stack.length-1].value] && !rightAssociative[stack[stack.length-1].value]) {
            output.push(stack.pop());
          }
          stack.push({ type: 'op', value: '*' });
        }
        stack.push(t);
      } else if (t.type === ')') {
        while (stack.length && stack[stack.length-1].type !== '(') {
          output.push(stack.pop());
        }
        if (!stack.length) throw new Error('Mismatched )');
        stack.pop(); // pop '('
        if (stack.length && stack[stack.length-1].type === 'id') {
          output.push(stack.pop());
        }
      } else if (t.type === 'op') {
        // unary minus handling
        let op = t.value;
        const isUnary = op === '-' && (!prev || (prev.type !== 'num' && prev.type !== ')' && prev.type !== 'id'));
        if (isUnary) {
          // model as 0 - x
          output.push({ type: 'num', value: '0' });
          op = '-';
        }
        if (postfixOps.has(op)) {
          // postfix, just push to output respecting adjacency
          output.push({ type: 'op', value: op });
        } else {
          while (
            stack.length && stack[stack.length-1].type === 'op' &&
            ((rightAssociative[op] && precedence[op] < precedence[stack[stack.length-1].value]) ||
             (!rightAssociative[op] && precedence[op] <= precedence[stack[stack.length-1].value]))
          ) {
            output.push(stack.pop());
          }
          stack.push({ type: 'op', value: op });
        }
      }
      prev = t;
    }

    while (stack.length) {
      const s = stack.pop();
      if (s.type === '(') throw new Error('Mismatched (');
      output.push(s);
    }

    return output;
  }

  // Evaluation
  function factorial(n) {
    if (n < 0 || !Number.isFinite(n)) return NaN;
    if (n > 170) return Infinity; // prevent overflow
    if (Math.floor(n) !== n) {
      // Use gamma function approximation (Lanczos) for non-integers
      return gamma(n + 1);
    }
    let r = 1;
    for (let i = 2; i <= n; i++) r *= i;
    return r;
  }

  function gamma(z) {
    // Lanczos approximation
    const p = [
      676.5203681218851,
      -1259.1392167224028,
      771.32342877765313,
      -176.61502916214059,
      12.507343278686905,
      -0.13857109526572012,
      9.9843695780195716e-6,
      1.5056327351493116e-7
    ];
    const g = 7;
    if (z < 0.5) {
      return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
    }
    z -= 1;
    let x = 0.99999999999980993;
    for (let i = 0; i < p.length; i++) {
      x += p[i] / (z + i + 1);
    }
    const t = z + g + 0.5;
    return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
  }

  function toRadians(x) { return state.angleMode === 'DEG' ? (x * Math.PI) / 180 : x; }
  function fromRadians(x) { return state.angleMode === 'DEG' ? (x * 180) / Math.PI : x; }

  const functions = {
    sin: (x) => Math.sin(toRadians(x)),
    cos: (x) => Math.cos(toRadians(x)),
    tan: (x) => Math.tan(toRadians(x)),
    asin: (x) => fromRadians(Math.asin(x)),
    acos: (x) => fromRadians(Math.acos(x)),
    atan: (x) => fromRadians(Math.atan(x)),
    ln: (x) => Math.log(x),
    log: (x, base = 10) => Math.log(x) / Math.log(base),
    sqrt: (x) => Math.sqrt(x),
    cbrt: (x) => Math.cbrt(x),
    abs: (x) => Math.abs(x),
    exp: (x) => Math.exp(x),
    floor: (x) => Math.floor(x),
    ceil: (x) => Math.ceil(x),
    round: (x) => Math.round(x),
    pow: (x, y) => Math.pow(x, y),
    max: (...xs) => Math.max(...xs),
    min: (...xs) => Math.min(...xs),
  };

  const constants = {
    'π': Math.PI,
    'pi': Math.PI,
    'e': Math.E,
  };

  function evaluateRPN(rpn) {
    const stack = [];

    for (let i=0; i<rpn.length; i++) {
      const t = rpn[i];
      if (t.type === 'num') {
        stack.push(parseFloat(t.value));
      } else if (t.type === 'id') {
        if (t.value in functions) {
          const a = stack.pop();
          if (typeof a === 'number') stack.push(functions[t.value](a));
          else stack.push(functions[t.value]());
        } else if (t.value in constants) {
          stack.push(constants[t.value]);
        } else {
          throw new Error(`Unknown identifier: ${t.value}`);
        }
      } else if (t.type === 'op') {
        const op = t.value;
        if (op === '%') {
          const a = stack.pop();
          stack.push(a / 100);
        } else if (op === '!') {
          const a = stack.pop();
          stack.push(factorial(a));
        } else if (op === '+') {
          const b = stack.pop(); const a = stack.pop();
          stack.push(a + b);
        } else if (op === '-') {
          const b = stack.pop(); const a = stack.pop();
          stack.push(a - b);
        } else if (op === '*') {
          const b = stack.pop(); const a = stack.pop();
          stack.push(a * b);
        } else if (op === '/') {
          const b = stack.pop(); const a = stack.pop();
          stack.push(a / b);
        } else if (op === '^') {
          const b = stack.pop(); const a = stack.pop();
          stack.push(Math.pow(a, b));
        } else {
          throw new Error(`Unknown operator: ${op}`);
        }
      }
    }
    if (stack.length !== 1) throw new Error('Malformed expression');
    return stack[0];
  }

  function formatNumber(n) {
    if (!Number.isFinite(n)) return String(n);
    if (Math.abs(n) >= 1e10 || (Math.abs(n) > 0 && Math.abs(n) < 1e-6)) {
      return n.toExponential(10).replace(/\.0+e/, 'e');
    }
    const s = n.toLocaleString(undefined, { maximumFractionDigits: 12 });
    return s;
  }

  function tryEvaluate() {
    const expr = inputEl.value.trim();
    if (!expr) { outputEl.textContent = '0'; return; }
    try {
      const tokens = tokenize(expr);
      const rpn = toRPN(tokens);
      const value = evaluateRPN(rpn);
      outputEl.textContent = formatNumber(value);
      return value;
    } catch (err) {
      outputEl.textContent = '…';
      return null;
    }
  }

  function doEquals() {
    if (!state.autoEval) {
      const expr = inputEl.value.trim();
      if (!expr) { outputEl.textContent = '0'; return; }
      try {
        const tokens = tokenize(expr);
        const rpn = toRPN(tokens);
        const value = evaluateRPN(rpn);
        outputEl.textContent = formatNumber(value);
        pushHistory(expr, formatNumber(value));
        inputEl.value = String(value);
        inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
        inputEl.focus();
        return;
      } catch (e) {
        outputEl.textContent = '…';
        return;
      }
    }
    const expr = inputEl.value.trim();
    const value = tryEvaluate();
    if (value == null) return;
    pushHistory(expr, formatNumber(value));
    inputEl.value = String(value);
    inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
    inputEl.focus();
  }

  // Button wiring
  $('.controls').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const { num, op, fn, insert, action, const: constKey, mem } = btn.dataset;
    if (num !== undefined) { insertText(num); return; }
    if (op) {
      if (op === '!' || op === '%') insertText(op);
      else insertText(` ${op} `);
      return;
    }
    if (fn) { insertText(`${fn}(`); return; }
    if (insert !== undefined) { insertText(insert); return; }
    if (constKey) { insertText(constKey); return; }
    if (mem) { memoryAction(mem); return; }
    if (action) {
      switch (action) {
        case 'equals': doEquals(); break;
        case 'clear': clearAll(); break;
        case 'backspace': backspace(); break;
        case 'toggleSign': toggleSign(); break;
        case 'clearEntry': clearEntry(); break;
      }
      return;
    }
  });

  // Keyboard support
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === '=') { e.preventDefault(); doEquals(); return; }
    if (e.key === 'Escape') { e.preventDefault(); clearAll(); return; }
    if (e.key === 'Backspace') { backspace(); return; }

    const allowed = '0123456789+-*/^().,%';
    if (allowed.includes(e.key)) { insertText(e.key); return; }
    if (/^[a-zA-Z]$/.test(e.key)) { insertText(e.key); return; }
  });

  // Initial state
  setAngleMode('DEG');
  inputEl.addEventListener('input', () => { if (state.autoEval) tryEvaluate(); });
  inputEl.focus();
})(); 