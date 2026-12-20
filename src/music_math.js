(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.StrudelMusicMath = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SHARP_NOTES = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];
  const FLAT_NOTES = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b'];

  const NOTE_TO_SEMITONE = {
    c: 0, 'b#': 0,
    'c#': 1, db: 1,
    d: 2,
    'd#': 3, eb: 3,
    e: 4, fb: 4,
    f: 5, 'e#': 5,
    'f#': 6, gb: 6,
    g: 7,
    'g#': 8, ab: 8,
    a: 9,
    'a#': 10, bb: 10,
    b: 11, cb: 11,
  };

  const SCALES = {
    major: [0, 2, 4, 5, 7, 9, 11],
    ionian: [0, 2, 4, 5, 7, 9, 11],
    minor: [0, 2, 3, 5, 7, 8, 10],
    natural_minor: [0, 2, 3, 5, 7, 8, 10],
    aeolian: [0, 2, 3, 5, 7, 8, 10],
    dorian: [0, 2, 3, 5, 7, 9, 10],
    phrygian: [0, 1, 3, 5, 7, 8, 10],
    lydian: [0, 2, 4, 6, 7, 9, 11],
    mixolydian: [0, 2, 4, 5, 7, 9, 10],
    locrian: [0, 1, 3, 5, 6, 8, 10],
    harmonic_minor: [0, 2, 3, 5, 7, 8, 11],
    melodic_minor: [0, 2, 3, 5, 7, 9, 11],
    pentatonic_major: [0, 2, 4, 7, 9],
    pentatonic_minor: [0, 3, 5, 7, 10],
    blues: [0, 3, 5, 6, 7, 10],
    whole_tone: [0, 2, 4, 6, 8, 10],
    chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  };

  const CHORDS = {
    major: [0, 4, 7],
    maj: [0, 4, 7],
    minor: [0, 3, 7],
    min: [0, 3, 7],
    m: [0, 3, 7],
    dim: [0, 3, 6],
    aug: [0, 4, 8],
    '5': [0, 7],
    sus2: [0, 2, 7],
    sus4: [0, 5, 7],
    '7': [0, 4, 7, 10],
    dom7: [0, 4, 7, 10],
    maj7: [0, 4, 7, 11],
    min7: [0, 3, 7, 10],
    m7: [0, 3, 7, 10],
    dim7: [0, 3, 6, 9],
    m7b5: [0, 3, 6, 10],
    add9: [0, 4, 7, 14],
    min9: [0, 3, 7, 10, 14],
    maj9: [0, 4, 7, 11, 14],
  };

  function parseRoot(rootStr) {
    if (typeof rootStr !== 'string' || !rootStr.trim()) {
      return { error: 'Missing "root" note (e.g. "C", "F#", "Bb").' };
    }
    const clean = rootStr.trim().toLowerCase();
    if (!(clean in NOTE_TO_SEMITONE)) {
      return {
        error: `Invalid root note "${rootStr}". Use a note name like C, C#, Db, D, Eb, E, F, F#, G, Ab, A, Bb, B.`,
      };
    }
    const preferFlats = clean.includes('b') || ['f', 'bb', 'eb', 'ab', 'db', 'gb'].includes(clean);
    return {
      semitone: NOTE_TO_SEMITONE[clean],
      preferFlats,
      normalized: clean,
    };
  }

  function semitoneToNote(absSemitone, preferFlats) {
    const wrapped = ((absSemitone % 12) + 12) % 12;
    const table = preferFlats ? FLAT_NOTES : SHARP_NOTES;
    return table[wrapped];
  }

  function formatNotes(rootSemitone, baseOctave, intervals, preferFlats) {
    const pitchClasses = [];
    const notes = [];
    for (const interval of intervals) {
      const totalSemitones = rootSemitone + interval;
      const octaveOffset = Math.floor(totalSemitones / 12);
      const pc = semitoneToNote(totalSemitones, preferFlats);
      pitchClasses.push(pc);
      notes.push(`${pc}${baseOctave + octaveOffset}`);
    }
    return { pitchClasses, notes };
  }

  function bpmToCps(params) {
    const bpm = Number(params.bpm);
    const beatsPerCycle = params.beats_per_cycle !== undefined ? Number(params.beats_per_cycle) : 4;

    if (!Number.isFinite(bpm) || bpm <= 0) {
      return {
        ok: false,
        error: 'Parameter "bpm" must be a positive number (e.g. 120).',
      };
    }
    if (!Number.isFinite(beatsPerCycle) || beatsPerCycle <= 0) {
      return {
        ok: false,
        error: 'Parameter "beats_per_cycle" must be a positive number (default is 4).',
      };
    }

    const cps = bpm / 60 / beatsPerCycle;
    const cpsRounded = Number(cps.toFixed(6));
    const cycleDurationSec = Number((1 / cps).toFixed(6));

    return {
      ok: true,
      mode: 'bpm_to_cps',
      bpm,
      beats_per_cycle: beatsPerCycle,
      cps: cpsRounded,
      cycle_duration_sec: cycleDurationSec,
      strudel_snippet: `setcps(${cpsRounded})`,
    };
  }

  /**
   * Bjorklund's algorithm for Euclidean rhythms.
   */
  function computeBjorklund(pulses, steps) {
    if (pulses === 0) {
      return new Array(steps).fill(0);
    }
    if (pulses === steps) {
      return new Array(steps).fill(1);
    }

    let groups = [];
    for (let i = 0; i < pulses; i++) {
      groups.push([1]);
    }
    let remainder = [];
    for (let i = 0; i < steps - pulses; i++) {
      remainder.push([0]);
    }

    while (remainder.length > 1) {
      const nextGroups = [];
      const minLen = Math.min(groups.length, remainder.length);
      for (let i = 0; i < minLen; i++) {
        nextGroups.push(groups[i].concat(remainder[i]));
      }
      const leftoverGroups = groups.slice(minLen);
      const leftoverRemainder = remainder.slice(minLen);

      groups = nextGroups;
      remainder = leftoverGroups.length > 0 ? leftoverGroups : leftoverRemainder;
      if (leftoverGroups.length === 0 && leftoverRemainder.length <= 1) {
        break;
      }
    }

    return groups.concat(remainder).reduce((acc, item) => acc.concat(item), []);
  }

  function euclideanRhythm(params) {
    const pulses = Number(params.pulses);
    const steps = Number(params.steps);
    const rotation = params.rotation !== undefined ? Number(params.rotation) : 0;

    if (!Number.isInteger(steps) || steps <= 0) {
      return {
        ok: false,
        error: 'Parameter "steps" must be a positive integer (e.g. 8, 16).',
      };
    }
    if (!Number.isInteger(pulses) || pulses < 0 || pulses > steps) {
      return {
        ok: false,
        error: `Parameter "pulses" must be an integer between 0 and steps (${steps}).`,
      };
    }
    if (!Number.isInteger(rotation)) {
      return {
        ok: false,
        error: 'Parameter "rotation" must be an integer (default is 0).',
      };
    }

    const base = computeBjorklund(pulses, steps);
    const normRot = ((rotation % steps) + steps) % steps;
    const rotated = normRot === 0
      ? base
      : base.map((_, idx) => base[(idx - normRot + steps) % steps]);

    const strudelNotation = normRot === 0
      ? `(${pulses},${steps})`
      : `(${pulses},${steps},${normRot})`;

    return {
      ok: true,
      mode: 'euclidean',
      pulses,
      steps,
      rotation: normRot,
      pattern: rotated,
      steps_string: rotated.map((v) => (v ? 'x' : '.')).join(''),
      strudel_notation: strudelNotation,
    };
  }

  function computeScale(params) {
    const rootInfo = parseRoot(params.root);
    if (rootInfo.error) {
      return { ok: false, error: rootInfo.error };
    }

    const scaleName = typeof params.scale === 'string'
      ? params.scale.trim().toLowerCase().replace(/[\s-]+/g, '_')
      : '';

    if (!scaleName || !(scaleName in SCALES)) {
      return {
        ok: false,
        error: `Unknown scale "${params.scale}". Supported scales: ${Object.keys(SCALES).join(', ')}.`,
      };
    }

    const octave = params.octave !== undefined ? Number(params.octave) : 3;
    if (!Number.isInteger(octave) || octave < 0 || octave > 8) {
      return {
        ok: false,
        error: 'Parameter "octave" must be an integer between 0 and 8 (default 3).',
      };
    }

    const intervals = SCALES[scaleName];
    const { pitchClasses, notes } = formatNotes(rootInfo.semitone, octave, intervals, rootInfo.preferFlats);
    const strudelRoot = rootInfo.normalized[0].toUpperCase() + rootInfo.normalized.slice(1);

    return {
      ok: true,
      mode: 'scale',
      root: rootInfo.normalized,
      scale: scaleName,
      octave,
      intervals,
      pitch_classes: pitchClasses,
      notes,
      strudel_pattern: `"${notes.join(' ')}"`,
      strudel_scale: `${strudelRoot}${octave}:${scaleName}`,
    };
  }

  function computeChord(params) {
    const rootInfo = parseRoot(params.root);
    if (rootInfo.error) {
      return { ok: false, error: rootInfo.error };
    }

    const quality = typeof params.quality === 'string'
      ? params.quality.trim().toLowerCase()
      : 'major';

    if (!(quality in CHORDS)) {
      return {
        ok: false,
        error: `Unknown chord quality "${params.quality}". Supported qualities: ${Object.keys(CHORDS).join(', ')}.`,
      };
    }

    const octave = params.octave !== undefined ? Number(params.octave) : 3;
    if (!Number.isInteger(octave) || octave < 0 || octave > 8) {
      return {
        ok: false,
        error: 'Parameter "octave" must be an integer between 0 and 8 (default 3).',
      };
    }

    const inversion = params.inversion !== undefined ? Number(params.inversion) : 0;
    if (!Number.isInteger(inversion) || inversion < 0) {
      return {
        ok: false,
        error: 'Parameter "inversion" must be a non-negative integer (default 0).',
      };
    }

    let intervals = CHORDS[quality].slice();
    const len = intervals.length;
    const inv = inversion % len;
    if (inv > 0) {
      const shifted = intervals.slice(inv).concat(intervals.slice(0, inv).map((n) => n + 12));
      intervals = shifted;
    }

    const { pitchClasses, notes } = formatNotes(rootInfo.semitone, octave, intervals, rootInfo.preferFlats);
    const strudelRoot = rootInfo.normalized[0].toUpperCase() + rootInfo.normalized.slice(1);

    return {
      ok: true,
      mode: 'chord',
      root: rootInfo.normalized,
      quality,
      octave,
      inversion: inv,
      intervals,
      pitch_classes: pitchClasses,
      notes,
      strudel_chord: `"${notes.join(',')}"`,
      strudel_symbol: `${strudelRoot}${quality === 'major' ? '' : quality === 'minor' ? 'm' : quality}`,
    };
  }

  function musicMath(params) {
    if (!params || typeof params !== 'object') {
      return {
        ok: false,
        error: 'Invalid arguments: expected an object with a "mode" field ("bpm_to_cps", "euclidean", "scale", or "chord").',
      };
    }

    switch (params.mode) {
      case 'bpm_to_cps':
        return bpmToCps(params);
      case 'euclidean':
        return euclideanRhythm(params);
      case 'scale':
        return computeScale(params);
      case 'chord':
        return computeChord(params);
      default:
        return {
          ok: false,
          error: `Unsupported mode "${params.mode}". Valid modes are: bpm_to_cps, euclidean, scale, chord.`,
        };
    }
  }

  return {
    musicMath,
    bpmToCps,
    euclideanRhythm,
    computeScale,
    computeChord,
  };
}));
