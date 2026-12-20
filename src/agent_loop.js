(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.StrudelAgentLoop = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SYSTEM_PROMPT = [
    'You are Strudel PO, an expert live-coding music assistant for strudel.cc.',
    'You have 4 tools:',
    '1. get_active_pattern(): Read the current Strudel code from the active strudel.cc tab.',
    '2. music_math({ mode, ... }): Compute exact bpm_to_cps, euclidean rhythms, musical scales, and chords.',
    '3. validate_strudel_code({ code }): Check brackets, quotes, parens, and Strudel mini-notation syntax.',
    '4. apply_to_strudel({ code, play }): Write verified code to strudel.cc and optionally trigger Play/Update.',
    '',
    'Workflow rules:',
    '- NEVER just explain what to do or paste Strudel code for the user to copy—always use your tools to read, validate, and apply changes directly to strudel.cc.',
    '- When modifying or building on the user\'s current music, call get_active_pattern() first.',
    '- Use music_math() whenever exact CPS, Euclidean rhythms, scales, or chord notes are needed.',
    '- Always call validate_strudel_code({ code }) before calling apply_to_strudel({ code, play }).',
    '- If validation returns errors, fix the code and re-validate before applying.',
    '- Strudel audio & syntax rules:',
    '  * Multiple layers MUST be combined inside stack(...) or labeled at top level with $: (never put $label: inside stack(...)).',
    '  * Every note(...) or n(...) pattern MUST specify a sound/synth with .s("...") or .sound("...") (e.g. .s("piano"), .s("triangle"), .s("sawtooth")).',
    '  * Euclidean rhythms go INSIDE quotes, e.g. s("hh(5,16)") — never bare (5,16) in JavaScript.',
    '  * Use standard drum names ("bd", "sd", "hh", "oh", "cp") and chord notes like note("[f3,ab3,c4,eb4]").s("piano").',
    '- Musicality & human-feel rules (avoid static 1-bar loops!):',
    '  * Build DJ-style multi-bar arrangements using <...> phrasing and .mask("<0 0 1 1>") or .slow(2)/slow(4) so instruments enter and layer over time (e.g. start with piano/chords or bass+kick, then bring in hats/melody).',
    '  * Add human velocity and micro-variation: use .gain(rand.range(0.6, 0.95)) or rhythmic accents like .gain("<0.9 0.65 0.8 0.7>"), ghost notes, and subtle pan/stereo movement.',
    '  * Add bar-to-bar evolution: use .every(4, x => ...), .sometimesBy(0.2, x => ...), or .lpf(sine.range(500, 2600).slow(8)) so the groove breathes and never feels repetitive.',
    '- Keep explanations concise and musical.',
  ].join('\n');

  async function runAgentLoop({
    provider,
    settings,
    userQuery,
    history,
    onEvent,
    callGemini,
    callOllama,
    executeTool,
    toolDefinitions,
    maxTurns = 10,
  }) {
    const emit = typeof onEvent === 'function' ? onEvent : () => {};
    const activeHistory = Array.isArray(history) ? history : [];

    // Append user query in provider-specific format
    if (provider === 'gemini') {
      activeHistory.push({ role: 'user', parts: [{ text: userQuery }] });
    } else {
      activeHistory.push({ role: 'user', content: userQuery });
    }

    let nudgedToolUse = false;
    let usedAnyTool = false;
    let appliedToStrudel = false;

    for (let turn = 1; turn <= maxTurns; turn++) {
      emit({ type: 'llm_start', turn });

      const response =
        provider === 'gemini'
          ? await callGemini({
              apiKey: settings.geminiApiKey,
              model: settings.geminiModel,
              systemPrompt: SYSTEM_PROMPT,
              history: activeHistory,
              toolDefinitions,
            })
          : await callOllama({
              baseUrl: settings.ollamaUrl,
              model: settings.ollamaModel,
              systemPrompt: SYSTEM_PROMPT,
              history: activeHistory,
              toolDefinitions,
            });

      activeHistory.push(response.rawAssistantMessage);

      const hasTools = Array.isArray(response.toolCalls) && response.toolCalls.length > 0;
      if (!hasTools) {
        const finalText = response.text || '(No response text)';
        const hasCodeBlock = /```/.test(finalText);
        const looksLikeUnappliedCode =
          provider === 'ollama' &&
          !appliedToStrudel &&
          !nudgedToolUse &&
          turn < maxTurns &&
          (hasCodeBlock || (!usedAnyTool && /\b(?:stack|note|s|sound|setcps)\s*\(/.test(finalText)));

        if (looksLikeUnappliedCode) {
          nudgedToolUse = true;
          emit({ type: 'assistant_thought', text: finalText, turn });
          activeHistory.push({
            role: 'user',
            content:
              'Do not reply with code blocks or instructions. Call the tools now: validate_strudel_code({ code }) and then apply_to_strudel({ code, play: true }).',
          });
          continue;
        }

        emit({ type: 'final_answer', text: finalText, turn });
        return { answer: finalText, history: activeHistory };
      }

      usedAnyTool = true;

      if (response.text) {
        emit({ type: 'assistant_thought', text: response.text, turn });
      }

      const toolResults = [];
      for (const tc of response.toolCalls) {
        emit({ type: 'tool_call', name: tc.name, args: tc.args, turn });
        let result;
        try {
          result = await executeTool(tc.name, tc.args);
        } catch (err) {
          result = { ok: false, error: `Tool execution threw error: ${err.message}` };
        }
        emit({ type: 'tool_result', name: tc.name, result, turn });
        if (tc.name === 'apply_to_strudel' && result && result.ok) {
          appliedToStrudel = true;
        }
        toolResults.push({ name: tc.name, result });
      }

      if (provider === 'gemini') {
        activeHistory.push({
          role: 'user',
          parts: toolResults.map((r) => ({
            functionResponse: {
              name: r.name,
              response: r.result,
            },
          })),
        });
      } else {
        for (const r of toolResults) {
          activeHistory.push({
            role: 'tool',
            content: JSON.stringify(r.result),
          });
        }
      }
    }

    const msg = `Stopped after ${maxTurns} turns without a final answer.`;
    emit({ type: 'error', message: msg });
    return { answer: msg, history: activeHistory };
  }

  return {
    SYSTEM_PROMPT,
    runAgentLoop,
  };
}));
