(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.StrudelValidator = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const JS_PAIRS = {
    '(': ')',
    '[': ']',
    '{': '}',
  };
  const JS_CLOSERS = {
    ')': '(',
    ']': '[',
    '}': '{',
  };

  const MINI_PAIRS = {
    '[': ']',
    '<': '>',
    '{': '}',
    '(': ')',
  };
  const MINI_CLOSERS = {
    ']': '[',
    '>': '<',
    '}': '{',
    ')': '(',
  };

  const PATTERN_FNS = new Set([
    's', 'sound', 'note', 'n', 'chord', 'voicing', 'scale', 'mini', 'm', 'freq',
  ]);

  function validateMiniNotation(content, baseLine, baseCol, fnName) {
    const errors = [];
    const warnings = [];
    const trimmed = content.trim();

    if (!trimmed) {
      if (fnName && PATTERN_FNS.has(fnName)) {
        errors.push(`Line ${baseLine}:${baseCol}: Empty pattern string passed to ${fnName}(). Provide at least one token (e.g. "${fnName === 'note' ? 'c3' : 'bd'}").`);
      }
      return { errors, warnings };
    }

    const stack = [];
    let line = baseLine;
    let col = baseCol;

    for (let i = 0; i < content.length; i++) {
      const ch = content[i];
      if (ch === '\n') {
        line++;
        col = 1;
        continue;
      }

      if (MINI_PAIRS[ch]) {
        stack.push({ ch, line, col, idx: i });
      } else if (MINI_CLOSERS[ch]) {
        if (stack.length === 0) {
          errors.push(`Line ${line}:${col}: Unexpected closing "${ch}" in mini-notation pattern "${trimmed}".`);
        } else {
          const top = stack.pop();
          if (MINI_PAIRS[top.ch] !== ch) {
            errors.push(`Line ${line}:${col}: Mismatched mini-notation bracket: expected "${MINI_PAIRS[top.ch]}" (opened at line ${top.line}:${top.col}), found "${ch}".`);
          } else {
            const inner = content.slice(top.idx + 1, i).trim();
            if (!inner && (top.ch === '[' || top.ch === '<' || top.ch === '{')) {
              warnings.push(`Line ${top.line}:${top.col}: Empty "${top.ch}${ch}" group in mini-notation.`);
            }
          }
        }
      }
      col++;
    }

    while (stack.length > 0) {
      const unclosed = stack.pop();
      errors.push(`Line ${unclosed.line}:${unclosed.col}: Unclosed "${unclosed.ch}" in mini-notation pattern; missing "${MINI_PAIRS[unclosed.ch]}".`);
    }

    return { errors, warnings };
  }

  function validateStrudelCode(params) {
    if (!params || typeof params.code !== 'string') {
      return {
        ok: false,
        valid: false,
        errors: ['Missing "code" string parameter.'],
        warnings: [],
        summary: 'Validation failed: "code" must be a string.',
      };
    }

    const code = params.code;
    if (!code.trim()) {
      return {
        ok: true,
        valid: false,
        errors: ['Code is empty. Provide a Strudel pattern such as note("c3 e3 g3").s("piano").'],
        warnings: [],
        lineCount: 0,
        summary: 'Validation failed: code is empty.',
      };
    }

    const errors = [];
    const warnings = [];
    const stack = [];
    const stringLiterals = [];

    let line = 1;
    let col = 1;
    let state = 'code'; // 'code' | 'single' | 'double' | 'template' | 'line_comment' | 'block_comment'
    let stringStart = null;
    let commentStart = null;
    let currentStr = '';
    let prevNonWsChar = '';
    let prevNonWsPos = { line: 1, col: 1 };
    let lastIdentifier = '';
    let tokenBuf = '';

    for (let i = 0; i < code.length; i++) {
      const ch = code[i];
      const next = code[i + 1];

      if (state === 'line_comment') {
        if (ch === '\n') {
          state = 'code';
          line++;
          col = 1;
        } else {
          col++;
        }
        continue;
      }

      if (state === 'block_comment') {
        if (ch === '*' && next === '/') {
          state = 'code';
          i++;
          col += 2;
          continue;
        }
        if (ch === '\n') {
          line++;
          col = 1;
        } else {
          col++;
        }
        continue;
      }

      if (state === 'single' || state === 'double' || state === 'template') {
        const quoteChar = state === 'single' ? "'" : state === 'double' ? '"' : '`';
        if (ch === '\\') {
          // Skip escaped char
          if (i + 1 < code.length) {
            currentStr += ch + code[i + 1];
            if (code[i + 1] === '\n') {
              line++;
              col = 1;
            } else {
              col += 2;
            }
            i++;
            continue;
          }
        }
        if (ch === quoteChar) {
          stringLiterals.push({
            value: currentStr,
            line: stringStart.line,
            col: stringStart.col + 1,
            fnName: stringStart.fnName,
            quote: quoteChar,
          });
          state = 'code';
          currentStr = '';
          col++;
          continue;
        }
        if (ch === '\n' && state !== 'template') {
          errors.push(`Line ${stringStart.line}:${stringStart.col}: Unclosed string literal (${quoteChar}) before end of line.`);
          state = 'code';
          currentStr = '';
          line++;
          col = 1;
          continue;
        }
        currentStr += ch;
        if (ch === '\n') {
          line++;
          col = 1;
        } else {
          col++;
        }
        continue;
      }

      // state === 'code'
      if (ch === '/' && next === '/') {
        state = 'line_comment';
        tokenBuf = '';
        i++;
        col += 2;
        continue;
      }
      if (ch === '/' && next === '*') {
        state = 'block_comment';
        commentStart = { line, col };
        tokenBuf = '';
        i++;
        col += 2;
        continue;
      }

      if (ch === "'" || ch === '"' || ch === '`') {
        const calledFn = prevNonWsChar === '(' ? lastIdentifier : '';
        state = ch === "'" ? 'single' : ch === '"' ? 'double' : 'template';
        stringStart = { line, col, fnName: calledFn };
        currentStr = '';
        tokenBuf = '';
        prevNonWsChar = ch;
        prevNonWsPos = { line, col };
        col++;
        continue;
      }

      if (/[a-zA-Z0-9_$]/.test(ch)) {
        tokenBuf += ch;
      } else {
        if (tokenBuf) {
          lastIdentifier = tokenBuf;
          tokenBuf = '';
        }
      }

      if (ch === '.' && next === '.') {
        errors.push(`Line ${line}:${col}: Unexpected ".." in JavaScript code (outside of string pattern).`);
      }

      if (JS_PAIRS[ch]) {
        if (ch === ')' || ch === ']' || ch === '}') {
          // unreachable
        }
        stack.push({ ch, line, col });
      } else if (JS_CLOSERS[ch]) {
        if (prevNonWsChar === '.' && ch === ')') {
          errors.push(`Line ${prevNonWsPos.line}:${prevNonWsPos.col}: Trailing "." before ")" — missing method name after dot.`);
        }
        if (stack.length === 0) {
          errors.push(`Line ${line}:${col}: Unexpected closing "${ch}" with no matching "${JS_CLOSERS[ch]}".`);
        } else {
          const top = stack.pop();
          if (JS_PAIRS[top.ch] !== ch) {
            errors.push(`Line ${line}:${col}: Mismatched delimiter: expected "${JS_PAIRS[top.ch]}" (opened at line ${top.line}:${top.col}), found "${ch}".`);
          }
        }
      }

      if (!/\s/.test(ch)) {
        prevNonWsChar = ch;
        prevNonWsPos = { line, col };
      }

      if (ch === '\n') {
        line++;
        col = 1;
      } else {
        col++;
      }
    }

    if (state === 'single' || state === 'double' || state === 'template') {
      const q = state === 'single' ? "'" : state === 'double' ? '"' : '`';
      errors.push(`Line ${stringStart.line}:${stringStart.col}: Unclosed string literal (${q}) at end of file.`);
    }
    if (state === 'block_comment') {
      errors.push(`Line ${commentStart.line}:${commentStart.col}: Unclosed block comment "/*" at end of file.`);
    }

    while (stack.length > 0) {
      const unclosed = stack.pop();
      errors.push(`Line ${unclosed.line}:${unclosed.col}: Unclosed "${unclosed.ch}"; missing "${JS_PAIRS[unclosed.ch]}".`);
    }

    if (prevNonWsChar === '.') {
      errors.push(`Line ${prevNonWsPos.line}:${prevNonWsPos.col}: Trailing "." at end of code — incomplete method chain.`);
    }

    // Validate mini-notation inside pattern strings
    for (const lit of stringLiterals) {
      const looksLikeMini = PATTERN_FNS.has(lit.fnName) || /[<>\[\]{}]/.test(lit.value);
      if (looksLikeMini) {
        const miniRes = validateMiniNotation(lit.value, lit.line, lit.col, lit.fnName);
        errors.push(...miniRes.errors);
        warnings.push(...miniRes.warnings);
      }
    }

    // Common Strudel pitfalls
    if (/\bsetCps\s*\(/.test(code)) {
      warnings.push('Found "setCps(" — Strudel uses lowercase "setcps(...)".');
    }
    if (/\bsetBpm\s*\(/.test(code)) {
      warnings.push('Found "setBpm(" — Strudel uses "setcps(bpm / 60 / 4)" or "setcpm(bpm / 4)".');
    }
    if (/\b(?:note|n)\s*\(/.test(code) && !/\.(?:s|sound)\s*\(/.test(code)) {
      warnings.push('Found note()/n() without .s("...") or .sound("...") — melodic patterns may be silent without a synth or sample source (e.g. .s("piano") or .s("triangle")).');
    }

    // Check for multiple unstacked top-level pattern statements (only the last plays in Strudel)
    const hasStackOrLabels = /\bstack\s*\(/.test(code) || /^\s*\$[a-zA-Z0-9_]*\s*:/m.test(code);
    if (!hasStackOrLabels) {
      const topLevelPatternLines = code
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('//') && /^(?:s|sound|note|n|chord)\s*\(/.test(l));
      if (topLevelPatternLines.length > 1) {
        errors.push(
          `Found ${topLevelPatternLines.length} separate top-level patterns without stack(...) or "$:" labels. Strudel only plays the last expression—wrap them in stack(...) or prefix each with "$:" (e.g. "$drums: ..." and "$melody: ...").`
        );
      }
    }

    const lineCount = code.split('\n').length;
    const valid = errors.length === 0;
    const summary = valid
      ? `Valid Strudel code (${lineCount} line${lineCount === 1 ? '' : 's'}${warnings.length ? `, ${warnings.length} warning(s)` : ''}).`
      : `Found ${errors.length} error(s)${warnings.length ? ` and ${warnings.length} warning(s)` : ''}. Fix the reported lines and re-validate.`;

    return {
      ok: true,
      valid,
      errors,
      warnings,
      lineCount,
      summary,
    };
  }

  return {
    validateStrudelCode,
    validateMiniNotation,
  };
}));
