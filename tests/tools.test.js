'use strict';

const assert = require('assert');
const { musicMath } = require('../src/music_math');
const { validateStrudelCode } = require('../src/strudel_validator');
const { runAgentLoop } = require('../src/agent_loop');
const { TOOL_DEFINITIONS, mergeFxIntoCode } = require('../src/strudel_tools');
const { PRESET_CATEGORIES } = require('../src/presets');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name}\n  ${err.stack || err.message}`);
    failed++;
  }
}

async function testAsync(name, fn) {
  try {
    await fn();
    console.log(`PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name}\n  ${err.stack || err.message}`);
    failed++;
  }
}

// --- music_math tests ---

test('music_math bpm_to_cps calculates 120 BPM @ 4 beats/cycle', () => {
  const res = musicMath({ mode: 'bpm_to_cps', bpm: 120 });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.cps, 0.5);
  assert.strictEqual(res.cycle_duration_sec, 2);
  assert.strictEqual(res.strudel_snippet, 'setcps(0.5)');
});

test('music_math bpm_to_cps supports custom beats_per_cycle and rejects invalid bpm', () => {
  const res = musicMath({ mode: 'bpm_to_cps', bpm: 180, beats_per_cycle: 3 });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.cps, 1);

  const errRes = musicMath({ mode: 'bpm_to_cps', bpm: -10 });
  assert.strictEqual(errRes.ok, false);
  assert.ok(errRes.error.includes('positive number'));
});

test('music_math euclidean computes (3,8) tresillo and rotation', () => {
  const res = musicMath({ mode: 'euclidean', pulses: 3, steps: 8 });
  assert.strictEqual(res.ok, true);
  assert.deepStrictEqual(res.pattern, [1, 0, 0, 1, 0, 0, 1, 0]);
  assert.strictEqual(res.steps_string, 'x..x..x.');
  assert.strictEqual(res.strudel_notation, '(3,8)');

  const rot = musicMath({ mode: 'euclidean', pulses: 3, steps: 8, rotation: 1 });
  assert.strictEqual(rot.ok, true);
  assert.deepStrictEqual(rot.pattern, [0, 1, 0, 0, 1, 0, 0, 1]);
  assert.strictEqual(rot.strudel_notation, '(3,8,1)');
});

test('music_math euclidean rejects pulses > steps', () => {
  const res = musicMath({ mode: 'euclidean', pulses: 9, steps: 8 });
  assert.strictEqual(res.ok, false);
  assert.ok(res.error.includes('between 0 and steps'));
});

test('music_math scale computes C major and F minor', () => {
  const cMaj = musicMath({ mode: 'scale', root: 'C', scale: 'major', octave: 4 });
  assert.strictEqual(cMaj.ok, true);
  assert.deepStrictEqual(cMaj.notes, ['c4', 'd4', 'e4', 'f4', 'g4', 'a4', 'b4']);

  const fMin = musicMath({ mode: 'scale', root: 'F', scale: 'minor', octave: 3 });
  assert.strictEqual(fMin.ok, true);
  assert.deepStrictEqual(fMin.notes, ['f3', 'g3', 'ab3', 'bb3', 'c4', 'db4', 'eb4']);
});

test('music_math chord computes triads, sevenths, and inversions', () => {
  const am7 = musicMath({ mode: 'chord', root: 'A', quality: 'min7', octave: 3 });
  assert.strictEqual(am7.ok, true);
  assert.deepStrictEqual(am7.notes, ['a3', 'c4', 'e4', 'g4']);

  const cInv1 = musicMath({ mode: 'chord', root: 'C', quality: 'major', octave: 3, inversion: 1 });
  assert.strictEqual(cInv1.ok, true);
  assert.deepStrictEqual(cInv1.notes, ['e3', 'g3', 'c4']);
});

// --- validate_strudel_code tests ---

test('validate_strudel_code accepts valid multi-line Strudel pattern', () => {
  const code = `
    // Acid groove
    setcps(0.5)
    stack(
      s("bd*4, [~ hh]*4").gain(0.8),
      note("<c2 c2 eb2 g2>").s("sawtooth").lpf(800)
    )
  `;
  const res = validateStrudelCode({ code });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.valid, true);
  assert.strictEqual(res.errors.length, 0);
});

test('validate_strudel_code detects unbalanced parentheses and brackets', () => {
  const res = validateStrudelCode({ code: 'stack(\n  s("bd"),\n  note("c3"\n' });
  assert.strictEqual(res.valid, false);
  assert.ok(res.errors.some((e) => e.includes('Unclosed "("')));
});

test('validate_strudel_code detects unclosed string literal', () => {
  const res = validateStrudelCode({ code: 'note("c3 e3 g3)' });
  assert.strictEqual(res.valid, false);
  assert.ok(res.errors.some((e) => e.includes('Unclosed string literal')));
});

test('validate_strudel_code detects unbalanced mini-notation inside quotes', () => {
  const res = validateStrudelCode({ code: 'note("<c3 e3 [g3 b3>")' });
  assert.strictEqual(res.valid, false);
  assert.ok(res.errors.some((e) => e.includes('Mismatched mini-notation') || e.includes('Unclosed "["')));
});

test('validate_strudel_code detects empty pattern string and trailing dot', () => {
  const emptyPat = validateStrudelCode({ code: 's("")' });
  assert.strictEqual(emptyPat.valid, false);
  assert.ok(emptyPat.errors.some((e) => e.includes('Empty pattern string')));

  const trailingDot = validateStrudelCode({ code: 's("bd").' });
  assert.strictEqual(trailingDot.valid, false);
  assert.ok(trailingDot.errors.some((e) => e.includes('Trailing "."')));
});

test('validate_strudel_code warns on setCps casing typo', () => {
  const res = validateStrudelCode({ code: 'setCps(0.5)\ns("bd")' });
  assert.strictEqual(res.valid, true);
  assert.ok(res.warnings.some((w) => w.includes('setcps')));
});

test('validate_strudel_code catches unstacked multiple top-level patterns and accepts $: labels', () => {
  const unstacked = validateStrudelCode({
    code: 's("bd*4")\nnote("c4 e4 g4").s("piano")',
  });
  assert.strictEqual(unstacked.valid, false);
  assert.ok(unstacked.errors.some((e) => e.includes('stack(...)')));

  const labeled = validateStrudelCode({
    code: '$drums: s("bd*4")\n$melody: note("c4 e4 g4").s("piano")',
  });
  assert.strictEqual(labeled.valid, true);
});

test('validate_strudel_code warns when note() has no .s() or .sound()', () => {
  const res = validateStrudelCode({ code: 'note("c4 e4 g4")' });
  assert.strictEqual(res.valid, true);
  assert.ok(res.warnings.some((w) => w.includes('.s("...")')));
});

test('mergeFxIntoCode chains FX onto pattern and handles $: labels cleanly', () => {
  const base = 'setcps(0.5)\ns("bd*4")';
  const withFx = mergeFxIntoCode(base, { room: 0.4, delay: 0.2, lpf: 2000, gain: 0.9 });
  assert.strictEqual(withFx, 'setcps(0.5)\ns("bd*4")/*[FX]*/.room(0.40).delay(0.20).lpf(2000).gain(0.90)');

  const updatedFx = mergeFxIntoCode(withFx, { room: 0.1, delay: 0, lpf: 8000, gain: 1 });
  assert.strictEqual(updatedFx, 'setcps(0.5)\ns("bd*4")/*[FX]*/.room(0.10)');

  const cleared = mergeFxIntoCode(updatedFx, { room: 0, delay: 0, lpf: 8000, gain: 1 });
  assert.strictEqual(cleared, base);

  const labeled = '$drums: s("bd*4")\n$melody: note("c4").s("piano")';
  const labeledFx = mergeFxIntoCode(labeled, { room: 0.25, delay: 0, lpf: 8000, gain: 1 });
  assert.strictEqual(labeledFx, '// [FX]\nall(x => x.room(0.25))\n' + labeled);
  assert.strictEqual(mergeFxIntoCode(labeledFx, { room: 0, delay: 0, lpf: 8000, gain: 1 }), labeled);
});

test('all hardcoded presets pass validateStrudelCode without errors or warnings', () => {
  let count = 0;
  for (const cat of PRESET_CATEGORIES) {
    for (const item of cat.items) {
      count++;
      const res = validateStrudelCode({ code: item.code });
      assert.strictEqual(res.valid, true, `Preset "${item.title}" failed validation: ${res.errors.join('; ')}`);
      assert.strictEqual(res.warnings.length, 0, `Preset "${item.title}" had warnings: ${res.warnings.join('; ')}`);
    }
  }
  assert.strictEqual(count, 11);
});

// --- Multi-turn agent loop tests ---

async function runAsyncTests() {
  await testAsync('runAgentLoop carries multi-turn history for Gemini tool calls', async () => {
    const events = [];
    let callCount = 0;
    const history = [];

    const mockGemini = async ({ history: h }) => {
      callCount++;
      if (callCount === 1) {
        return {
          text: 'Let me calculate the CPS for 120 BPM.',
          toolCalls: [{ name: 'music_math', args: { mode: 'bpm_to_cps', bpm: 120 } }],
          rawAssistantMessage: {
            role: 'model',
            parts: [
              { text: 'Let me calculate the CPS for 120 BPM.' },
              { functionCall: { name: 'music_math', args: { mode: 'bpm_to_cps', bpm: 120 } } },
            ],
          },
        };
      }
      // Verify tool result is present in history on turn 2
      const lastEntry = h[h.length - 1];
      assert.strictEqual(lastEntry.role, 'user');
      assert.strictEqual(lastEntry.parts[0].functionResponse.name, 'music_math');
      assert.strictEqual(lastEntry.parts[0].functionResponse.response.cps, 0.5);

      return {
        text: '120 BPM is 0.5 CPS (setcps(0.5)).',
        toolCalls: [],
        rawAssistantMessage: {
          role: 'model',
          parts: [{ text: '120 BPM is 0.5 CPS (setcps(0.5)).' }],
        },
      };
    };

    const result = await runAgentLoop({
      provider: 'gemini',
      settings: { geminiApiKey: 'test', geminiModel: 'gemini-3.5-flash-lite' },
      userQuery: 'What is 120 BPM in CPS?',
      history,
      callGemini: mockGemini,
      executeTool: async (name, args) => {
        if (name === 'music_math') return musicMath(args);
        return { ok: false };
      },
      toolDefinitions: TOOL_DEFINITIONS,
      onEvent: (e) => events.push(e),
    });

    assert.strictEqual(result.answer, '120 BPM is 0.5 CPS (setcps(0.5)).');
    assert.strictEqual(callCount, 2);
    assert.deepStrictEqual(
      events.map((e) => e.type),
      ['llm_start', 'assistant_thought', 'tool_call', 'tool_result', 'llm_start', 'final_answer']
    );
  });

  await testAsync('runAgentLoop carries multi-turn history for Ollama tool calls', async () => {
    let callCount = 0;
    const history = [];

    const mockOllama = async ({ history: h }) => {
      callCount++;
      if (callCount === 1) {
        return {
          text: '',
          toolCalls: [{ name: 'validate_strudel_code', args: { code: 's("bd"' } }],
          rawAssistantMessage: {
            role: 'assistant',
            content: '',
            tool_calls: [{ function: { name: 'validate_strudel_code', arguments: { code: 's("bd"' } } }],
          },
        };
      }
      if (callCount === 2) {
        const lastMsg = h[h.length - 1];
        assert.strictEqual(lastMsg.role, 'tool');
        const parsed = JSON.parse(lastMsg.content);
        assert.strictEqual(parsed.valid, false);

        return {
          text: '',
          toolCalls: [{ name: 'validate_strudel_code', args: { code: 's("bd")' } }],
          rawAssistantMessage: {
            role: 'assistant',
            content: '',
            tool_calls: [{ function: { name: 'validate_strudel_code', arguments: { code: 's("bd")' } } }],
          },
        };
      }
      return {
        text: 'Fixed and validated: s("bd")',
        toolCalls: [],
        rawAssistantMessage: { role: 'assistant', content: 'Fixed and validated: s("bd")' },
      };
    };

    const result = await runAgentLoop({
      provider: 'ollama',
      settings: { ollamaUrl: 'http://localhost:11434', ollamaModel: 'llama3.2' },
      userQuery: 'Validate s("bd"',
      history,
      callOllama: mockOllama,
      executeTool: async (name, args) => {
        if (name === 'validate_strudel_code') return validateStrudelCode(args);
        return { ok: false };
      },
      toolDefinitions: TOOL_DEFINITIONS,
    });

    assert.strictEqual(callCount, 3);
    assert.strictEqual(result.answer, 'Fixed and validated: s("bd")');
  });

  console.log(`\nResults: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

runAsyncTests();
