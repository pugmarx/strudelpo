(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./music_math'),
      require('./strudel_validator')
    );
  } else {
    root.StrudelTools = factory(
      root.StrudelMusicMath,
      root.StrudelValidator
    );
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (musicMathMod, validatorMod) {
  'use strict';

  const TOOL_DEFINITIONS = [
    {
      name: 'get_active_pattern',
      description: 'Reads the current Strudel live-coding pattern from the active strudel.cc browser tab.',
      parameters: {
        type: 'object',
        properties: {},
        required: [],
      },
    },
    {
      name: 'music_math',
      description: 'Performs exact music theory and rhythm calculations: bpm_to_cps, euclidean rhythm steps, musical scale notes, and chord voicings.',
      parameters: {
        type: 'object',
        properties: {
          mode: {
            type: 'string',
            enum: ['bpm_to_cps', 'euclidean', 'scale', 'chord'],
            description: 'Calculation mode to run.',
          },
          bpm: {
            type: 'number',
            description: 'Tempo in beats per minute (for bpm_to_cps).',
          },
          beats_per_cycle: {
            type: 'number',
            description: 'Beats per cycle (for bpm_to_cps, default 4).',
          },
          pulses: {
            type: 'integer',
            description: 'Number of active hits/pulses (for euclidean).',
          },
          steps: {
            type: 'integer',
            description: 'Total number of steps in the cycle (for euclidean).',
          },
          rotation: {
            type: 'integer',
            description: 'Optional step rotation offset (for euclidean, default 0).',
          },
          root: {
            type: 'string',
            description: 'Root note name, e.g. "C", "F#", "Bb" (for scale or chord).',
          },
          scale: {
            type: 'string',
            description: 'Scale name, e.g. "major", "minor", "dorian", "phrygian", "lydian", "mixolydian", "pentatonic_minor", "blues" (for scale).',
          },
          quality: {
            type: 'string',
            description: 'Chord quality, e.g. "major", "minor", "dim", "aug", "maj7", "min7", "7", "sus2", "sus4", "add9" (for chord).',
          },
          octave: {
            type: 'integer',
            description: 'Base octave 0-8 (for scale or chord, default 3).',
          },
          inversion: {
            type: 'integer',
            description: 'Chord inversion 0, 1, 2... (for chord, default 0).',
          },
        },
        required: ['mode'],
      },
    },
    {
      name: 'validate_strudel_code',
      description: 'Validates Strudel JavaScript and mini-notation code for balanced brackets, quotes, parens, and common syntax issues. Always call this before apply_to_strudel.',
      parameters: {
        type: 'object',
        properties: {
          code: {
            type: 'string',
            description: 'The Strudel code to validate.',
          },
        },
        required: ['code'],
      },
    },
    {
      name: 'apply_to_strudel',
      description: 'Writes verified Strudel code into the active strudel.cc editor and optionally triggers Play/Update.',
      parameters: {
        type: 'object',
        properties: {
          code: {
            type: 'string',
            description: 'The validated Strudel code to write into the editor.',
          },
          play: {
            type: 'boolean',
            description: 'Whether to trigger Play/Update after writing (default true).',
          },
        },
        required: ['code'],
      },
    },
  ];

  function waitForTabReady(tabId, timeoutMs = 12000) {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        chrome.tabs.onUpdated.removeListener(onUpdated);
        clearTimeout(timer);
        // Brief settle for Strudel's CodeMirror editor to mount
        setTimeout(resolve, 700);
      };
      const onUpdated = (updatedId, info) => {
        if (updatedId === tabId && info.status === 'complete') {
          finish();
        }
      };
      const timer = setTimeout(finish, timeoutMs);
      chrome.tabs.onUpdated.addListener(onUpdated);
    });
  }

  async function getActiveStrudelTab() {
    if (typeof chrome === 'undefined' || !chrome.tabs) {
      return { error: 'Chrome tabs API is not available in this environment.' };
    }

    const isStrudelUrl = (url) => Boolean(url && /^https:\/\/([^/]+\.)?strudel\.cc(\/|$)/i.test(url));

    const activeTabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const activeTab = activeTabs && activeTabs[0];
    if (activeTab && isStrudelUrl(activeTab.url)) {
      return { tab: activeTab };
    }

    // Switch to an already-open strudel.cc tab if present
    const existingTabs = await chrome.tabs.query({
      url: ['https://strudel.cc/*', 'https://*.strudel.cc/*'],
    });
    if (existingTabs && existingTabs.length > 0) {
      const target = existingTabs[0];
      await chrome.tabs.update(target.id, { active: true });
      if (target.windowId !== undefined) {
        await chrome.windows.update(target.windowId, { focused: true }).catch(() => {});
      }
      return { tab: target };
    }

    // Otherwise open https://strudel.cc/ automatically and wait for it to load
    try {
      const created = await chrome.tabs.create({ url: 'https://strudel.cc/', active: true });
      await waitForTabReady(created.id);
      const refreshed = await chrome.tabs.get(created.id).catch(() => created);
      return { tab: refreshed };
    } catch (err) {
      return {
        error: `Could not open https://strudel.cc/ automatically: ${err.message}`,
      };
    }
  }

  function pageReadStrudelEditor() {
    function findView(el) {
      if (!el) return null;
      const candidates = [el, el.closest('.cm-editor')];
      for (const node of candidates) {
        if (!node) continue;
        if (node.cmView && node.cmView.view) return node.cmView.view;
        if (node.cmTile && node.cmTile.root && node.cmTile.root.view) return node.cmTile.root.view;
        for (const key of Object.getOwnPropertyNames(node)) {
          try {
            const val = node[key];
            if (!val || typeof val !== 'object') continue;
            if (typeof val.dispatch === 'function' && val.state && val.state.doc) return val;
            if (val.view && typeof val.view.dispatch === 'function' && val.view.state && val.view.state.doc) return val.view;
            if (val.root && val.root.view && typeof val.root.view.dispatch === 'function') return val.root.view;
          } catch (_) {}
        }
      }
      return null;
    }

    const cmContent = document.querySelector('.cm-content');
    if (cmContent) {
      const view = findView(cmContent);
      if (view && view.state && view.state.doc) {
        const code = view.state.doc.toString();
        return { ok: true, code, source: 'codemirror6-view' };
      }

      const lines = Array.from(cmContent.querySelectorAll('.cm-line')).map((el) => el.textContent || '');
      if (lines.length > 0) {
        return { ok: true, code: lines.join('\n'), source: 'codemirror6-dom' };
      }
      return { ok: true, code: cmContent.innerText || '', source: 'codemirror6-text' };
    }

    const textarea = document.querySelector('textarea');
    if (textarea) {
      return { ok: true, code: textarea.value || '', source: 'textarea' };
    }

    return {
      ok: false,
      error: 'Could not locate the Strudel CodeMirror editor on this page. Make sure strudel.cc has finished loading.',
    };
  }

  function pageWriteStrudelEditor(code, shouldPlay) {
    function findView(el) {
      if (!el) return null;
      const candidates = [el, el.closest('.cm-editor')];
      for (const node of candidates) {
        if (!node) continue;
        if (node.cmView && node.cmView.view) return node.cmView.view;
        if (node.cmTile && node.cmTile.root && node.cmTile.root.view) return node.cmTile.root.view;
        for (const key of Object.getOwnPropertyNames(node)) {
          try {
            const val = node[key];
            if (!val || typeof val !== 'object') continue;
            if (typeof val.dispatch === 'function' && val.state && val.state.doc) return val;
            if (val.view && typeof val.view.dispatch === 'function' && val.view.state && val.view.state.doc) return val.view;
            if (val.root && val.root.view && typeof val.root.view.dispatch === 'function') return val.root.view;
          } catch (_) {}
        }
      }
      return null;
    }

    let applied = false;
    let method = 'none';

    const cmContent = document.querySelector('.cm-content');
    if (cmContent) {
      const view = findView(cmContent);

      if (view && typeof view.dispatch === 'function' && view.state && view.state.doc) {
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: code },
        });
        applied = true;
        method = 'codemirror6-dispatch';
      } else {
        // Fallback: Selection + beforeinput / execCommand
        cmContent.focus();
        const sel = window.getSelection();
        if (sel) {
          const range = document.createRange();
          range.selectNodeContents(cmContent);
          sel.removeAllRanges();
          sel.addRange(range);
        }
        const beforeEvt = new InputEvent('beforeinput', {
          inputType: 'insertReplacementText',
          data: code,
          bubbles: true,
          cancelable: true,
        });
        cmContent.dispatchEvent(beforeEvt);

        const currentDom = Array.from(cmContent.querySelectorAll('.cm-line'))
          .map((el) => el.textContent || '')
          .join('\n');
        if (currentDom.trim() === code.trim()) {
          applied = true;
          method = 'beforeinput';
        } else {
          document.execCommand('selectAll', false, null);
          document.execCommand('insertText', false, code);
          const afterExec = Array.from(cmContent.querySelectorAll('.cm-line'))
            .map((el) => el.textContent || '')
            .join('\n');
          if (afterExec.trim() === code.trim()) {
            applied = true;
            method = 'execCommand';
          }
        }
      }

      if (!applied) {
        return {
          ok: false,
          error: 'Could not update the Strudel editor content (CodeMirror view not found and DOM input was ignored). Click inside the strudel.cc editor once and try again.',
        };
      }
    } else {
      const textarea = document.querySelector('textarea');
      if (textarea) {
        textarea.value = code;
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
        applied = true;
        method = 'textarea';
      }
    }

    if (!applied) {
      return {
        ok: false,
        error: 'Could not find the Strudel editor (.cm-content or textarea) to write code.',
      };
    }

    let played = false;
    let playMethod = 'none';

    if (shouldPlay) {
      const buttons = Array.from(document.querySelectorAll('button'));
      const isVisible = (b) => b && !b.disabled && b.offsetParent !== null;
      const updateBtn = buttons.find((b) => {
        const label = ((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '') + ' ' + (b.textContent || '')).toLowerCase();
        return label.includes('update') && isVisible(b);
      });

      const playBtn = buttons.find((b) => {
        const label = ((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '') + ' ' + (b.textContent || '')).toLowerCase();
        return /\bplay\b/.test(label) && isVisible(b);
      });

      if (updateBtn) {
        updateBtn.click();
        played = true;
        playMethod = 'update-button';
      } else if (playBtn) {
        playBtn.click();
        played = true;
        playMethod = 'play-button';
      } else if (cmContent) {
        // Ctrl+Enter / Cmd+Enter evaluates and plays/updates in Strudel
        cmContent.focus();
        const isMac = navigator.platform.toUpperCase().includes('MAC');
        const evt = new KeyboardEvent('keydown', {
          key: 'Enter',
          code: 'Enter',
          keyCode: 13,
          which: 13,
          ctrlKey: !isMac,
          metaKey: isMac,
          bubbles: true,
          cancelable: true,
        });
        cmContent.dispatchEvent(evt);
        played = true;
        playMethod = 'ctrl-enter';
      }
    }

    return {
      ok: true,
      applied: true,
      method,
      played,
      playMethod,
    };
  }

  async function getActivePattern() {
    const tabRes = await getActiveStrudelTab();
    if (tabRes.error) {
      return { ok: false, error: tabRes.error };
    }

    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tabRes.tab.id },
        world: 'MAIN',
        func: pageReadStrudelEditor,
      });
      const res = results && results[0] && results[0].result;
      if (!res || !res.ok) {
        return {
          ok: false,
          error: (res && res.error) || 'Failed to read Strudel editor.',
        };
      }
      return {
        ok: true,
        url: tabRes.tab.url,
        code: res.code,
        lineCount: res.code ? res.code.split('\n').length : 0,
        source: res.source,
      };
    } catch (err) {
      return {
        ok: false,
        error: `Script execution error on strudel.cc: ${err.message}`,
      };
    }
  }

  async function applyToStrudel(params) {
    if (!params || typeof params.code !== 'string' || !params.code.trim()) {
      return {
        ok: false,
        error: 'Parameter "code" must be a non-empty string.',
      };
    }

    const validation = validatorMod.validateStrudelCode({ code: params.code });
    if (!validation.valid) {
      return {
        ok: false,
        error: 'Code failed validation and was NOT applied. Fix the errors and re-validate first.',
        validation,
      };
    }

    const tabRes = await getActiveStrudelTab();
    if (tabRes.error) {
      return { ok: false, error: tabRes.error };
    }

    const shouldPlay = params.play !== undefined ? Boolean(params.play) : true;

    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tabRes.tab.id },
        world: 'MAIN',
        func: pageWriteStrudelEditor,
        args: [params.code, shouldPlay],
      });
      const res = results && results[0] && results[0].result;
      if (!res || !res.ok) {
        return {
          ok: false,
          error: (res && res.error) || 'Failed to write code to Strudel editor.',
        };
      }
      return res;
    } catch (err) {
      return {
        ok: false,
        error: `Failed to apply code to strudel.cc: ${err.message}`,
      };
    }
  }

  function mergeFxIntoCode(code, fx) {
    const cleaned = (code || '')
      .replace(/\s*\/\*\[FX\]\*\/(?:\.(?:room|delay|lpf|gain)\([^)]*\))+/g, '')
      .replace(/\n*\/\/\s*\[FX\]\s*\nall\(x\s*=>\s*x[^\n]*\)\n?/g, '\n')
      .trim();

    if (!fx || typeof fx !== 'object') {
      return cleaned;
    }

    const mods = [];
    if (Number(fx.room) > 0.005) {
      mods.push(`.room(${Number(fx.room).toFixed(2)})`);
    }
    if (Number(fx.delay) > 0.005) {
      mods.push(`.delay(${Number(fx.delay).toFixed(2)})`);
    }
    if (Number(fx.lpf) > 0 && Number(fx.lpf) < 7950) {
      mods.push(`.lpf(${Math.round(Number(fx.lpf))})`);
    }
    if (fx.gain !== undefined && Math.abs(Number(fx.gain) - 1) > 0.01) {
      mods.push(`.gain(${Number(fx.gain).toFixed(2)})`);
    }

    if (mods.length === 0 || !cleaned) {
      return cleaned;
    }

    const hasDollarLabels = /^\s*\$[a-zA-Z0-9_]*\s*:/m.test(cleaned);
    if (hasDollarLabels) {
      return `// [FX]\nall(x => x${mods.join('')})\n${cleaned}`;
    }

    // Chain directly onto the final pattern expression so Strudel REPL still evaluates it
    return `${cleaned}/*[FX]*/${mods.join('')}`;
  }

  function pageTransportAction(action) {
    const buttons = Array.from(document.querySelectorAll('button'));
    const findBtn = (regex) =>
      buttons.find((b) => {
        const label = (
          (b.getAttribute('aria-label') || '') +
          ' ' +
          (b.getAttribute('title') || '') +
          ' ' +
          (b.textContent || '')
        ).toLowerCase();
        return regex.test(label);
      });

    const cmContent = document.querySelector('.cm-content');

    if (action === 'stop') {
      const stopBtn = findBtn(/\bstop\b/);
      if (stopBtn && !stopBtn.disabled) {
        stopBtn.click();
        return { ok: true, action: 'stop', method: 'stop-button' };
      }
      if (cmContent) {
        cmContent.focus();
        const isMac = navigator.platform.toUpperCase().includes('MAC');
        cmContent.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: '.',
            code: 'Period',
            ctrlKey: !isMac,
            metaKey: isMac,
            bubbles: true,
            cancelable: true,
          })
        );
        return { ok: true, action: 'stop', method: 'ctrl-period' };
      }
      return { ok: false, error: 'Could not find Stop button or Strudel editor.' };
    }

    // action === 'play'
    const updateBtn = findBtn(/\bupdate\b/);
    if (updateBtn && !updateBtn.disabled) {
      updateBtn.click();
      return { ok: true, action: 'play', method: 'update-button' };
    }
    const playBtn = findBtn(/\bplay\b/);
    if (playBtn && !playBtn.disabled) {
      playBtn.click();
      return { ok: true, action: 'play', method: 'play-button' };
    }
    if (cmContent) {
      cmContent.focus();
      const isMac = navigator.platform.toUpperCase().includes('MAC');
      cmContent.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          code: 'Enter',
          keyCode: 13,
          which: 13,
          ctrlKey: !isMac,
          metaKey: isMac,
          bubbles: true,
          cancelable: true,
        })
      );
      return { ok: true, action: 'play', method: 'ctrl-enter' };
    }
    return { ok: false, error: 'Could not find Play/Update button or Strudel editor.' };
  }

  async function controlStrudel({ action, fx }) {
    const tabRes = await getActiveStrudelTab();
    if (tabRes.error) {
      return { ok: false, error: tabRes.error };
    }

    if (action === 'play' || action === 'stop') {
      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: tabRes.tab.id },
          world: 'MAIN',
          func: pageTransportAction,
          args: [action],
        });
        return (results && results[0] && results[0].result) || { ok: false, error: 'No result.' };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    }

    const current = await getActivePattern();
    if (!current.ok) {
      return current;
    }

    let nextCode = current.code || '';
    if (action === 'tempo_half' || action === 'tempo_double') {
      const factor = action === 'tempo_half' ? 0.5 : 2;
      const cpsRegex = /\bsetcps\s*\(\s*([0-9]*\.?[0-9]+)\s*\)/;
      if (cpsRegex.test(nextCode)) {
        nextCode = nextCode.replace(cpsRegex, (_, val) => {
          const scaled = Number((Number(val) * factor).toFixed(6));
          return `setcps(${scaled})`;
        });
      } else {
        const fallbackCps = Number((0.5 * factor).toFixed(6));
        nextCode = `setcps(${fallbackCps})\n${nextCode}`;
      }
    } else if (action === 'apply_fx') {
      nextCode = mergeFxIntoCode(nextCode, fx);
    } else {
      return { ok: false, error: `Unknown control action "${action}".` };
    }

    return await applyToStrudel({ code: nextCode, play: true });
  }

  async function executeTool(name, args) {
    const safeArgs = args && typeof args === 'object' ? args : {};
    switch (name) {
      case 'get_active_pattern':
        return await getActivePattern();
      case 'music_math':
        return musicMathMod.musicMath(safeArgs);
      case 'validate_strudel_code':
        return validatorMod.validateStrudelCode(safeArgs);
      case 'apply_to_strudel':
        return await applyToStrudel(safeArgs);
      default:
        return {
          ok: false,
          error: `Unknown tool "${name}". Available tools: get_active_pattern, music_math, validate_strudel_code, apply_to_strudel.`,
        };
    }
  }

  return {
    TOOL_DEFINITIONS,
    executeTool,
    getActivePattern,
    applyToStrudel,
    controlStrudel,
    mergeFxIntoCode,
  };
}));
