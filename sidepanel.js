(function () {
  'use strict';

  const DEFAULT_SETTINGS = {
    provider: 'gemini',
    geminiModel: 'gemini-3.5-flash-lite',
    geminiApiKey: '',
    ollamaModel: 'llama3.2',
    ollamaUrl: 'http://localhost:11434',
    showTools: true,
  };

  let settings = { ...DEFAULT_SETTINGS };
  let history = [];
  let isRunning = false;

  const settingsBtn = document.getElementById('settingsBtn');
  const homeBtn = document.getElementById('homeBtn');
  const clearBtn = document.getElementById('clearBtn');
  const showToolsToggle = document.getElementById('showToolsToggle');
  const settingsPanel = document.getElementById('settingsPanel');
  const providerSelect = document.getElementById('providerSelect');
  const geminiFields = document.getElementById('geminiFields');
  const ollamaFields = document.getElementById('ollamaFields');
  const geminiModelInput = document.getElementById('geminiModelInput');
  const geminiKeyInput = document.getElementById('geminiKeyInput');
  const ollamaModelInput = document.getElementById('ollamaModelInput');
  const ollamaUrlInput = document.getElementById('ollamaUrlInput');
  const saveSettingsBtn = document.getElementById('saveSettingsBtn');
  const settingsStatus = document.getElementById('settingsStatus');
  const chatLog = document.getElementById('chatLog');
  const promptInput = document.getElementById('promptInput');
  const sendBtn = document.getElementById('sendBtn');
  const lcdBar = document.getElementById('lcdBar');
  const lcdGlyph = document.getElementById('lcdGlyph');
  const lcdLabel = document.getElementById('lcdLabel');
  const playBtn = document.getElementById('playBtn');
  const stopBtn = document.getElementById('stopBtn');
  const halfBtn = document.getElementById('halfBtn');
  const doubleBtn = document.getElementById('doubleBtn');
  const fxToggleBtn = document.getElementById('fxToggleBtn');
  const fxDot = document.getElementById('fxDot');
  const fxPanel = document.getElementById('fxPanel');
  const fxRoom = document.getElementById('fxRoom');
  const fxDelay = document.getElementById('fxDelay');
  const fxLpf = document.getElementById('fxLpf');
  const fxGain = document.getElementById('fxGain');
  const fxRoomVal = document.getElementById('fxRoomVal');
  const fxDelayVal = document.getElementById('fxDelayVal');
  const fxLpfVal = document.getElementById('fxLpfVal');
  const fxGainVal = document.getElementById('fxGainVal');
  const fxResetBtn = document.getElementById('fxResetBtn');

  // Crisp 12x12 pixel-art SVG paths (Teenage Engineering K.O. LCD style)
  const PIXEL_GLYPHS = {
    idle: '<rect x="2" y="5" width="2" height="2"/><rect x="5" y="5" width="2" height="2"/><rect x="8" y="5" width="2" height="2"/>',
    thinking: '<rect x="1" y="7" width="2" height="3"/><rect x="4" y="4" width="2" height="6"/><rect x="7" y="2" width="2" height="8"/><rect x="10" y="5" width="1" height="5"/>',
    read: '<rect x="2" y="2" width="8" height="1"/><rect x="2" y="5" width="6" height="1"/><rect x="2" y="8" width="8" height="1"/><rect x="2" y="2" width="1" height="8"/>',
    math: '<rect x="2" y="2" width="3" height="1"/><rect x="3" y="1" width="1" height="3"/><rect x="7" y="2" width="3" height="1"/><rect x="2" y="8" width="3" height="1"/><rect x="7" y="7" width="3" height="1"/><rect x="7" y="9" width="3" height="1"/>',
    validate: '<rect x="2" y="6" width="2" height="2"/><rect x="4" y="8" width="2" height="2"/><rect x="6" y="6" width="2" height="2"/><rect x="8" y="4" width="2" height="2"/><rect x="9" y="2" width="2" height="2"/>',
    apply: '<rect x="2" y="2" width="8" height="8"/><rect x="4" y="4" width="4" height="2" fill="#96a488"/><rect x="4" y="7" width="4" height="2" fill="#96a488"/>',
    play: '<rect x="3" y="2" width="2" height="8"/><rect x="5" y="3" width="2" height="6"/><rect x="7" y="4" width="2" height="4"/><rect x="9" y="5" width="1" height="2"/>',
    error: '<rect x="2" y="2" width="2" height="2"/><rect x="8" y="2" width="2" height="2"/><rect x="4" y="4" width="4" height="4"/><rect x="2" y="8" width="2" height="2"/><rect x="8" y="8" width="2" height="2"/>',
  };

  // 4-frame 12x12 PO pixel beat-bot animation during playback
  const PLAY_FRAMES = [
    '<rect x="4" y="2" width="4" height="3"/><rect x="3" y="5" width="6" height="4"/><rect x="2" y="6" width="1" height="2"/><rect x="9" y="6" width="1" height="2"/><rect x="4" y="9" width="1" height="2"/><rect x="7" y="9" width="1" height="2"/>',
    '<rect x="4" y="1" width="4" height="3"/><rect x="3" y="4" width="6" height="4"/><rect x="1" y="4" width="2" height="2"/><rect x="9" y="4" width="2" height="2"/><rect x="4" y="8" width="1" height="3"/><rect x="7" y="8" width="1" height="3"/>',
    '<rect x="4" y="2" width="4" height="3"/><rect x="3" y="5" width="6" height="4"/><rect x="2" y="7" width="1" height="2"/><rect x="9" y="5" width="1" height="2"/><rect x="3" y="9" width="2" height="2"/><rect x="7" y="9" width="2" height="2"/>',
    '<rect x="4" y="1" width="4" height="3"/><rect x="3" y="4" width="6" height="4"/><rect x="2" y="3" width="1" height="2"/><rect x="9" y="6" width="1" height="2"/><rect x="4" y="8" width="1" height="2"/><rect x="7" y="9" width="1" height="2"/>',
  ];

  let lcdResetTimer = null;
  let lcdSpriteTimer = null;
  let lastKnownBpm = null;

  function stopSpriteAnim() {
    if (lcdSpriteTimer) {
      clearInterval(lcdSpriteTimer);
      lcdSpriteTimer = null;
    }
  }

  function formatLiveReadout() {
    const parts = [];
    if (lastKnownBpm) {
      parts.push(`${lastKnownBpm} BPM`);
    } else {
      parts.push('LIVE');
    }
    if (Number(fxState.room) > 0.005) parts.push(`RM ${Number(fxState.room).toFixed(2)}`);
    if (Number(fxState.delay) > 0.005) parts.push(`DL ${Number(fxState.delay).toFixed(2)}`);
    if (Number(fxState.lpf) < 7950) {
      const lpfVal = Number(fxState.lpf);
      parts.push(`LPF ${lpfVal >= 1000 ? (lpfVal / 1000).toFixed(1) + 'k' : lpfVal}`);
    }
    if (Math.abs(Number(fxState.gain) - 1) > 0.01) parts.push(`GN ${Number(fxState.gain).toFixed(2)}`);
    if (parts.length === 1 && lastKnownBpm) {
      parts.push('DRY');
    }
    return parts.join(' · ');
  }

  function setLcdState(state, label, glyphKey) {
    if (!lcdBar) return;
    if (lcdResetTimer) {
      clearTimeout(lcdResetTimer);
      lcdResetTimer = null;
    }
    stopSpriteAnim();

    lcdBar.dataset.state = state;
    lcdLabel.textContent = label;
    lcdLabel.classList.toggle('scrolling', state === 'playing' && label.length > 14);

    if (state === 'playing') {
      let frameIdx = 0;
      lcdGlyph.innerHTML = PLAY_FRAMES[0];
      lcdSpriteTimer = setInterval(() => {
        frameIdx = (frameIdx + 1) % PLAY_FRAMES.length;
        lcdGlyph.innerHTML = PLAY_FRAMES[frameIdx];
      }, 600);
    } else {
      lcdGlyph.innerHTML = PIXEL_GLYPHS[glyphKey] || PIXEL_GLYPHS.idle;
    }
  }

  async function refreshLiveLcd() {
    try {
      const active = await window.StrudelTools.getActivePattern();
      if (active && active.ok && typeof active.code === 'string') {
        const match = active.code.match(/\bsetcps\s*\(\s*([0-9]*\.?[0-9]+)\s*\)/);
        if (match) {
          lastKnownBpm = Math.round(Number(match[1]) * 60 * 4);
        }
      }
    } catch (_) {
      // Keep last known BPM
    }
    setLcdState('playing', formatLiveReadout(), 'play');
  }

  function mapToolToLcd(name) {
    switch (name) {
      case 'get_active_pattern':
        return { label: 'READ', glyph: 'read' };
      case 'music_math':
        return { label: 'MATH', glyph: 'math' };
      case 'validate_strudel_code':
        return { label: 'CHECK', glyph: 'validate' };
      case 'apply_to_strudel':
        return { label: 'WRITE', glyph: 'apply' };
      default:
        return { label: 'TOOL', glyph: 'thinking' };
    }
  }

  function syncProviderFields() {
    const isGemini = providerSelect.value === 'gemini';
    geminiFields.classList.toggle('hidden', !isGemini);
    ollamaFields.classList.toggle('hidden', isGemini);
  }

  function applyToolsVisibility(show) {
    document.body.classList.toggle('hide-tools', !show);
    if (showToolsToggle) {
      showToolsToggle.checked = Boolean(show);
    }
  }

  function loadSettings() {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(DEFAULT_SETTINGS, (stored) => {
        settings = { ...DEFAULT_SETTINGS, ...stored };
        providerSelect.value = settings.provider;
        geminiModelInput.value = settings.geminiModel;
        geminiKeyInput.value = settings.geminiApiKey;
        ollamaModelInput.value = settings.ollamaModel;
        ollamaUrlInput.value = settings.ollamaUrl;
        applyToolsVisibility(settings.showTools !== false);
        syncProviderFields();
      });
    }
  }

  function saveSettings() {
    settings = {
      provider: providerSelect.value,
      geminiModel: geminiModelInput.value.trim() || DEFAULT_SETTINGS.geminiModel,
      geminiApiKey: geminiKeyInput.value.trim(),
      ollamaModel: ollamaModelInput.value.trim() || DEFAULT_SETTINGS.ollamaModel,
      ollamaUrl: ollamaUrlInput.value.trim() || DEFAULT_SETTINGS.ollamaUrl,
    };

    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set(settings, () => {
        settingsStatus.textContent = 'Saved';
        setTimeout(() => {
          settingsStatus.textContent = '';
        }, 1500);
      });
    }
  }

  function clearEmptyState() {
    const empty = chatLog.querySelector('.empty-state');
    if (empty) {
      empty.remove();
    }
  }

  function scrollToBottom() {
    chatLog.scrollTop = chatLog.scrollHeight;
  }

  function appendMessage(className, text) {
    clearEmptyState();
    const div = document.createElement('div');
    div.className = `msg ${className}`;
    div.textContent = text;
    chatLog.appendChild(div);
    scrollToBottom();
    return div;
  }

  function appendToolCard(kind, title, badge, payload) {
    clearEmptyState();
    const card = document.createElement('div');
    card.className = `tool-card ${kind}`;

    const header = document.createElement('div');
    header.className = 'tool-header';
    const titleSpan = document.createElement('span');
    titleSpan.textContent = title;
    const badgeSpan = document.createElement('span');
    badgeSpan.textContent = badge;
    header.appendChild(titleSpan);
    header.appendChild(badgeSpan);

    const body = document.createElement('pre');
    body.className = 'tool-body';
    body.textContent = JSON.stringify(payload, null, 2);

    card.appendChild(header);
    card.appendChild(body);
    chatLog.appendChild(card);
    scrollToBottom();
  }

  async function handleSend() {
    const query = promptInput.value.trim();
    if (!query || isRunning) {
      return;
    }

    isRunning = true;
    sendBtn.disabled = true;
    promptInput.value = '';

    // Clear previous turn's behind-the-scenes tool calls/thoughts so the log stays focused
    chatLog
      .querySelectorAll('.tool-card, .msg-thought, .msg-status')
      .forEach((el) => el.remove());

    appendMessage('msg-user', query);

    let statusEl = null;
    const removeStatus = () => {
      if (statusEl && statusEl.parentNode) {
        statusEl.parentNode.removeChild(statusEl);
      }
      statusEl = null;
    };

    try {
      // Always read the live strudel.cc editor so manual user edits are never overwritten
      let promptForAgent = query;
      try {
        const active = await window.StrudelTools.getActivePattern();
        if (active && active.ok && typeof active.code === 'string' && active.code.trim()) {
          promptForAgent =
            `${query}\n\n` +
            `[Current code in strudel.cc editor — treat this as the latest source of truth, including any manual edits:]\n` +
            `\`\`\`js\n${active.code}\n\`\`\``;
        }
      } catch (_) {
        // Proceed with raw query if tab isn't readable yet
      }

      await window.StrudelAgentLoop.runAgentLoop({
        provider: settings.provider,
        settings,
        userQuery: promptForAgent,
        history,
        callGemini: window.LLMClients.callGemini,
        callOllama: window.LLMClients.callOllama,
        executeTool: window.StrudelTools.executeTool,
        toolDefinitions: window.StrudelTools.TOOL_DEFINITIONS,
        onEvent: (evt) => {
          if (evt.type === 'llm_start') {
            removeStatus();
            statusEl = appendMessage('msg-status', `Turn ${evt.turn}: Thinking...`);
            setLcdState('thinking', `THINK T${evt.turn}`, 'thinking');
          } else if (evt.type === 'assistant_thought') {
            removeStatus();
            appendMessage('msg-thought', evt.text);
          } else if (evt.type === 'tool_call') {
            removeStatus();
            const meta = mapToolToLcd(evt.name);
            setLcdState('tool', meta.label, meta.glyph);
            appendToolCard(
              'tool-card-call',
              `Tool Call: ${evt.name}`,
              `turn ${evt.turn}`,
              evt.args || {}
            );
          } else if (evt.type === 'tool_result') {
            const ok = evt.result && evt.result.ok !== false && evt.result.valid !== false;
            if (evt.name === 'apply_to_strudel' && ok && evt.result.played) {
              refreshLiveLcd();
            } else if (!ok) {
              setLcdState('error', 'ERR', 'error');
            }
            appendToolCard(
              ok ? 'tool-card-result-ok' : 'tool-card-result-err',
              `Tool Result: ${evt.name}`,
              ok ? 'ok' : 'error',
              evt.result
            );
          } else if (evt.type === 'final_answer') {
            removeStatus();
            appendMessage('msg-assistant', evt.text);
            if (lcdBar && lcdBar.dataset.state !== 'playing') {
              setLcdState('idle', 'RDY', 'idle');
            }
          } else if (evt.type === 'error') {
            removeStatus();
            appendMessage('msg-error', evt.message);
            setLcdState('error', 'ERR', 'error');
          }
        },
      });
    } catch (err) {
      removeStatus();
      appendMessage('msg-error', err.message || String(err));
      setLcdState('error', 'ERR', 'error');
    } finally {
      removeStatus();
      isRunning = false;
      sendBtn.disabled = false;
      promptInput.focus();
    }
  }

  if (showToolsToggle) {
    showToolsToggle.addEventListener('change', () => {
      const show = showToolsToggle.checked;
      settings.showTools = show;
      applyToolsVisibility(show);
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ showTools: show });
      }
    });
  }

  settingsBtn.addEventListener('click', () => {
    settingsPanel.classList.toggle('hidden');
  });

  providerSelect.addEventListener('change', () => {
    syncProviderFields();
  });

  saveSettingsBtn.addEventListener('click', saveSettings);

  const SUGGESTION_CATEGORIES = (window.StrudelPresets && window.StrudelPresets.PRESET_CATEGORIES) || [];

  async function loadPreset(item) {
    if (isRunning) return;
    isRunning = true;
    sendBtn.disabled = true;
    setLcdState('tool', 'WRITE', 'apply');

    try {
      const codeWithFx = window.StrudelTools.mergeFxIntoCode(item.code, fxState);
      const res = await window.StrudelTools.applyToStrudel({ code: codeWithFx, play: true });
      if (res && res.ok) {
        appendMessage('msg-user', `Load preset: ${item.title}`);
        appendMessage(
          'msg-assistant',
          `Loaded "${item.title}" to strudel.cc. Ask me to tweak, layer, or remix anything!`
        );
        if (settings.provider === 'gemini') {
          history.push(
            { role: 'user', parts: [{ text: `Loaded preset: ${item.title}` }] },
            { role: 'model', parts: [{ text: `Loaded "${item.title}" with code:\n${codeWithFx}` }] }
          );
        } else {
          history.push(
            { role: 'user', content: `Loaded preset: ${item.title}` },
            { role: 'assistant', content: `Loaded "${item.title}" with code:\n${codeWithFx}` }
          );
        }
        await refreshLiveLcd();
      } else {
        setLcdState('error', 'ERR', 'error');
        appendMessage('msg-error', (res && res.error) || 'Failed to load preset to strudel.cc.');
      }
    } catch (err) {
      setLcdState('error', 'ERR', 'error');
      appendMessage('msg-error', err.message || String(err));
    } finally {
      isRunning = false;
      sendBtn.disabled = false;
      promptInput.focus();
    }
  }

  function renderEmptyState(headingText) {
    chatLog.innerHTML = '';
    const wrapper = document.createElement('div');
    wrapper.className = 'empty-state';

    const intro = document.createElement('div');
    intro.textContent = headingText || 'Pick a preset or ask Strudel PO to compose:';
    wrapper.appendChild(intro);

    const list = document.createElement('div');
    list.className = 'suggestions';

    SUGGESTION_CATEGORIES.forEach((category, idx) => {
      const group = document.createElement('details');
      group.className = 'suggestion-group';
      if (idx === 0) {
        group.open = true;
      }

      const heading = document.createElement('summary');
      heading.className = 'suggestion-section-title';
      heading.textContent = `${category.label} (${category.items.length})`;
      group.appendChild(heading);

      const itemsWrap = document.createElement('div');
      itemsWrap.className = 'suggestion-items';

      for (const item of category.items) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'suggestion-btn';

        const title = document.createElement('span');
        title.className = 'suggestion-title';
        title.textContent = item.title;

        const desc = document.createElement('span');
        desc.className = 'suggestion-desc';
        desc.textContent = item.desc;

        btn.appendChild(title);
        btn.appendChild(desc);
        btn.addEventListener('click', () => loadPreset(item));

        itemsWrap.appendChild(btn);
      }

      group.appendChild(itemsWrap);
      list.appendChild(group);
    });

    wrapper.appendChild(list);
    chatLog.appendChild(wrapper);
  }

  homeBtn.addEventListener('click', () => {
    if (isRunning) return;
    history = [];
    renderEmptyState();
  });

  clearBtn.addEventListener('click', () => {
    if (isRunning) return;
    history = [];
    setLcdState('idle', 'RDY', 'idle');
    renderEmptyState('Conversation cleared. Pick a starter beat or type your own:');
  });

  sendBtn.addEventListener('click', handleSend);

  promptInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  });

  // --- Minimalist PO Transport & Global FX Controls ---
  const DEFAULT_FX = { room: 0, delay: 0, lpf: 8000, gain: 1 };
  let fxState = { ...DEFAULT_FX };
  let fxDebounceTimer = null;

  function isFxActive(fx) {
    return (
      Number(fx.room) > 0.005 ||
      Number(fx.delay) > 0.005 ||
      Number(fx.lpf) < 7950 ||
      Math.abs(Number(fx.gain) - 1) > 0.01
    );
  }

  function syncFxUI() {
    fxRoom.value = fxState.room;
    fxDelay.value = fxState.delay;
    fxLpf.value = fxState.lpf;
    fxGain.value = fxState.gain;
    fxRoomVal.textContent = Number(fxState.room).toFixed(2);
    fxDelayVal.textContent = Number(fxState.delay).toFixed(2);
    fxLpfVal.textContent = String(Math.round(Number(fxState.lpf)));
    fxGainVal.textContent = Number(fxState.gain).toFixed(2);
    if (fxDot) {
      fxDot.classList.toggle('hidden', !isFxActive(fxState));
    }
  }

  async function runHardwareAction(action, lcdLabelText, lcdStateName, lcdGlyphKey) {
    const res = await window.StrudelTools.controlStrudel({ action, fx: fxState });
    if (res && res.ok) {
      if (action === 'play' || action === 'tempo_half' || action === 'tempo_double' || action === 'apply_fx') {
        await refreshLiveLcd();
      } else {
        setLcdState(lcdStateName, lcdLabelText, lcdGlyphKey);
      }
    } else {
      setLcdState('error', 'ERR', 'error');
      appendMessage('msg-error', (res && res.error) || `Action "${action}" failed.`);
    }
  }

  function scheduleFxApply() {
    syncFxUI();
    if (fxDebounceTimer) {
      clearTimeout(fxDebounceTimer);
    }
    fxDebounceTimer = setTimeout(() => {
      runHardwareAction('apply_fx', 'FX ON', 'tool', 'apply');
    }, 150);
  }

  playBtn.addEventListener('click', () => runHardwareAction('play', 'LIVE', 'playing', 'play'));
  stopBtn.addEventListener('click', () => runHardwareAction('stop', 'STOP', 'idle', 'idle'));
  halfBtn.addEventListener('click', () => runHardwareAction('tempo_half', '0.5X', 'tool', 'math'));
  doubleBtn.addEventListener('click', () => runHardwareAction('tempo_double', '2.0X', 'tool', 'math'));

  fxToggleBtn.addEventListener('click', () => {
    const hidden = fxPanel.classList.toggle('hidden');
    fxToggleBtn.classList.toggle('active', !hidden);
  });

  [fxRoom, fxDelay, fxLpf, fxGain].forEach((slider) => {
    slider.addEventListener('input', () => {
      fxState = {
        room: Number(fxRoom.value),
        delay: Number(fxDelay.value),
        lpf: Number(fxLpf.value),
        gain: Number(fxGain.value),
      };
      scheduleFxApply();
    });
  });

  fxResetBtn.addEventListener('click', () => {
    fxState = { ...DEFAULT_FX };
    syncFxUI();
    runHardwareAction('apply_fx', 'FX CLR', 'idle', 'idle');
  });

  syncFxUI();

  setLcdState('idle', 'RDY', 'idle');
  renderEmptyState();
  loadSettings();
})();
