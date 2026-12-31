"use strict";
(() => {
  // src/widgets/heung/model.ts
  var AUTOMATION_RANGE = {
    volume: { min: 0, max: 1.2 },
    pan: { min: -1, max: 1 },
    reverb: { min: 0, max: 1 }
  };
  var TRACK_INSTRUMENTS = ["sine", "triangle", "sawtooth", "square", "drum", "sampler"];
  var DRUM_PIECES = {
    36: "\uD0A5",
    38: "\uC2A4\uB124\uC5B4",
    39: "\uD074\uB7A9",
    42: "\uB2EB\uC740 \uD558\uC774\uD587",
    45: "\uB85C\uC6B0 \uD1B0",
    46: "\uC5F4\uB9B0 \uD558\uC774\uD587",
    48: "\uD558\uC774 \uD1B0",
    49: "\uD06C\uB798\uC2DC"
  };
  var preset = (id, name, instrument, attack, decay, sustain, release, cutoff, filterEnvelope, detune, ratio = 1, amount = 0) => ({ id, name, instrument, envelope: { attack, decay, sustain, release }, filter: { cutoff, envelope: filterEnvelope }, detune, fm: { ratio, amount } });
  var INSTRUMENT_PRESETS = [
    preset("pluck", "\uD50C\uB7ED", "triangle", 4e-3, 0.22, 0.04, 0.14, 4200, 1.6, 0),
    preset("lead", "\uC2E0\uC2A4 \uB9AC\uB4DC", "sawtooth", 0.01, 0.18, 0.78, 0.14, 5200, 1.1, 12),
    preset("bass", "\uBCA0\uC774\uC2A4", "square", 6e-3, 0.16, 0.72, 0.1, 900, 0.8, 0),
    preset("sub", "\uC11C\uBE0C \uBCA0\uC774\uC2A4", "sine", 0.012, 0.2, 0.9, 0.18, 420, 0.2, 0),
    preset("pad", "\uD328\uB4DC", "triangle", 0.42, 0.6, 0.85, 1.7, 2100, 0.5, 9),
    preset("strings", "\uC2A4\uD2B8\uB9C1", "sawtooth", 0.26, 0.5, 0.9, 0.9, 3200, 0.6, 7),
    preset("brass", "\uBE0C\uB77C\uC2A4", "sawtooth", 0.07, 0.24, 0.82, 0.22, 2600, 1.8, 4, 1, 0.12),
    preset("organ", "\uC624\uB974\uAC04", "square", 6e-3, 0.05, 1, 0.06, 6e3, 0.2, 3),
    preset("epiano", "\uC77C\uB809\uD53C\uC544\uB178", "sine", 4e-3, 0.85, 0.18, 0.4, 5200, 1.2, 0, 2, 0.42),
    preset("bell", "\uBCA8", "sine", 2e-3, 1.35, 0.02, 0.9, 8e3, 0.6, 0, 3.5, 0.62),
    preset("chip", "8\uBE44\uD2B8 \uB9AC\uB4DC", "square", 1e-3, 0.05, 1, 0.02, 18e3, 0, 0),
    preset("wobble", "\uD754\uB4E4 \uBCA0\uC774\uC2A4", "sawtooth", 8e-3, 0.3, 0.7, 0.14, 1400, 1.4, 0, 0.5, 0.55)
  ];
  function findPreset(id) {
    return INSTRUMENT_PRESETS.find((item) => item.id === id);
  }
  function applyPreset(track, item) {
    track.instrument = item.instrument;
    track.envelope = { ...item.envelope };
    track.filter = { ...item.filter };
    track.detune = item.detune;
    track.fm = { ...item.fm };
  }
  function toggleStepNote(notes, pitch, beat, step, velocity = 0.8) {
    const half = step / 2;
    const index = notes.findIndex((note) => note.pitch === pitch && Math.abs(note.beat - beat) < half);
    if (index >= 0) {
      notes.splice(index, 1);
      return "removed";
    }
    notes.push({ id: studioId("note"), beat, duration: Math.max(0.05, step * 0.9), pitch, velocity });
    return "added";
  }
  function stepNoteAt(notes, pitch, beat, step) {
    const half = step / 2;
    return notes.find((note) => note.pitch === pitch && Math.abs(note.beat - beat) < half);
  }
  var SCALES = [
    { id: "off", name: "\uD45C\uC2DC \uC548 \uD568", steps: [] },
    { id: "major", name: "\uC7A5\uC74C\uACC4", steps: [0, 2, 4, 5, 7, 9, 11] },
    { id: "minor", name: "\uB2E8\uC74C\uACC4", steps: [0, 2, 3, 5, 7, 8, 10] },
    { id: "harmonic", name: "\uD654\uC131 \uB2E8\uC74C\uACC4", steps: [0, 2, 3, 5, 7, 8, 11] },
    { id: "dorian", name: "\uB3C4\uB9AC\uC548", steps: [0, 2, 3, 5, 7, 9, 10] },
    { id: "mixolydian", name: "\uBBF9\uC194\uB9AC\uB514\uC548", steps: [0, 2, 4, 5, 7, 9, 10] },
    { id: "pentatonic", name: "5\uC74C\uACC4", steps: [0, 2, 4, 7, 9] },
    { id: "minorPentatonic", name: "\uB2E8 5\uC74C\uACC4", steps: [0, 3, 5, 7, 10] },
    { id: "blues", name: "\uBE14\uB8E8\uC2A4", steps: [0, 3, 5, 6, 7, 10] }
  ];
  var PITCH_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  function pitchInScale(pitch, root, scaleId) {
    const scale = SCALES.find((item) => item.id === scaleId);
    if (!scale || !scale.steps.length) return true;
    const distance = ((pitch - root) % 12 + 12) % 12;
    return scale.steps.includes(distance);
  }
  function samplePlaybackRate(pitch, rootPitch) {
    return Math.pow(2, (pitch - rootPitch) / 12);
  }
  function drumPieceFor(pitch) {
    const keys = Object.keys(DRUM_PIECES).map(Number);
    let best = keys[0];
    for (const key of keys) if (Math.abs(key - pitch) < Math.abs(best - pitch)) best = key;
    return best;
  }
  var TRACK_HEIGHT = { min: 44, max: 260, default: 84 };
  function clampTrackHeight(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return TRACK_HEIGHT.default;
    return Math.max(TRACK_HEIGHT.min, Math.min(TRACK_HEIGHT.max, Math.round(number)));
  }
  var COLORS = ["#458ace", "#0398a1", "#e29a5e", "#c66561", "#8378cd", "#329c69"];
  var CLIP_COLORS = COLORS;
  function nextClipColor(current2) {
    if (!current2) return CLIP_COLORS[0];
    const index = CLIP_COLORS.indexOf(current2);
    if (index < 0) return CLIP_COLORS[0];
    return index + 1 >= CLIP_COLORS.length ? void 0 : CLIP_COLORS[index + 1];
  }
  function studioId(prefix) {
    const random = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
    return `${prefix}-${random}`;
  }
  function newTrack(kind, index) {
    return {
      id: studioId("track"),
      kind,
      name: kind === "audio" ? `Audio ${index}` : `Instrument ${index}`,
      color: COLORS[(index - 1) % COLORS.length],
      volume: 0.82,
      pan: 0,
      mute: false,
      solo: false,
      eqLow: 0,
      eqMid: 0,
      eqHigh: 0,
      compressor: 0.25,
      reverb: 0.08,
      instrument: kind === "midi" ? "sawtooth" : "sine",
      fm: { ratio: 1, amount: 0 },
      envelope: { attack: 0.01, decay: 0.12, sustain: 0.68, release: 0.12 },
      filter: { cutoff: 6800, envelope: 1.6 },
      detune: 8,
      clips: [],
      automation: { volume: [], pan: [], reverb: [] },
      folded: false,
      height: TRACK_HEIGHT.default
    };
  }
  function newProject() {
    const midi = newTrack("midi", 1);
    const clip = {
      id: studioId("clip"),
      trackId: midi.id,
      kind: "midi",
      name: "First idea",
      start: 0,
      duration: 4,
      offset: 0,
      gain: 1,
      fadeIn: 0,
      fadeOut: 0,
      mute: false,
      locked: false,
      notes: [60, 64, 67, 72].map((pitch, index) => ({
        id: studioId("note"),
        beat: index,
        duration: 0.8,
        pitch,
        velocity: 0.78
      }))
    };
    midi.clips.push(clip);
    return {
      version: 1,
      id: studioId("project"),
      name: "Untitled Song",
      bpm: 120,
      beatsPerBar: 4,
      masterVolume: 0.86,
      loop: true,
      loopStart: 0,
      loopEnd: 4,
      snap: 0.25,
      swing: 0,
      tracks: [midi, newTrack("audio", 2)],
      assets: [],
      markers: [],
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  function snapBeat(value, snap) {
    const unit = snap > 0 ? snap : 0.25;
    return Math.max(0, Math.round(value / unit) * unit);
  }
  function projectLength(project) {
    const clipEnd = project.tracks.flatMap((track) => track.clips).reduce((end, clip) => Math.max(end, clip.start + clip.duration), 0);
    return Math.max(project.beatsPerBar * 4, project.loopEnd, clipEnd + project.beatsPerBar);
  }
  function findTrack(project, id) {
    return project.tracks.find((track) => track.id === id);
  }
  function findClip(project, trackId, clipId) {
    return findTrack(project, trackId)?.clips.find((clip) => clip.id === clipId);
  }
  function cloneClip(source, start = source.start + source.duration) {
    return {
      ...source,
      id: studioId("clip"),
      start,
      notes: source.notes.map((note) => ({ ...note, id: studioId("note") }))
    };
  }
  function splitClip(source, atBeat) {
    const local = atBeat - source.start;
    if (local <= 0.05 || local >= source.duration - 0.05) return null;
    const right = cloneClip(source, atBeat);
    right.name = `${source.name} B`;
    right.duration = source.duration - local;
    right.offset = source.offset + local;
    right.notes = source.notes.filter((note) => note.beat + note.duration > local).map((note) => ({ ...note, id: studioId("note"), beat: Math.max(0, note.beat - local) }));
    source.duration = local;
    source.notes = source.notes.filter((note) => note.beat < local).map((note) => ({
      ...note,
      duration: Math.min(note.duration, local - note.beat)
    }));
    return right;
  }
  var SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;
  var SAFE_COLOR = /^#[0-9a-fA-F]{3,8}$/;
  function safeId(value, prefix) {
    return typeof value === "string" && SAFE_ID.test(value) ? value : studioId(prefix);
  }
  function safeColor(value) {
    return typeof value === "string" && SAFE_COLOR.test(value) ? value : void 0;
  }
  function normalizeProject(input) {
    if (!input || typeof input !== "object") throw new Error("Invalid \uD765 project");
    const value = input;
    if (!Array.isArray(value.tracks)) throw new Error("Project has no tracks");
    const project = {
      version: 1,
      id: safeId(value.id, "project"),
      name: typeof value.name === "string" ? value.name : "Imported Song",
      bpm: Math.max(30, Math.min(300, Number(value.bpm) || 120)),
      beatsPerBar: [3, 4, 5, 6, 7].includes(Number(value.beatsPerBar)) ? Number(value.beatsPerBar) : 4,
      masterVolume: Math.max(0, Math.min(1, Number(value.masterVolume) || 0.86)),
      loop: Boolean(value.loop),
      loopStart: Math.max(0, Number(value.loopStart) || 0),
      loopEnd: Math.max(1, Number(value.loopEnd) || 8),
      snap: Math.max(0.0625, Number(value.snap) || 0.25),
      swing: Math.max(0, Math.min(0.6, Number(value.swing) || 0)),
      tracks: [],
      assets: Array.isArray(value.assets) ? value.assets : [],
      markers: Array.isArray(value.markers) ? sortMarkers(value.markers.filter((marker) => marker && Number.isFinite(Number(marker.beat))).map((marker) => {
        const raw = marker;
        return {
          id: safeId(raw.id, "marker"),
          beat: Math.max(0, Number(raw.beat) || 0),
          name: typeof raw.name === "string" && raw.name.trim() ? raw.name : "Section"
        };
      })) : [],
      scale: {
        root: Number.isFinite(Number(value.scale?.root)) ? (Math.round(Number(value.scale?.root)) % 12 + 12) % 12 : 0,
        id: SCALES.some((item) => item.id === value.scale?.id) ? String(value.scale?.id) : "off"
      },
      updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : (/* @__PURE__ */ new Date()).toISOString()
    };
    project.tracks = value.tracks.map((raw, index) => {
      const source = raw;
      const base = newTrack(source.kind === "audio" ? "audio" : "midi", index + 1);
      const track = { ...base, ...source };
      track.kind = base.kind;
      track.id = safeId(source.id, "track");
      for (const [key, fallback] of Object.entries(base)) {
        const record = track;
        if (typeof fallback === "number") {
          const number = Number(record[key]);
          record[key] = Number.isFinite(number) ? number : fallback;
        } else if (typeof fallback === "boolean") record[key] = record[key] === true;
      }
      track.eqLow = Math.max(-12, Math.min(12, track.eqLow));
      track.eqMid = Math.max(-12, Math.min(12, track.eqMid));
      track.eqHigh = Math.max(-12, Math.min(12, track.eqHigh));
      track.compressor = Math.max(0, Math.min(1, track.compressor));
      track.reverb = Math.max(0, Math.min(0.8, track.reverb));
      track.color = safeColor(source.color) ?? base.color;
      if (typeof track.name !== "string") track.name = base.name;
      if (!TRACK_INSTRUMENTS.includes(track.instrument)) track.instrument = "sawtooth";
      const clamp = (value2, low, high, fallback) => {
        const number = Number(value2);
        return Number.isFinite(number) ? Math.max(low, Math.min(high, number)) : fallback;
      };
      const fm = source.fm;
      track.fm = { ratio: clamp(fm?.ratio, 0.125, 12, 1), amount: clamp(fm?.amount, 0, 1, 0) };
      if (typeof track.presetId !== "string" || !findPreset(track.presetId)) track.presetId = "";
      if (typeof track.sampleAssetId !== "string") delete track.sampleAssetId;
      track.sampleRootPitch = clamp(track.sampleRootPitch, 0, 127, 60);
      const envelope = source.envelope;
      track.envelope = {
        attack: clamp(envelope?.attack, 0, 2, 0.01),
        decay: clamp(envelope?.decay, 0, 3, 0.12),
        sustain: clamp(envelope?.sustain, 0, 1, 0.68),
        release: clamp(envelope?.release, 0.01, 4, 0.12)
      };
      const filter = source.filter;
      track.filter = { cutoff: clamp(filter?.cutoff, 120, 18e3, 6800), envelope: clamp(filter?.envelope, 0, 6, 1.6) };
      track.detune = clamp(source.detune, 0, 60, 8);
      track.volume = clamp(source.volume, 0, 1.2, base.volume);
      track.pan = clamp(source.pan, -1, 1, base.pan);
      track.folded = source.folded === true;
      track.height = source.height === void 0 ? TRACK_HEIGHT.default : clampTrackHeight(source.height);
      const legacyVolume = raw.volumeAutomation;
      const storedAutomation = source.automation;
      track.automation = {
        volume: cleanAutomation(storedAutomation?.volume ?? legacyVolume, "volume"),
        pan: cleanAutomation(storedAutomation?.pan, "pan"),
        reverb: cleanAutomation(storedAutomation?.reverb, "reverb")
      };
      track.clips = Array.isArray(source.clips) ? source.clips.map((rawClip) => {
        const clip = rawClip;
        return {
          id: safeId(clip.id, "clip"),
          trackId: track.id,
          kind: track.kind,
          name: typeof clip.name === "string" ? clip.name : "Clip",
          start: Math.max(0, Number(clip.start) || 0),
          duration: Math.max(0.0625, Number(clip.duration) || 1),
          offset: Math.max(0, Number(clip.offset) || 0),
          assetId: clip.assetId,
          mute: clip.mute === true,
          locked: clip.locked === true,
          color: safeColor(clip.color),
          gain: Math.max(0, Math.min(2, Number(clip.gain) || 1)),
          fadeIn: Math.max(0, Number(clip.fadeIn) || 0),
          fadeOut: Math.max(0, Number(clip.fadeOut) || 0),
          notes: Array.isArray(clip.notes) ? clip.notes.map((note) => ({ ...note, id: safeId(note.id, "note") })) : []
        };
      }) : [];
      return track;
    });
    return project;
  }
  function projectJson(project, pretty = true) {
    return JSON.stringify({ ...project, updatedAt: (/* @__PURE__ */ new Date()).toISOString() }, null, pretty ? 2 : 0);
  }
  function quantizeNotes(notes, snap, strength = 1) {
    const unit = snap > 0 ? snap : 0.25;
    const amount = Math.max(0, Math.min(1, strength));
    let moved = 0;
    for (const note of notes) {
      const target = Math.max(0, Math.round(note.beat / unit) * unit);
      const next = note.beat + (target - note.beat) * amount;
      if (Math.abs(next - note.beat) > 1e-9) moved++;
      note.beat = next;
    }
    return moved;
  }
  function transposeNotes(notes, semitones, low = 0, high = 127) {
    if (!notes.length || !semitones) return 0;
    const lowest = Math.min(...notes.map((note) => note.pitch));
    const highest = Math.max(...notes.map((note) => note.pitch));
    const shift = semitones > 0 ? Math.min(semitones, high - highest) : Math.max(semitones, low - lowest);
    if (!shift) return 0;
    for (const note of notes) note.pitch += shift;
    return shift;
  }
  function setNoteVelocity(notes, velocity) {
    const value = Math.max(0.05, Math.min(1, velocity));
    for (const note of notes) note.velocity = value;
  }
  function legatoNotes(notes, limit) {
    const ordered = [...notes].sort((a, b) => a.beat - b.beat);
    let changed = 0;
    for (let index = 0; index < ordered.length; index++) {
      const note = ordered[index];
      const next = ordered.slice(index + 1).find((item) => item.beat > note.beat);
      const end = next ? next.beat : limit;
      const duration = Math.max(0.0625, end - note.beat);
      if (Math.abs(duration - note.duration) > 1e-9) changed++;
      note.duration = duration;
    }
    return changed;
  }
  function cleanAutomation(input, param) {
    if (!Array.isArray(input)) return [];
    const range = AUTOMATION_RANGE[param];
    return sortAutomation(input.filter((point) => point && Number.isFinite(Number(point.beat))).map((point) => {
      const raw = point;
      return {
        id: safeId(raw.id, "auto"),
        beat: Math.max(0, Number(raw.beat) || 0),
        value: Math.max(range.min, Math.min(range.max, Number(raw.value) ?? 0))
      };
    }));
  }
  function sortAutomation(points) {
    return [...points].sort((a, b) => a.beat - b.beat);
  }
  function automationValueAt(points, beat, fallback) {
    if (!points.length) return fallback;
    const sorted = sortAutomation(points);
    if (beat <= sorted[0].beat) return sorted[0].value;
    const last = sorted[sorted.length - 1];
    if (beat >= last.beat) return last.value;
    for (let index = 1; index < sorted.length; index++) {
      const right = sorted[index];
      if (beat > right.beat) continue;
      const left = sorted[index - 1];
      const span = right.beat - left.beat;
      if (span <= 0) return right.value;
      return left.value + (right.value - left.value) * ((beat - left.beat) / span);
    }
    return last.value;
  }
  function putAutomationPoint(points, beat, value, param = "volume", tolerance = 0.05) {
    const range = AUTOMATION_RANGE[param];
    const clean = Math.max(0, beat);
    const level = Math.max(range.min, Math.min(range.max, value));
    const existing = points.find((point) => Math.abs(point.beat - clean) <= tolerance);
    if (existing) {
      existing.value = level;
      return sortAutomation(points);
    }
    points.push({ id: studioId("auto"), beat: clean, value: level });
    return sortAutomation(points);
  }
  function moveTrack(tracks, from, to) {
    if (from < 0 || from >= tracks.length) return tracks;
    const target = Math.max(0, Math.min(tracks.length - 1, to));
    if (target === from) return tracks;
    const next = [...tracks];
    const [moved] = next.splice(from, 1);
    next.splice(target, 0, moved);
    return next;
  }
  function sortMarkers(markers) {
    return [...markers].sort((a, b) => a.beat - b.beat);
  }
  function putMarker(markers, beat, name, tolerance = 0.05) {
    const at = Math.max(0, beat);
    const existing = markers.find((marker) => Math.abs(marker.beat - at) <= tolerance);
    if (existing) {
      existing.name = name;
      return sortMarkers(markers);
    }
    markers.push({ id: studioId("marker"), beat: at, name });
    return sortMarkers(markers);
  }
  function stepMarker(markers, beat, direction, tolerance = 1e-3) {
    const sorted = sortMarkers(markers);
    if (direction > 0) return sorted.find((marker) => marker.beat > beat + tolerance) ?? null;
    for (let index = sorted.length - 1; index >= 0; index--) {
      if (sorted[index].beat < beat - tolerance) return sorted[index];
    }
    return null;
  }
  function tapTempo(times, maxGapMs = 2500) {
    if (times.length < 2) return null;
    const ordered = [...times].sort((a, b) => a - b);
    const gaps = [];
    for (let index = 1; index < ordered.length; index++) {
      const gap = ordered[index] - ordered[index - 1];
      if (gap > 0 && gap <= maxGapMs) gaps.push(gap);
    }
    if (!gaps.length) return null;
    const sorted = [...gaps].sort((a, b) => a - b);
    const middle = sorted[Math.floor(sorted.length / 2)];
    const kept = gaps.filter((gap) => Math.abs(gap - middle) <= middle * 0.4);
    const use = kept.length ? kept : gaps;
    const average = use.reduce((sum, gap) => sum + gap, 0) / use.length;
    return Math.max(30, Math.min(300, Math.round(6e4 / average)));
  }
  function selectionRange(clips) {
    if (!clips.length) return null;
    const from = Math.max(0, Math.min(...clips.map((clip) => clip.start)));
    const to = Math.max(...clips.map((clip) => clip.start + clip.duration));
    return { from, to: Math.max(from + 0.0625, to) };
  }
  function swingBeat(beat, swing, unit = 0.5) {
    const amount = Math.max(0, Math.min(0.6, swing));
    if (!amount || unit <= 0) return beat;
    const pair = unit * 2;
    const base = Math.floor(beat / pair) * pair;
    const within = beat - base;
    if (within < unit - 1e-9) return beat;
    const shifted = unit + unit * amount;
    const room = pair - shifted;
    const ratio = room <= 0 ? 0 : (within - unit) / unit;
    return base + shifted + ratio * room;
  }
  var KEY_ROWS = {
    z: 0,
    s: 1,
    x: 2,
    d: 3,
    c: 4,
    v: 5,
    g: 6,
    b: 7,
    h: 8,
    n: 9,
    j: 10,
    m: 11,
    ",": 12,
    q: 12,
    "2": 13,
    w: 14,
    "3": 15,
    e: 16,
    r: 17,
    "5": 18,
    t: 19,
    "6": 20,
    y: 21,
    "7": 22,
    u: 23,
    i: 24
  };
  function keyToPitch(key, octave, low = 0, high = 127) {
    const offset = KEY_ROWS[String(key).toLowerCase()];
    if (offset === void 0) return null;
    const pitch = (octave + 1) * 12 + offset;
    return pitch < low || pitch > high ? null : pitch;
  }

  // src/widgets/heung/export.ts
  var MIN_DB = -120;
  function toDbfs(peak) {
    return peak > 0 ? Math.max(MIN_DB, 20 * Math.log10(peak)) : MIN_DB;
  }
  function analysePeak(buffer) {
    let peak = 0;
    let clipped = 0;
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const data = buffer.getChannelData(channel);
      for (let index = 0; index < data.length; index++) {
        const value = Math.abs(data[index]);
        if (value > peak) peak = value;
        if (value > 1) clipped++;
      }
    }
    return { peak, clipped, dbfs: toDbfs(peak) };
  }
  function normalizeGain(peak, targetDb = -1) {
    if (peak <= 0) return 1;
    return Math.pow(10, targetDb / 20) / peak;
  }
  function smplChunk(sampleRate, loopStartSample, loopEndSample, rootPitch = 60) {
    const start = Math.max(0, Math.floor(loopStartSample));
    const end = Math.max(start + 1, Math.floor(loopEndSample));
    const bytes = new Uint8Array(68);
    const view = new DataView(bytes.buffer);
    const tag = (offset, text) => {
      for (let index = 0; index < text.length; index++) view.setUint8(offset + index, text.charCodeAt(index));
    };
    tag(0, "smpl");
    view.setUint32(4, 60, true);
    view.setUint32(8, 0, true);
    view.setUint32(12, 0, true);
    view.setUint32(16, Math.round(1e9 / Math.max(1, sampleRate)), true);
    view.setUint32(20, Math.max(0, Math.min(127, Math.round(rootPitch))), true);
    view.setUint32(24, 0, true);
    view.setUint32(28, 0, true);
    view.setUint32(32, 0, true);
    view.setUint32(36, 1, true);
    view.setUint32(40, 0, true);
    view.setUint32(44, 0, true);
    view.setUint32(48, 0, true);
    view.setUint32(52, start, true);
    view.setUint32(56, end - 1, true);
    view.setUint32(60, 0, true);
    view.setUint32(64, 0, true);
    return bytes;
  }
  function beatToSample(beat, bpm, sampleRate) {
    return Math.round(beat * (60 / bpm) * sampleRate);
  }
  function loopSections(song, loop) {
    const start = Math.max(song.from, Math.min(loop.from, song.to));
    const end = Math.min(song.to, Math.max(loop.to, start));
    const sections = [];
    if (start > song.from) sections.push({ name: "intro", from: song.from, to: start });
    sections.push({ name: "loop", from: start, to: Math.max(start + 1e-3, end) });
    if (song.to > end) sections.push({ name: "outro", from: end, to: song.to });
    return sections;
  }
  function seamDiscontinuity(buffer, boundarySample) {
    const end = Math.max(1, Math.min(buffer.length, Math.floor(boundarySample ?? buffer.length)));
    let jump = 0;
    let tailSum = 0;
    let tailCount = 0;
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const data = buffer.getChannelData(channel);
      if (data.length < 2) continue;
      const gap = Math.abs(data[end - 1] - data[0]);
      if (gap > jump) jump = gap;
      for (let index = end; index < data.length; index++) {
        tailSum += data[index] * data[index];
        tailCount += 1;
      }
    }
    const tailRms = tailCount ? Math.sqrt(tailSum / tailCount) : 0;
    return {
      jump,
      dbfs: jump > 0 ? 20 * Math.log10(jump) : -Infinity,
      tailDbfs: tailRms > 0 ? 20 * Math.log10(tailRms) : -Infinity,
      tailSeconds: tailCount / Math.max(1, buffer.numberOfChannels) / Math.max(1, buffer.sampleRate)
    };
  }
  function commonNormalizeGain(peaks, targetDb = -1) {
    const loudest = peaks.reduce((high, peak) => peak > high ? peak : high, 0);
    return normalizeGain(loudest, targetDb);
  }
  function exportTailSeconds(releases, anyReverb, reverbSeconds = 1.8) {
    const longest = releases.reduce((high, release) => release > high ? release : high, 0);
    return Math.max(longest, anyReverb ? reverbSeconds : 0) + 0.2;
  }
  function applyGain(buffer, gain) {
    if (gain === 1) return;
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const data = buffer.getChannelData(channel);
      for (let index = 0; index < data.length; index++) data[index] *= gain;
    }
  }
  function clampBuffer(buffer) {
    let clamped = 0;
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const data = buffer.getChannelData(channel);
      for (let index = 0; index < data.length; index++) {
        if (data[index] > 1) {
          data[index] = 1;
          clamped++;
        } else if (data[index] < -1) {
          data[index] = -1;
          clamped++;
        }
      }
    }
    return clamped;
  }
  function exportRange(mode, song, loop, selection) {
    const pick = () => {
      if (mode === "loop") return loop;
      if (mode === "selection" && selection.length) {
        return {
          from: Math.min(...selection.map((clip) => clip.start)),
          to: Math.max(...selection.map((clip) => clip.start + clip.duration))
        };
      }
      return song;
    };
    const range = pick();
    const from = Math.max(0, Math.min(range.from, range.to));
    const to = Math.max(from + 1, Math.max(range.from, range.to));
    return { from, to };
  }
  function stemFileName(trackName, index) {
    const clean = String(trackName ?? "").replace(/[\/:*?"<>|]/g, "").replace(/\s+/g, " ").trim().slice(0, 48);
    return `${String(index + 1).padStart(2, "0")}-${clean || "track"}.wav`;
  }
  function uniqueNames(names) {
    const used = /* @__PURE__ */ new Map();
    return names.map((name) => {
      const seen = used.get(name) ?? 0;
      used.set(name, seen + 1);
      if (!seen) return name;
      const dot = name.lastIndexOf(".");
      return dot < 0 ? `${name} (${seen + 1})` : `${name.slice(0, dot)} (${seen + 1})${name.slice(dot)}`;
    });
  }

  // src/widgets/heung/audio-engine.ts
  function noteFrequency(note) {
    return 440 * Math.pow(2, (note - 69) / 12);
  }
  var impulseCache = /* @__PURE__ */ new WeakMap();
  function seededRandom(seed) {
    let state = seed >>> 0;
    return () => {
      state = state + 1831565813 >>> 0;
      let value = Math.imul(state ^ state >>> 15, 1 | state);
      value = value + Math.imul(value ^ value >>> 7, 61 | value) ^ value;
      return ((value ^ value >>> 14) >>> 0) / 4294967296;
    };
  }
  var noiseCache = /* @__PURE__ */ new WeakMap();
  function noiseBuffer(context) {
    const cached = noiseCache.get(context);
    if (cached) return cached;
    const length = Math.floor(context.sampleRate);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    const random = seededRandom(1262572109);
    for (let index = 0; index < length; index++) data[index] = random() * 2 - 1;
    noiseCache.set(context, buffer);
    return buffer;
  }
  function scheduleDrum(context, input, pitch, velocity, at, sources) {
    const piece = drumPieceFor(pitch);
    const level = Math.max(1e-3, velocity * 0.5);
    const tone = (from, to, sweep, hold, type = "sine") => {
      const oscillator = context.createOscillator();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(from, at);
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + sweep);
      const gain = context.createGain();
      gain.gain.setValueAtTime(level, at);
      gain.gain.exponentialRampToValueAtTime(1e-4, at + hold);
      oscillator.connect(gain).connect(input);
      oscillator.start(at);
      oscillator.stop(at + hold + 0.02);
      sources.push(oscillator);
    };
    const noise = (filterType, frequency, hold, amount = 1) => {
      const source = context.createBufferSource();
      source.buffer = noiseBuffer(context);
      const filter = context.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.value = frequency;
      const gain = context.createGain();
      gain.gain.setValueAtTime(level * amount, at);
      gain.gain.exponentialRampToValueAtTime(1e-4, at + hold);
      source.connect(filter).connect(gain).connect(input);
      source.start(at);
      source.stop(at + hold + 0.02);
      sources.push(source);
    };
    if (piece === 36) {
      tone(150, 45, 0.09, 0.34);
      noise("lowpass", 320, 0.02, 0.5);
    } else if (piece === 38) {
      tone(190, 120, 0.06, 0.14, "triangle");
      noise("highpass", 1400, 0.18, 0.9);
    } else if (piece === 39) {
      for (const offset of [0, 0.012, 0.026]) {
        const shifted = at + offset;
        const source = context.createBufferSource();
        source.buffer = noiseBuffer(context);
        const filter = context.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = 1650;
        filter.Q.value = 1.4;
        const gain = context.createGain();
        gain.gain.setValueAtTime(level * 0.7, shifted);
        gain.gain.exponentialRampToValueAtTime(1e-4, shifted + 0.12);
        source.connect(filter).connect(gain).connect(input);
        source.start(shifted);
        source.stop(shifted + 0.14);
        sources.push(source);
      }
    } else if (piece === 42) noise("highpass", 7200, 0.045, 0.55);
    else if (piece === 46) noise("highpass", 6800, 0.32, 0.5);
    else if (piece === 45) tone(130, 62, 0.16, 0.32);
    else if (piece === 48) tone(232, 112, 0.14, 0.26);
    else noise("highpass", 4600, 1.15, 0.42);
  }
  function makeImpulse(context, seconds = 1.8) {
    const cached = impulseCache.get(context);
    if (cached) return cached;
    const length = Math.floor(context.sampleRate * seconds);
    const impulse = context.createBuffer(2, length, context.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      const random = seededRandom(1213550151 + channel);
      for (let index = 0; index < length; index++) {
        data[index] = (random() * 2 - 1) * Math.pow(1 - index / length, 2.8);
      }
    }
    impulseCache.set(context, impulse);
    return impulse;
  }
  function connectTrack(context, track, destination, reverb) {
    const input = context.createGain();
    const low = context.createBiquadFilter();
    low.type = "lowshelf";
    low.frequency.value = 180;
    low.gain.value = track.eqLow;
    const mid = context.createBiquadFilter();
    mid.type = "peaking";
    mid.frequency.value = 1100;
    mid.Q.value = 0.8;
    mid.gain.value = track.eqMid;
    const high = context.createBiquadFilter();
    high.type = "highshelf";
    high.frequency.value = 5200;
    high.gain.value = track.eqHigh;
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -6 - track.compressor * 30;
    compressor.ratio.value = 1 + track.compressor * 11;
    const pan = context.createStereoPanner();
    pan.pan.value = track.pan;
    const output = context.createGain();
    output.gain.value = track.mute ? 0 : track.volume;
    const reverbSend = context.createGain();
    reverbSend.gain.value = track.reverb;
    input.connect(low).connect(mid).connect(high).connect(compressor).connect(pan).connect(output).connect(destination);
    output.connect(reverbSend).connect(reverb);
    let analyser = null;
    if (typeof context.createAnalyser === "function" && !("startRendering" in context)) {
      analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      output.connect(analyser);
    }
    return { input, low, mid, high, compressor, pan, output, reverbSend, analyser };
  }
  function scheduleAutomation(graph, track, fromBeat, toBeat, fromTime, secondsPerBeat, muted) {
    const draw = (points, param, fallback) => {
      if (!points.length) return;
      param.cancelScheduledValues(fromTime);
      param.setValueAtTime(automationValueAt(points, fromBeat, fallback), fromTime);
      for (const point of [...points].sort((a, b) => a.beat - b.beat)) {
        if (point.beat <= fromBeat || point.beat > toBeat) continue;
        param.linearRampToValueAtTime(point.value, fromTime + (point.beat - fromBeat) * secondsPerBeat);
      }
    };
    if (!muted) draw(track.automation.volume, graph.output.gain, track.volume);
    draw(track.automation.pan, graph.pan.pan, track.pan);
    draw(track.automation.reverb, graph.reverbSend.gain, track.reverb);
  }
  function updateTrackGraph(graph, track, muted, at) {
    graph.low.gain.setTargetAtTime(track.eqLow, at, 0.015);
    graph.mid.gain.setTargetAtTime(track.eqMid, at, 0.015);
    graph.high.gain.setTargetAtTime(track.eqHigh, at, 0.015);
    graph.compressor.threshold.setTargetAtTime(-6 - track.compressor * 30, at, 0.015);
    graph.compressor.ratio.setTargetAtTime(1 + track.compressor * 11, at, 0.015);
    if (!track.automation.pan.length) graph.pan.pan.setTargetAtTime(track.pan, at, 0.015);
    if (!track.automation.volume.length || muted) graph.output.gain.setTargetAtTime(muted ? 0 : track.volume, at, 0.01);
    if (!track.automation.reverb.length) graph.reverbSend.gain.setTargetAtTime(track.reverb, at, 0.015);
  }
  function scheduleMidi(context, input, track, clip, fromBeat, toBeat, startTime, secondsPerBeat, sources, swing = 0, assets) {
    for (const note of clip.notes) {
      if (note.muted === true) continue;
      const absoluteBeat = swingBeat(clip.start + note.beat, swing);
      if (absoluteBeat + note.duration <= fromBeat || absoluteBeat >= toBeat) continue;
      const audibleStart = Math.max(absoluteBeat, fromBeat);
      if (track.instrument === "drum") {
        if (absoluteBeat >= fromBeat) scheduleDrum(context, input, note.pitch, note.velocity * clip.gain, startTime + (absoluteBeat - fromBeat) * secondsPerBeat, sources);
        continue;
      }
      if (track.instrument === "sampler") {
        const buffer = track.sampleAssetId ? assets?.get(track.sampleAssetId)?.buffer : void 0;
        if (!buffer) continue;
        const root = track.sampleRootPitch ?? 60;
        const at2 = startTime + (Math.max(absoluteBeat, fromBeat) - fromBeat) * secondsPerBeat;
        const endBeat = Math.min(absoluteBeat + note.duration, clip.start + clip.duration, toBeat);
        const stopAt = startTime + (endBeat - fromBeat) * secondsPerBeat;
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = samplePlaybackRate(note.pitch, root);
        const gain2 = context.createGain();
        const peak2 = Math.max(1e-4, note.velocity * clip.gain);
        const release = Math.max(0.01, track.envelope.release);
        gain2.gain.setValueAtTime(1e-4, at2);
        gain2.gain.exponentialRampToValueAtTime(peak2, at2 + Math.max(2e-3, track.envelope.attack));
        gain2.gain.setValueAtTime(peak2, Math.max(at2 + 4e-3, stopAt));
        gain2.gain.exponentialRampToValueAtTime(1e-4, stopAt + release);
        source.connect(gain2).connect(input);
        const offset = Math.max(0, (fromBeat - absoluteBeat) * secondsPerBeat);
        source.start(at2, Math.min(offset, Math.max(0, buffer.duration - 0.01)));
        source.stop(stopAt + release + 0.01);
        sources.push(source);
        continue;
      }
      const audibleEnd = Math.min(absoluteBeat + note.duration, clip.start + clip.duration, toBeat);
      const at = startTime + (audibleStart - fromBeat) * secondsPerBeat;
      const end = startTime + (audibleEnd - fromBeat) * secondsPerBeat;
      const gain = context.createGain();
      const filter = context.createBiquadFilter();
      filter.type = "lowpass";
      filter.Q.value = 0.9;
      const base = Math.max(120, Math.min(18e3, track.filter.cutoff));
      const open = Math.max(120, Math.min(18e3, base * (1 + track.filter.envelope * note.velocity)));
      filter.frequency.setValueAtTime(open, at);
      filter.frequency.exponentialRampToValueAtTime(base, at + Math.max(0.02, track.envelope.decay));
      const voices = [];
      const carrierHz = noteFrequency(note.pitch);
      for (const cents of track.detune > 0 ? [-track.detune, track.detune] : [0]) {
        const oscillator = context.createOscillator();
        oscillator.type = track.instrument;
        oscillator.frequency.value = carrierHz;
        oscillator.detune.value = cents;
        if (track.fm.amount > 0) {
          const modulator = context.createOscillator();
          modulator.type = "sine";
          modulator.frequency.value = carrierHz * track.fm.ratio;
          const depth = context.createGain();
          depth.gain.value = carrierHz * track.fm.amount * 4;
          modulator.connect(depth).connect(oscillator.frequency);
          modulator.start(at);
          modulator.stop(end + Math.max(0.01, track.envelope.release) + 0.01);
          sources.push(modulator);
        }
        voices.push(oscillator);
      }
      const peak = Math.max(1e-3, note.velocity * clip.gain * 0.18 / voices.length);
      const hold = Math.max(1e-3, peak * Math.max(0.05, track.envelope.sustain));
      const attackEnd = at + Math.max(2e-3, track.envelope.attack);
      const decayEnd = attackEnd + Math.max(5e-3, track.envelope.decay);
      gain.gain.setValueAtTime(1e-4, at);
      gain.gain.exponentialRampToValueAtTime(peak, Math.min(attackEnd, Math.max(at + 2e-3, end - 5e-3)));
      gain.gain.exponentialRampToValueAtTime(hold, Math.min(decayEnd, Math.max(attackEnd + 5e-3, end - 2e-3)));
      gain.gain.setValueAtTime(hold, Math.max(at + 6e-3, end));
      gain.gain.exponentialRampToValueAtTime(1e-4, end + Math.max(0.01, track.envelope.release));
      gain.connect(filter).connect(input);
      const tail = end + Math.max(0.01, track.envelope.release) + 0.01;
      for (const voice of voices) {
        voice.connect(gain);
        voice.start(at);
        voice.stop(tail);
        sources.push(voice);
      }
    }
  }
  function scheduleAudio(context, input, clip, asset, fromBeat, toBeat, startTime, secondsPerBeat, sources) {
    if (!asset?.buffer) return;
    const clipEnd = clip.start + clip.duration;
    if (clipEnd <= fromBeat || clip.start >= toBeat) return;
    const audibleStart = Math.max(clip.start, fromBeat);
    const audibleEnd = Math.min(clipEnd, toBeat);
    const source = context.createBufferSource();
    source.buffer = asset.buffer;
    const gain = context.createGain();
    const at = startTime + (audibleStart - fromBeat) * secondsPerBeat;
    const durationSeconds = (audibleEnd - audibleStart) * secondsPerBeat;
    const offsetSeconds = (clip.offset + audibleStart - clip.start) * secondsPerBeat;
    const level = Math.max(1e-4, clip.gain);
    gain.gain.setValueAtTime(clip.fadeIn > 0 && audibleStart === clip.start ? 1e-4 : level, at);
    if (clip.fadeIn > 0 && audibleStart === clip.start) gain.gain.linearRampToValueAtTime(level, at + Math.min(durationSeconds, clip.fadeIn * secondsPerBeat));
    if (clip.fadeOut > 0 && audibleEnd === clipEnd) {
      gain.gain.setValueAtTime(level, Math.max(at, at + durationSeconds - clip.fadeOut * secondsPerBeat));
      gain.gain.linearRampToValueAtTime(1e-4, at + durationSeconds);
    }
    source.connect(gain).connect(input);
    source.start(at, Math.min(offsetSeconds, Math.max(0, asset.buffer.duration - 1e-3)), durationSeconds);
    sources.push(source);
  }
  function scheduleProject(context, project, assets, fromBeat, toBeat, startTime, destination) {
    const sources = [];
    const secondsPerBeat = 60 / project.bpm;
    const master = context.createGain();
    master.gain.value = project.masterVolume;
    master.connect(destination);
    const reverb = context.createConvolver();
    reverb.buffer = makeImpulse(context);
    reverb.connect(master);
    const anySolo = project.tracks.some((track) => track.solo);
    for (const track of project.tracks) {
      const muted = track.mute || anySolo && !track.solo;
      const graph = connectTrack(context, { ...track, mute: muted }, master, reverb);
      scheduleAutomation(graph, track, fromBeat, toBeat, startTime, secondsPerBeat, muted);
      for (const clip of track.clips) {
        if (clip.mute) continue;
        if (clip.kind === "midi") scheduleMidi(context, graph.input, track, clip, fromBeat, toBeat, startTime, secondsPerBeat, sources, project.swing, assets);
        else scheduleAudio(context, graph.input, clip, clip.assetId ? assets.get(clip.assetId) : void 0, fromBeat, toBeat, startTime, secondsPerBeat, sources);
      }
    }
    return sources;
  }
  var HeungEngine = class {
    constructor() {
      this.context = null;
      this.sources = [];
      this.graphs = /* @__PURE__ */ new Map();
      this.master = null;
      this.reverb = null;
      this.startedAt = 0;
      this.startedBeat = 0;
      this.scheduledThroughBeat = 0;
      this.playing = false;
      this.project = null;
      this.assets = /* @__PURE__ */ new Map();
      this.scheduled = /* @__PURE__ */ new Set();
      this.onEnded = null;
      /** 미리듣기 실패 통보, 조용한 죽음 방지 */
      this.onPreviewError = null;
      this.previewContext = null;
      /** 박자 소리. 녹음, 연습용. 마디 첫 박은 높게 친다. */
      this.metronome = false;
    }
    setAssets(assets) {
      this.assets = assets;
    }
    /** 트랙별 지금 소리 크기. 0~1 의 peak/rms. 재생 중이 아니면 빈 값. */
    levels() {
      const out = /* @__PURE__ */ new Map();
      if (!this.playing) return out;
      for (const [id, graph] of this.graphs) {
        const analyser = graph.analyser;
        if (!analyser) continue;
        const data = new Float32Array(analyser.fftSize);
        analyser.getFloatTimeDomainData(data);
        let peak = 0;
        let sum = 0;
        for (let index = 0; index < data.length; index++) {
          const value = Math.abs(data[index]);
          if (value > peak) peak = value;
          sum += data[index] * data[index];
        }
        out.set(id, { peak, rms: Math.sqrt(sum / data.length) });
      }
      return out;
    }
    isPlaying() {
      return this.playing;
    }
    updateProject(project) {
      this.project = project;
      if (!this.context || !this.master || !this.reverb) return;
      const anySolo = project.tracks.some((track) => track.solo);
      const liveIds = new Set(project.tracks.map((track) => track.id));
      for (const [id, graph] of this.graphs) {
        if (!liveIds.has(id)) {
          graph.input.disconnect();
          graph.output.disconnect();
          graph.reverbSend.disconnect();
          this.graphs.delete(id);
        }
      }
      for (const track of project.tracks) {
        let graph = this.graphs.get(track.id);
        if (!graph) {
          graph = connectTrack(this.context, track, this.master, this.reverb);
          this.graphs.set(track.id, graph);
        }
        updateTrackGraph(graph, track, track.mute || anySolo && !track.solo, this.context.currentTime);
      }
      this.master.gain.setTargetAtTime(project.masterVolume, this.context.currentTime, 0.01);
    }
    play(project, beat) {
      this.stop();
      const AC = window.AudioContext || window.webkitAudioContext;
      this.context = new AC();
      this.master = this.context.createGain();
      this.master.connect(this.context.destination);
      this.reverb = this.context.createConvolver();
      this.reverb.buffer = makeImpulse(this.context);
      this.reverb.connect(this.master);
      this.playing = true;
      this.startedBeat = beat;
      this.startedAt = this.context.currentTime + 0.04;
      this.scheduledThroughBeat = beat;
      this.scheduled.clear();
      this.updateProject(project);
      this.scheduleTick();
      this.schedulerTimer = window.setInterval(() => this.scheduleTick(), 40);
    }
    currentBeat() {
      if (!this.playing || !this.context || !this.project) return this.startedBeat;
      return this.startedBeat + Math.max(0, this.context.currentTime - this.startedAt) / (60 / this.project.bpm);
    }
    stop() {
      this.playing = false;
      if (this.schedulerTimer !== void 0) window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = void 0;
      for (const source of this.sources) {
        try {
          source.stop();
        } catch (_) {
        }
      }
      this.sources = [];
      this.scheduled.clear();
      this.graphs.clear();
      this.master = null;
      this.reverb = null;
      if (this.context) void this.context.close();
      this.context = null;
    }
    /** 음 하나 미리듣기, 컨텍스트 **1개 재사용**. 호출마다 생성 시 문서당 상한(크롬 약 6개) 초과로 무음 */
    async preview(track, pitch, velocity = 0.8) {
      try {
        if (!this.previewContext) {
          const AC = window.AudioContext || window.webkitAudioContext;
          this.previewContext = new AC();
        }
        const context = this.previewContext;
        if (context.state === "suspended") await context.resume();
        const clip = { id: "preview", trackId: track.id, kind: "midi", name: "", start: 0, duration: 1, offset: 0, gain: 1, fadeIn: 0, fadeOut: 0, mute: false, locked: false, notes: [{ id: "note", beat: 0, duration: 0.35, pitch, velocity }] };
        scheduleProject(context, { ...{}, bpm: 120, masterVolume: 0.8, tracks: [{ ...track, clips: [clip] }] }, this.assets, 0, 1, context.currentTime + 0.01, context.destination);
      } catch (error) {
        this.previewContext = null;
        this.onPreviewError?.(error instanceof Error ? error.message : "\uBBF8\uB9AC\uB4E3\uAE30 \uC2E4\uD328");
      }
    }
    dispose() {
      this.stop();
      if (this.previewContext) void this.previewContext.close();
      this.previewContext = null;
    }
    scheduleTick() {
      const context = this.context, project = this.project;
      if (!this.playing || !context || !project) return;
      const beat = this.currentBeat();
      const endBeat = this.endBeat(project);
      if (beat >= endBeat - 1e-3) {
        if (project.loop) {
          for (const source of this.sources) {
            try {
              source.stop();
            } catch (_) {
            }
          }
          this.sources = [];
          this.scheduled.clear();
          this.startedBeat = project.loopStart;
          this.startedAt = context.currentTime + 0.012;
          this.scheduledThroughBeat = project.loopStart;
        } else {
          this.stop();
          this.onEnded?.();
          return;
        }
      }
      const secondsPerBeat = 60 / project.bpm;
      const horizonBeat = Math.min(endBeat, this.currentBeat() + 0.24 / secondsPerBeat);
      const from = Math.max(this.scheduledThroughBeat, this.currentBeat());
      if (horizonBeat <= from) return;
      const fromTime = this.startedAt + (from - this.startedBeat) * secondsPerBeat;
      for (const track of project.tracks) {
        const graph = this.graphs.get(track.id);
        if (!graph) continue;
        for (const clip of track.clips) {
          if (clip.mute) continue;
          if (clip.kind === "audio") {
            const key = `audio:${clip.id}`;
            if (this.scheduled.has(key) || clip.start + clip.duration <= from || clip.start >= horizonBeat) continue;
            this.scheduled.add(key);
            scheduleAudio(context, graph.input, clip, clip.assetId ? this.assets.get(clip.assetId) : void 0, from, endBeat, fromTime, secondsPerBeat, this.sources);
          } else for (const note of clip.notes) {
            if (note.muted === true) continue;
            const absolute = clip.start + note.beat;
            const key = `note:${clip.id}:${note.id}`;
            if (this.scheduled.has(key) || absolute + note.duration <= from || absolute >= horizonBeat) continue;
            this.scheduled.add(key);
            scheduleMidi(context, graph.input, track, { ...clip, notes: [note] }, from, endBeat, fromTime, secondsPerBeat, this.sources, project.swing, this.assets);
          }
        }
      }
      for (const track of project.tracks) {
        const graph = this.graphs.get(track.id);
        if (!graph || !["volume", "pan", "reverb"].some((key) => track.automation[key].length)) continue;
        const anySolo = project.tracks.some((item) => item.solo);
        scheduleAutomation(graph, track, from, horizonBeat, fromTime, secondsPerBeat, track.mute || anySolo && !track.solo);
      }
      if (this.metronome) {
        for (let beat2 = Math.ceil(from - 1e-6); beat2 < horizonBeat; beat2++) {
          const key = `click:${beat2}`;
          if (this.scheduled.has(key)) continue;
          this.scheduled.add(key);
          this.click(context, fromTime + (beat2 - from) * secondsPerBeat, beat2 % Math.max(1, project.beatsPerBar) === 0);
        }
      }
      this.scheduledThroughBeat = horizonBeat;
    }
    /** 짧은 딸깍. 트랙 그래프를 안 거치고 마스터로 바로 간다 (믹서에 안 섞인다). */
    click(context, when, accent) {
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = "square";
      osc.frequency.value = accent ? 1600 : 1e3;
      gain.gain.setValueAtTime(1e-4, when);
      gain.gain.exponentialRampToValueAtTime(accent ? 0.32 : 0.18, when + 2e-3);
      gain.gain.exponentialRampToValueAtTime(1e-4, when + 0.055);
      osc.connect(gain);
      gain.connect(this.master || context.destination);
      osc.start(when);
      osc.stop(when + 0.07);
      this.sources.push(osc);
    }
    endBeat(project) {
      return project.loop ? project.loopEnd : Math.max(project.loopEnd, ...project.tracks.flatMap((track) => track.clips.map((clip) => clip.start + clip.duration)), this.startedBeat + 1);
    }
  };
  async function renderProject(project, assets, fromBeat, toBeat, sampleRate = 44100, channels = 2) {
    const tail = exportTailSeconds(project.tracks.map((track) => track.envelope.release), project.tracks.some((track) => track.reverb > 0));
    const duration = Math.max(0.1, (toBeat - fromBeat) * (60 / project.bpm) + tail);
    const context = new OfflineAudioContext(Math.max(1, Math.min(2, channels)), Math.ceil(duration * sampleRate), sampleRate);
    scheduleProject(context, project, assets, fromBeat, toBeat, 0, context.destination);
    return context.startRendering();
  }

  // ../karmolab/src/lib/i18n-registry.ts
  var DEFAULT_LOCALE = "ko";
  var LOCALES = [
    {
      "code": "ko",
      "prefix": "",
      "htmlLang": "ko",
      "ogLocale": "ko_KR",
      "endonym": "\uD55C\uAD6D\uC5B4",
      "source": true,
      "enabled": true
    },
    {
      "code": "en",
      "prefix": "/en",
      "htmlLang": "en",
      "ogLocale": "en_US",
      "endonym": "English",
      "source": false,
      "enabled": true
    },
    {
      "code": "ja",
      "prefix": "/ja",
      "htmlLang": "ja",
      "ogLocale": "ja_JP",
      "endonym": "\u65E5\u672C\u8A9E",
      "source": false,
      "enabled": true
    }
  ];

  // ../karmolab/src/lib/i18n.ts
  var ENABLED_LOCALES = LOCALES.filter((l) => l.enabled);
  var PREF_KEY = "karmolab_locale";
  var store = typeof window !== "undefined" && (window.__KARMO_I18N || (window.__KARMO_I18N = {})) || {};
  function fromPath(pathname) {
    if (typeof pathname !== "string") return null;
    for (const l of ENABLED_LOCALES) {
      if (!l.prefix) continue;
      if (pathname === l.prefix || pathname.startsWith(l.prefix + "/")) return l.code;
    }
    return null;
  }
  function fromDocument() {
    if (typeof document === "undefined") return null;
    const raw = document.documentElement?.getAttribute("lang");
    if (!raw) return null;
    const base = String(raw).toLowerCase().split("-")[0];
    return ENABLED_LOCALES.find((l) => l.code === base)?.code || null;
  }
  function fromNavigator() {
    const wanted = typeof navigator !== "undefined" && navigator.languages || [];
    for (const raw of wanted) {
      const base = String(raw).toLowerCase().split("-")[0];
      const hit = ENABLED_LOCALES.find((l) => l.code === base);
      if (hit) return hit.code;
    }
    return null;
  }
  var current = null;
  function locale() {
    if (current) return current;
    if (typeof window === "undefined") return DEFAULT_LOCALE;
    current = window.__KARMO_LOCALE || (typeof location !== "undefined" ? fromPath(location.pathname) : null) || fromDocument() || safeGet(PREF_KEY) || fromNavigator() || DEFAULT_LOCALE;
    if (!ENABLED_LOCALES.some((l) => l.code === current)) current = DEFAULT_LOCALE;
    return current;
  }
  function safeGet(k) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  }
  var pending = /* @__PURE__ */ new Map();
  var CatalogLoadError = class extends Error {
    constructor(code, ns) {
      super(`[i18n] Failed to load catalog: ${code}/${ns}`);
      this.name = "CatalogLoadError";
    }
  };
  function catalogUrl(code, ns) {
    const tag = typeof window !== "undefined" && window.KARMOLAB_BUILD_PRINT || "";
    return `/apps/karmolab/js/i18n/${code}/${ns}.js` + (tag ? `?b=${tag}` : "");
  }
  function have(code, ns) {
    return !!store[code]?.[ns];
  }
  function fetchOnce(code, ns, bust) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = catalogUrl(code, ns) + (bust ? (catalogUrl(code, ns).includes("?") ? "&" : "?") + "r=" + bust : "");
      s.onload = () => {
        if (have(code, ns)) {
          resolve();
          return;
        }
        reject(new CatalogLoadError(code, ns));
      };
      s.onerror = () => reject(new CatalogLoadError(code, ns));
      document.head.appendChild(s);
    });
  }
  function inject(code, ns) {
    const key = code + "/" + ns;
    const already = pending.get(key);
    if (already) return already;
    const p = fetchOnce(code, ns, 0).catch(() => new Promise((r) => setTimeout(r, 400)).then(() => fetchOnce(code, ns, 1))).catch(() => new Promise((r) => setTimeout(r, 1200)).then(() => fetchOnce(code, ns, 2)));
    const tracked = p.finally(() => pending.delete(key));
    pending.set(key, tracked);
    return tracked;
  }
  function known(ns) {
    const list = typeof window !== "undefined" && window.__KARMO_I18N_NS || null;
    return !list || list.includes(ns);
  }
  async function loadNamespace(ns) {
    if (!known(ns)) return;
    const code = locale();
    const jobs = [];
    if (!have(code, ns)) {
      const own = inject(code, ns);
      jobs.push(code === DEFAULT_LOCALE ? own : own.catch(() => void 0));
    }
    if (code !== DEFAULT_LOCALE && !have(DEFAULT_LOCALE, ns)) jobs.push(inject(DEFAULT_LOCALE, ns));
    if (jobs.length) await Promise.all(jobs);
  }
  if (typeof window !== "undefined") window.__KARMO_LOAD_NAMESPACE = loadNamespace;

  // ../karmolab/src/widgets/tools/shared/media.ts
  function toWav(buffer, extraChunks) {
    const numCh = buffer.numberOfChannels;
    const extra = extraChunks?.length ?? 0;
    const len = buffer.length * numCh * 2 + 44 + extra;
    const view = new DataView(new ArrayBuffer(len));
    const w = (off2, s) => {
      for (let i = 0; i < s.length; i++) view.setUint8(off2 + i, s.charCodeAt(i));
    };
    w(0, "RIFF");
    view.setUint32(4, len - 8, true);
    w(8, "WAVE");
    w(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numCh, true);
    view.setUint32(24, buffer.sampleRate, true);
    view.setUint32(28, buffer.sampleRate * numCh * 2, true);
    view.setUint16(32, numCh * 2, true);
    view.setUint16(34, 16, true);
    w(36, "data");
    view.setUint32(40, len - 44 - extra, true);
    const chans = [];
    for (let c = 0; c < numCh; c++) chans.push(buffer.getChannelData(c));
    let off = 44;
    for (let i = 0; i < buffer.length; i++) {
      for (let c = 0; c < numCh; c++) {
        const s = Math.max(-1, Math.min(1, chans[c][i]));
        view.setInt16(off, s < 0 ? s * 32768 : s * 32767, true);
        off += 2;
      }
    }
    if (extraChunks && extra) new Uint8Array(view.buffer).set(extraChunks, off);
    return new Blob([view], { type: "audio/wav" });
  }
  async function toOggVorbis(buffer, quality = 4) {
    await Toolbox.ensureScript?.("vendor/wasm-media-encoder.min");
    const global = window.WasmMediaEncoder;
    if (!global) throw new Error("OGG \uC778\uCF54\uB354\uB97C \uBABB \uBD88\uB7EC\uC654\uB2E4");
    const tag = [...document.querySelectorAll("script")].map((element) => element.src).find((src) => src.includes("wasm-media-encoder.min.js"));
    const wasmUrl = tag ? tag.replace(/wasm-media-encoder\.min\.js.*$/, "ogg-vorbis.wasm") : "js/vendor/ogg-vorbis.wasm";
    const encoder = await global.createEncoder("audio/ogg", wasmUrl);
    const channels = Math.min(2, buffer.numberOfChannels);
    encoder.configure({ sampleRate: buffer.sampleRate, channels, vbrQuality: quality });
    const pcm = [];
    for (let channel = 0; channel < channels; channel++) pcm.push(buffer.getChannelData(channel));
    const chunks = [];
    const block = 8192;
    for (let at = 0; at < buffer.length; at += block) {
      const slice = pcm.map((data) => data.subarray(at, Math.min(at + block, buffer.length)));
      const encoded = encoder.encode(slice);
      if (encoded.length) chunks.push(encoded.slice());
    }
    const tail = encoder.finalize();
    if (tail.length) chunks.push(tail.slice());
    let size = 0;
    for (const chunk of chunks) size += chunk.length;
    const out = new Uint8Array(size);
    let write = 0;
    for (const chunk of chunks) {
      out.set(chunk, write);
      write += chunk.length;
    }
    return new Blob([out], { type: "audio/ogg" });
  }

  // src/widgets/heung/storage.ts
  var PROJECT_KEY = "karmolab_heung_project_v1";
  var LEGACY_PROJECT_KEY = "karmolab_karmo_studio_project_v1";
  var PREV_PROJECT_KEY = "karmolab_heung_project_prev_v1";
  function migrateLegacy() {
    try {
      if (localStorage.getItem(PROJECT_KEY) !== null) return;
      const old = localStorage.getItem(LEGACY_PROJECT_KEY);
      if (old === null) return;
      localStorage.setItem(PROJECT_KEY, old);
      localStorage.removeItem(LEGACY_PROJECT_KEY);
    } catch (_) {
    }
  }
  var DB_NAME = "heung-v1";
  var STORE_NAME = "assets";
  function openDb() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Could not open audio storage"));
    });
  }
  async function dbSet(id, bytes) {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put(bytes, id);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    db.close();
  }
  async function dbGet(id) {
    const db = await openDb();
    const result = await new Promise((resolve, reject) => {
      const request = db.transaction(STORE_NAME).objectStore(STORE_NAME).get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return result;
  }
  function saveProject(project) {
    const compact = { ...project, assets: project.assets.map(({ dataUrl: _dataUrl, ...asset }) => asset), updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
    localStorage.setItem(PROJECT_KEY, projectJson(compact, false));
  }
  function backupCurrent() {
    const raw = localStorage.getItem(PROJECT_KEY);
    if (!raw) return false;
    try {
      localStorage.setItem(PREV_PROJECT_KEY, raw);
      return true;
    } catch (_) {
      return false;
    }
  }
  function loadPrevious() {
    const raw = localStorage.getItem(PREV_PROJECT_KEY);
    if (!raw) return null;
    try {
      return normalizeProject(JSON.parse(raw));
    } catch (_) {
      return null;
    }
  }
  function savedAt() {
    const raw = localStorage.getItem(PROJECT_KEY);
    if (!raw) return null;
    try {
      const value = JSON.parse(raw).updatedAt;
      return typeof value === "string" ? value : null;
    } catch (_) {
      return null;
    }
  }
  function loadProject() {
    migrateLegacy();
    const raw = localStorage.getItem(PROJECT_KEY);
    if (!raw) return null;
    try {
      return normalizeProject(JSON.parse(raw));
    } catch (_) {
      return null;
    }
  }
  async function addAsset(file, asset) {
    await dbSet(asset.id, await file.arrayBuffer());
  }
  async function hydrateAssets(project, context) {
    const map = /* @__PURE__ */ new Map();
    for (const asset of project.assets) {
      let bytes;
      if (asset.dataUrl) bytes = await (await fetch(asset.dataUrl)).arrayBuffer();
      else {
        try {
          bytes = await dbGet(asset.id);
        } catch (_) {
          bytes = void 0;
        }
      }
      const runtime = { ...asset };
      if (bytes) {
        try {
          runtime.buffer = await context.decodeAudioData(bytes.slice(0));
        } catch (_) {
        }
      }
      map.set(asset.id, runtime);
    }
    return map;
  }
  function bytesToDataUrl(bytes, type) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(new Blob([bytes], { type }));
    });
  }
  async function portableProject(project) {
    const assets = [];
    for (const asset of project.assets) {
      let dataUrl = asset.dataUrl;
      if (!dataUrl) {
        try {
          const bytes = await dbGet(asset.id);
          if (bytes) dataUrl = await bytesToDataUrl(bytes, asset.type);
        } catch (_) {
        }
      }
      assets.push({ ...asset, dataUrl });
    }
    return projectJson({ ...project, assets }, true);
  }
  async function importPortable(json) {
    const project = normalizeProject(JSON.parse(json));
    for (const asset of project.assets) {
      if (!asset.dataUrl) continue;
      const bytes = await (await fetch(asset.dataUrl)).arrayBuffer();
      try {
        await dbSet(asset.id, bytes);
      } catch (_) {
      }
    }
    return project;
  }

  // src/widgets/heung/history.ts
  var ProjectHistory = class {
    constructor(initial, normalize, limit = 60) {
      this.normalize = normalize;
      this.limit = limit;
      this.past = [];
      this.future = [];
      this.mergeKey = "";
      this.mergeUntil = 0;
      this.current = JSON.stringify(initial);
    }
    record(value, mergeKey = "", now = Date.now()) {
      const next = JSON.stringify(value);
      if (next === this.current) return false;
      const merge = Boolean(mergeKey) && mergeKey === this.mergeKey && now <= this.mergeUntil && this.past.length > 0;
      if (!merge) {
        this.past.push(this.current);
        if (this.past.length > this.limit) this.past.shift();
      }
      this.current = next;
      this.future.length = 0;
      this.mergeKey = mergeKey;
      this.mergeUntil = mergeKey ? now + 700 : 0;
      return true;
    }
    undo(value) {
      return this.restore(value, this.past, this.future);
    }
    redo(value) {
      return this.restore(value, this.future, this.past);
    }
    reset(value) {
      this.current = JSON.stringify(value);
      this.past.length = 0;
      this.future.length = 0;
      this.mergeKey = "";
      this.mergeUntil = 0;
    }
    restore(value, from, to) {
      const serialized = from.pop();
      if (!serialized) return { value, changed: false };
      to.push(this.current);
      this.current = serialized;
      this.mergeKey = "";
      this.mergeUntil = 0;
      return { value: this.normalize(JSON.parse(serialized)), changed: true };
    }
  };

  // src/widgets/heung/styles.ts
  var HEUNG_CSS = `
    .hu-root { --hu-head:172px; --hu-beat:72px; display:flex; flex-direction:column; width:100%; user-select:none;
      height:calc(100dvh - 150px); min-height:620px; overflow:hidden auto; color:var(--text-primary);
      /* \uBC15\uC790 \uC904\uC740 \uB208\uAE08\uC774\uB77C \uB0A8\uAE30\uB418 \uC544\uC8FC \uC605\uAC8C */
      --border:rgba(248,245,236,.055); --border-hover:rgba(248,245,236,.12); --hu-loop:var(--k-orange2); }
    .hu-root input,.hu-root textarea { user-select:text; }
    .hu-toolbar { display:flex; align-items:center; gap:7px 6px; padding:10px 14px; flex-wrap:wrap; flex:none;
      background:var(--k-solid); position:relative; z-index:8; }
    .hu-toolbar > * { width:auto; flex:0 0 auto; margin:0; }
    .hu-brand { display:grid; place-items:center; width:30px; height:30px; border-radius:50%; font:700 14px/1 var(--font-sans); margin-right:4px !important; color:var(--k-n0); background:var(--k-line); }
    #ktMain .hu-root .btn { --ic:16px; min-height:34px; padding:0 11px; gap:6px; border-radius:17px; font-size:13px; }
    #ktMain .hu-root .btn-tool { background:var(--k-faint); color:var(--text-primary); }
    #ktMain .hu-root .btn-tool:hover { background:var(--k-faint-hi); }
    #ktMain .hu-root .btn-tool.is-on { border-radius:0; background:var(--ke-on); box-shadow:var(--ke-on-line); }
    #ktMain .hu-root .btn-tool.is-recording { border-radius:0; color:var(--k-red2); background:var(--k-core); }
    #ktMain .hu-toolbar :is([data-act=undo],[data-act=redo],[data-act=back],[data-act=stop],[data-act=zoom-out],[data-act=zoom-in],[data-act=help]) { width:34px; padding:0; }
    #ktMain .hu-toolbar [data-act=play] { width:40px; height:40px; border-radius:50%; padding:0; --ic:18px; }
    /* \uACE1\uC744 \uB0B4\uBCF4\uB0B4\uB294 \uAC83 \uD558\uB098\uB9CC \uD06C\uB9BC */
    #ktMain .hu-root :is([data-act=export-wav],[data-export-act=go]) { color:var(--k-on-line); background:var(--k-line); font-weight:700; box-shadow:0 4px 10px rgba(0,0,0,.36); }
    #ktMain .hu-root :is([data-act=export-wav],[data-export-act=go]):hover { background:#fff; }
    .hu-toolbar label { display:inline-flex; align-items:center; gap:8px; font:600 13px/1.2 var(--font-sans); color:var(--k-sub); }
    #ktMain .hu-root :is(select,input:is([type=number],[type=text],:not([type]))) { min-height:32px; font-size:13px; }
    #ktMain .hu-root select.hu-number { padding:0 26px 0 10px; background-position:right 8px center; }
    #ktMain .hu-root [data-overlap-mode] { width:84px !important; }
    #ktMain .hu-project-name { width:150px; background:transparent; font-size:15px; font-weight:700; }
    .hu-number { width:74px !important; min-width:74px; flex:none; }
    .hu-time { min-width:82px; font:700 15px var(--font-sans); font-variant-numeric:tabular-nums; text-align:center; color:var(--text-primary); }
    .hu-spacer { flex:1 1 20px !important; }
    /* \uCC3D\uC774 \uB0AE\uC73C\uBA74 \uD3B8\uC9D1\uAE30\uAC00 \uC790\uB9AC\uB97C \uB2E4 \uCC28\uC9C0\uD574 \uD2B8\uB799 \uCE78 \uB192\uC774\uAC00 0 \uC774 \uB428. \uCD5C\uC18C \uB192\uC774\uB97C \uC9C0\uD0A4\uACE0 \uB118\uCE58\uBA74 \uD310\uC774 \uAD6C\uB984 */
    .hu-work { display:grid; grid-template-columns:minmax(0, 1fr) 260px; min-height:470px; flex:1 0 0; }
    .hu-arranger { min-width:0; min-height:0; display:flex; flex-direction:column; }
    .hu-scroll { position:relative; overflow:auto; min-height:0; flex:1; background:var(--k-n0); }
    .hu-scroll { touch-action:pan-x pan-y; }
    .hu-ruler { position:sticky; top:0; z-index:7; height:30px; min-width:100%; background:var(--k-solid); }
    .hu-ruler { cursor:text; }
    .hu-loop { cursor:grab; }
    .hu-loop-grip { position:absolute; top:0; bottom:0; width:7px; left:0; cursor:ew-resize; background:var(--hu-loop); }
    .hu-loop-grip.is-end { left:auto; right:0; }
    .hu-ruler-head { position:sticky; left:0; z-index:2; width:var(--hu-head); height:30px; background:var(--k-solid); }
    .hu-mark { position:absolute; top:0; height:30px; border-left:1px solid var(--border); color:var(--text-tertiary); font:600 12px var(--font-sans); padding:6px; }
    .hu-track-row { display:grid; grid-template-columns:var(--hu-head) auto; min-height:var(--hu-row,84px); box-shadow:0 2px 0 rgba(13,14,17,.9); }
    .hu-track-head { position:relative; }
    .hu-track-resize { position:absolute; left:0; right:0; bottom:-3px; height:7px; cursor:ns-resize; z-index:6; }
    .hu-track-resize:hover { background:var(--k-line); }
    .hu-track-head { position:sticky; left:0; z-index:5; padding:7px 8px; background:#1b1d21; }
    .hu-track-title { display:flex; align-items:center; gap:5px; }
    .hu-track-color { width:9px; height:9px; border-radius:50%; flex:none; }
    #ktMain .hu-track-title input { min-width:0; width:100%; min-height:20px; padding:0 2px; background:transparent; color:var(--text-primary); font-size:13px; }
    .hu-track-actions { display:flex; gap:3px; margin:5px 0; }
    /* \uB192\uC774 24px (WCAG 2.5.8). 23px \uC774\uB77C 1px \uBAA8\uC790\uB790\uB2E4 */
    .hu-mini { --ic:13px; width:25px; height:24px; padding:0; border:0; background:var(--k-faint); color:var(--text-secondary); font:700 12px var(--font-sans); cursor:pointer; }
    .hu-mini:hover { background:var(--k-faint-hi); }
    .hu-mini:disabled { opacity:.36; }
    .hu-mini.is-on { background:var(--k-core-hi); color:var(--text-primary); box-shadow:inset 0 -2px 0 var(--k-line); }
    .hu-mini[data-meter-reset] { width:auto; margin-top:6px; padding:0 10px; }
    .hu-mini { white-space:nowrap; }
    #ktMain .hu-track-head input[type=range] { width:120px; height:14px; background-size:100% 5px; }
    #ktMain .hu-track-head input[type=range]::-webkit-slider-runnable-track { height:14px; }
    #ktMain .hu-track-head input[type=range]::-webkit-slider-thumb { width:5px; height:14px; }
    .hu-lane { position:relative; height:84px; background-image:linear-gradient(to right, var(--border) 1px, transparent 1px);
      background-size:var(--hu-beat) 100%; }
    .hu-lane,.hu-clip,.hu-handle,.hu-note,.hu-note-handle,[data-piano],[data-velocity],.hu-loop,.hu-loop-grip,.hu-track-resize,.hu-track-grip { touch-action:none; }
    .hu-lane::after { content:""; position:absolute; inset:0; pointer-events:none; background-image:linear-gradient(to right, transparent calc(100% - 1px), color-mix(in srgb, var(--border) 55%, transparent) 1px); background-size:calc(var(--hu-beat) / 4) 100%; opacity:.45; }
    .hu-clip { position:absolute; top:9px; height:64px; min-width:8px;
      background:color-mix(in srgb, var(--clip) 46%, var(--k-n0)); overflow:hidden; cursor:grab; z-index:2; user-select:none; }
    .hu-root[data-tool="slice"] .hu-clip { cursor:col-resize; }
    .hu-root[data-tool="select"] .hu-lane { cursor:default; }
    .hu-root[data-tool="draw"] .hu-lane[data-kind="midi"] { cursor:crosshair; }
    .hu-clip.is-selected { box-shadow:inset 0 -4px 0 var(--k-line); background:color-mix(in srgb, var(--clip) 72%, var(--k-n0)); }
    .hu-clip-name { height:20px; padding:3px 7px; font:650 12px var(--font-sans); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .hu-midi-notes { position:absolute; inset:23px 5px 5px; }
    .hu-midi-note { position:absolute; height:4px; border-radius:var(--radius-sm); background:color-mix(in srgb, var(--clip) 55%, white); }
    .hu-wave-svg { position:absolute; inset:23px 4px 4px; width:calc(100% - 8px); height:calc(100% - 27px); overflow:visible; color:color-mix(in srgb,var(--clip) 52%,white); }
    .hu-wave-svg path { fill:none; stroke:currentColor; stroke-width:1; vector-effect:non-scaling-stroke; }
    .hu-wave-missing { position:absolute; inset:26px 6px 5px; display:grid; place-items:center; color:var(--text-tertiary); font:12px var(--font-sans); }
    .hu-audio-editor { flex:1; min-height:0; position:relative; display:flex; flex-direction:column; padding:16px; gap:12px; }
    .hu-audio-wave { position:relative; flex:1; min-height:110px; background:rgba(0,0,0,.44); overflow:hidden; }
    .hu-audio-wave .hu-wave-svg { inset:12px; width:calc(100% - 24px); height:calc(100% - 24px); }
    .hu-audio-zero { position:absolute; left:0; right:0; top:50%; border-top:1px solid var(--border-hover); opacity:.55; }
    .hu-audio-controls { display:grid; grid-template-columns:repeat(4,minmax(110px,1fr)); gap:10px; }
    .hu-audio-controls .hu-field { grid-template-columns:70px minmax(0,1fr); }
    .hu-handle { position:absolute; top:0; right:0; width:8px; height:100%; cursor:ew-resize; background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--clip) 70%,white)); }
    .hu-playhead { position:absolute; top:30px; bottom:0; width:2px; background:var(--k-line); z-index:6; pointer-events:none; box-shadow:0 0 8px rgba(0,0,0,.6); }
    .hu-guide { display:flex; align-items:center; gap:8px 18px; flex-wrap:wrap; padding:8px 14px; background:var(--bg-tertiary); color:var(--text-secondary); font:500 13px var(--font-sans); }
    .hu-guide[hidden] { display:none; }
    .hu-guide b { color:var(--accent-ink); }
    .hu-guide em { font-style:normal; color:var(--text-primary); }
    .hu-guide small { color:var(--text-tertiary); font:500 13px/1.35 var(--font-sans); }
    .hu-lane-hint { position:absolute; left:12px; top:50%; transform:translateY(-50%); color:var(--text-tertiary); font:500 13px var(--font-sans); pointer-events:none; white-space:nowrap; }
    .hu-lane { position:relative; }
    .hu-track-row.is-folded .hu-lane-hint { display:none; }
    .hu-track-row.is-folded { min-height:22px; }
    .hu-track-row.is-folded .hu-track-resize { display:none; }
    .hu-track-row.is-folded .hu-track-head { padding:2px 7px; overflow:hidden; }
    .hu-track-row.is-folded .hu-track-head input[type=range] { display:none; }
    .hu-track-row.is-folded .hu-lane { height:20px; }
    .hu-track-row.is-folded .hu-clip { height:20px; }
    .hu-track-row.is-folded .hu-clip-name, .hu-track-row.is-folded .hu-midi-notes, .hu-track-row.is-folded .hu-wave-svg, .hu-track-row.is-folded .hu-wave-missing { display:none; }
    .hu-track-row.is-dragging { opacity:.45; }
    .hu-track-row.is-drop-before { box-shadow:inset 0 3px 0 var(--k-line); }
    .hu-track-row.is-drop-after { box-shadow:inset 0 -3px 0 var(--k-line); }
    .hu-track-grip { cursor:grab; padding:0 3px; color:var(--text-tertiary); font:11px var(--font-mono); }
    .hu-marker { position:absolute; top:0; height:30px; z-index:8; display:flex; align-items:center; gap:3px; padding:0 5px 0 3px; border-left:3px solid var(--k-orange1); background:color-mix(in srgb,var(--k-orange1) 26%,var(--k-solid)); color:var(--text-primary); font:600 12px var(--font-sans); white-space:nowrap; cursor:grab; }
    .hu-marker:hover { background:color-mix(in srgb,var(--k-orange1) 42%,var(--k-solid)); }
    .hu-auto { position:relative; height:46px; background:rgba(248,245,236,.035); cursor:crosshair; }
    .hu-auto svg { position:absolute; inset:0; width:100%; height:100%; overflow:visible; }
    .hu-auto path { fill:none; stroke:var(--accent); stroke-width:1.5; }
    .hu-auto i { position:absolute; width:9px; height:9px; margin:-5px 0 0 -5px; border-radius:50%; background:var(--accent); border:1px solid var(--bg-primary); cursor:grab; }
    .hu-clip.is-muted { opacity:.4; filter:saturate(.3); }
    .hu-clip.is-locked { cursor:not-allowed; }
    .hu-clip.is-locked .hu-clip-name::after { content:', \uC7A0\uAE08'; }
    .hu-clip.is-locked .hu-handle { display:none; }
    .hu-clip.is-muted .hu-clip-name::before { content:'\uC18C\uB9AC \uB054, '; }
    /* \uC178\uC774 \uC0C1\uD0DC\uC904 \uC606\uC5D0 \uBD99\uC774\uB294 \uC774\uC5B4\uC11C \uC904. \uB2E4\uC12F \uB2E8\uCD94\uAC00 390px \uB97C \uB118\uACA8 \uD654\uBA74 \uBC16\uC73C\uB85C \uB098\uAC14\uB2E4 . 
       \uB0B4 \uD310 \uC548\uC5D0 \uB4E4\uC5B4\uC628 \uAC83\uC774\uB2C8 \uC5EC\uAE30\uC11C \uC811\uAC70\uB098 \uAD74\uB7EC\uAC00\uAC8C \uD55C\uB2E4. */
    .hu-root .tool-next-row { max-width:100%; overflow-x:auto; flex-wrap:nowrap; }
    .hu-root .tool-next-btn { flex:none; }
    /* \uD2B8\uB799 \uC774\uB984\uCE78\uC740 \uC881\uC740 \uBA38\uB9AC\uC5D0\uC11C \uB298 \uAE38\uB2E4. \uCD5C\uC18C\uD3ED\uC744 \uD480\uC5B4 \uBA38\uB9AC \uC548\uC5D0 \uB4E4\uC5B4\uC624\uAC8C \uD55C\uB2E4. */
    .hu-track-title { min-width:0; }
    .hu-track-title input { min-width:0; width:100%; }
    .hu-auto-pick { display:flex; gap:3px; margin-top:4px; }
    .hu-auto-tag { position:sticky; float:left; left:6px; top:2px; width:max-content; font:12px var(--font-sans); color:var(--text-tertiary); pointer-events:none; }
    .hu-lane.is-drop { box-shadow:inset 0 0 0 2px var(--accent); }
    .hu-help { position:fixed; left:50%; top:8%; transform:translateX(-50%); z-index:1000; width:min(620px,94vw); max-height:84dvh; overflow:auto; padding:22px 24px; background:var(--k-solid); box-shadow:0 24px 60px rgba(0,0,0,.6); }
    .hu-help-head { display:flex; align-items:center; justify-content:space-between; margin-bottom:14px; font:700 17px var(--font-sans); color:var(--text-primary); }
    .hu-help-body { display:grid; grid-template-columns:repeat(auto-fit,minmax(240px,1fr)); gap:10px 18px; }
    .hu-help h5 { margin:0 0 4px; font:650 13px var(--font-sans); color:var(--text-primary); }
    .hu-help p { display:flex; gap:8px; align-items:baseline; margin:0 0 3px; font:500 13px var(--font-sans); color:var(--text-secondary); }
    .hu-help .hu-keys { flex:none; display:flex; gap:3px; }
    .hu-help kbd { padding:2px 7px; background:var(--k-faint); color:var(--text-primary); font:600 12px var(--font-sans); }
    .hu-export { position:fixed; left:50%; top:12%; transform:translateX(-50%); z-index:1000; width:min(420px,92vw); padding:22px 24px; background:var(--k-solid); box-shadow:0 24px 60px rgba(0,0,0,.6); display:grid; gap:8px; }
    .hu-export h2 { margin:0 0 6px; font:700 17px var(--font-sans); color:var(--text-primary); }
    .hu-export label { display:flex; align-items:center; justify-content:space-between; gap:10px; font:600 14px var(--font-sans); color:var(--text-secondary); }
    #ktMain .hu-export select { width:auto; min-width:120px; }
    .hu-export-note { font:500 13px var(--font-sans); color:var(--text-tertiary); line-height:1.5; }
    .hu-export-actions { display:flex; gap:6px; justify-content:flex-end; }
    .hu-piano-tools { flex:none; display:flex; align-items:center; gap:6px; flex-wrap:wrap; padding:7px 14px; background:var(--k-solid); }
    .hu-piano-tools label { display:flex; align-items:center; gap:8px; color:var(--text-secondary); font:600 13px var(--font-sans); }
    .hu-tool-separator { width:8px; }
    .hu-grid-label { color:var(--text-tertiary); font:500 13px var(--font-sans); white-space:nowrap; }
    .hu-range-tools { flex:none; display:flex; gap:5px; align-items:center; padding:5px 14px; overflow-x:auto; background:var(--bg-tertiary); }
    .hu-velocity { position:relative; height:56px; background:var(--k-solid); overflow:hidden; flex:none; }
    .hu-velocity-scale { position:absolute; left:0; top:0; bottom:0; width:68px; color:var(--text-tertiary); font:500 12px var(--font-sans); padding:4px 8px; pointer-events:none; }
    .hu-vel { position:absolute; bottom:0; width:6px; background:var(--k-n3); opacity:.8; cursor:ns-resize; }
    .hu-vel.is-selected { opacity:1; background:var(--k-line); }
    .hu-band { position:absolute; z-index:7; pointer-events:none; border:1px solid var(--k-line); background:rgba(248,245,236,.14); }
    .hu-playhead::before { content:""; position:absolute; top:-5px; left:-4px; border:5px solid transparent; border-top-color:var(--k-line); }
    .hu-loop { position:absolute; top:0; height:4px; background:var(--hu-loop); z-index:3; }
    .hu-side { min-height:0; background:var(--k-solid); display:flex; flex-direction:column; }
    .hu-side-tabs { display:flex; flex:none; }
    #ktMain .hu-side-tabs .btn-tool { flex:1; min-height:42px; border-radius:0; }
    #ktMain .hu-side-tabs .btn-tool:not(.is-on) { background:none; color:var(--k-sub); }
    .hu-side-body { overflow:auto; padding:16px 18px; min-height:0; }
    .hu-section { margin-bottom:22px; }
    .hu-section h2 { margin:0 0 9px; font:700 14px var(--font-sans); color:var(--text-primary); }
    .hu-field { display:grid; grid-template-columns:82px minmax(0,1fr); align-items:center; gap:8px; margin:6px 0; font-size:13px; font-weight:600; color:var(--text-secondary); }
    .hu-field input,.hu-field select { min-width:0; width:100%; margin:0; }
    #ktMain .hu-field input[type=color] { width:100%; }
    .hu-meter { position:relative; height:8px; background:rgba(0,0,0,.5); overflow:hidden; }
    .hu-meter span { position:absolute; left:0; top:0; bottom:0; width:0; background:linear-gradient(90deg,var(--k-green1),var(--k-orange2) 78%,var(--k-red1) 100%); transition:width .05s linear; }
    .hu-meter i { position:absolute; top:0; bottom:0; width:2px; background:white; opacity:.85; left:0; }
    .hu-meter b { position:absolute; right:0; top:0; bottom:0; width:7px; background:var(--k-red1); opacity:0; }
    .hu-meter.is-clipped b { opacity:1; }
    .hu-meter-row { display:flex; align-items:center; gap:6px; }
    .hu-meter-row .hu-meter { flex:1; }
    .hu-meter-db { min-width:52px; text-align:right; font:600 12px var(--font-sans); color:var(--text-tertiary); }
    .hu-editor { flex:none; height:300px; background:var(--k-n0); box-shadow:0 -10px 24px rgba(0,0,0,.45); z-index:7; display:flex; flex-direction:column; }
    .hu-editor.is-expanded { position:fixed; inset:5dvh 3vw; width:auto; height:auto; z-index:1000;
      box-shadow:0 24px 70px rgba(0,0,0,.72); }
    .hu-modal-backdrop { display:none; position:fixed; inset:0; z-index:999; background:rgba(13,14,17,.6); backdrop-filter:blur(6px); }
    .hu-modal-backdrop.is-open { display:block; }
    .hu-context { position:fixed; z-index:1100; min-width:200px; padding:6px 0;
      background:var(--ke-pop); backdrop-filter:blur(18px); box-shadow:0 16px 40px rgba(0,0,0,.55); }
    .hu-context[hidden] { display:none; }
    .hu-context button { display:block; width:100%; min-height:36px; padding:0 16px; border:0;
      background:transparent; color:var(--text-primary); text-align:left; font:600 14px var(--font-sans); cursor:pointer; }
    .hu-context button:hover,.hu-context button:focus-visible { background:var(--bg-hover); outline:none; }
    .hu-editor-head { min-height:44px; display:flex; align-items:center; gap:10px; padding:4px 14px; background:var(--k-solid); font:500 13px var(--font-sans); color:var(--text-tertiary); }
    .hu-editor-head strong { font-size:15px; font-weight:700; color:var(--text-primary); }
    .hu-editor.is-expanded .hu-editor-head { height:auto; min-height:42px; flex-wrap:wrap; }
    .hu-editor-transport { display:flex; align-items:center; gap:5px; }
    .hu-editor-transport span { min-width:70px; color:var(--text-primary); font:700 14px var(--font-sans); }
    .hu-piano { --border:rgba(248,245,236,.09); flex:1 1 0; min-height:96px; overflow:auto; position:relative; background:repeating-linear-gradient(to bottom,#17191d 0 calc(var(--hu-piano-row,16px) - 1px),var(--border) var(--hu-piano-row,16px)),repeating-linear-gradient(to right,transparent 0 calc(var(--hu-piano-grid,18px) - 1px),var(--border) var(--hu-piano-grid,18px)); }
    .hu-key { position:absolute; left:0; width:68px; height:16px; border:0; box-shadow:inset 0 -1px 0 rgba(13,14,17,.24); border-radius:0; text-align:left; cursor:pointer;
      background:var(--k-n4); color:var(--k-n0); font:600 11px/1 var(--font-sans); padding:0 6px; z-index:4; }
    .hu-key.is-black { width:45px; background:var(--k-n1); color:var(--k-n4); z-index:5; }
    /* \uD0C0\uC545\uAE30 \uC904. \uD55C \uBC8C\uC5D0 \uC788\uB294 \uC18C\uB9AC\uB9CC \uD3ED\uC744 \uB113\uD600 \uC774\uB984\uC774 \uC548 \uC798\uB9AC\uAC8C */
    .hu-off-scale { position:absolute; left:68px; right:0; background:rgba(0,0,0,.28); pointer-events:none; z-index:1; }
    .hu-ghost-note { position:absolute; border-radius:var(--radius-sm); background:var(--text-tertiary); opacity:.22; pointer-events:none; z-index:2; border:0; }
    .hu-grid { display:flex; flex-direction:column; gap:3px; padding:10px; overflow:auto; height:100%; }
    .hu-grid-row { display:flex; align-items:center; gap:3px; }
    .hu-grid-name { width:96px; flex:0 0 96px; font:600 13px var(--font-sans); color:var(--text-secondary); text-align:right; padding-right:6px; }
    .hu-grid-cell { width:var(--hu-grid-cell,34px); height:30px; flex:0 0 var(--hu-grid-cell,34px); border:0; background:var(--k-faint); cursor:pointer; padding:0; }
    .hu-grid-cell.is-strong { background:var(--k-faint-hi); }
    .hu-grid-cell.is-on { background:color-mix(in srgb, var(--k-line) calc(var(--hu-grid-level,1) * 100%), var(--k-core)); }
    .hu-grid-cell:focus-visible { outline:2px solid var(--accent-hover); outline-offset:1px; }
    .hu-grid-tick { width:var(--hu-grid-cell,34px); flex:0 0 var(--hu-grid-cell,34px); text-align:center; font:12px var(--font-sans); color:var(--text-tertiary); }
    .hu-grid-tick.is-strong { color:var(--text-secondary); }
    .hu-hint { margin:2px 10px 8px; font:500 13px var(--font-sans); color:var(--text-tertiary); }
    .hu-key.is-piece { width:68px; background:var(--k-line); color:var(--k-n0); font-weight:700; z-index:6; }
    .hu-piano-ruler { position:absolute; top:0; left:68px; height:24px; z-index:3; background:var(--k-solid); }
    .hu-piano-ruler { cursor:pointer; }
    .hu-after-end { position:absolute; top:0; bottom:0; z-index:2; display:grid; place-items:start center; padding-top:34px; background:rgba(13,14,17,.72); color:var(--text-tertiary); pointer-events:none; font:500 13px var(--font-sans); }
    .hu-clip-end { position:absolute; top:0; bottom:0; z-index:6; width:3px; background:var(--k-n2); pointer-events:none; }
    .hu-piano-playhead { position:absolute; top:0; bottom:0; z-index:7; width:2px; background:var(--k-line); box-shadow:0 0 8px rgba(0,0,0,.6); pointer-events:none; }
    .hu-editor-loop { position:absolute; top:18px; height:10px; z-index:9; display:flex; align-items:center; justify-content:space-between; border-top:3px solid var(--hu-loop); color:var(--hu-loop); pointer-events:none; }
    .hu-editor-loop span { position:absolute; left:50%; top:-18px; translate:-50% 0; white-space:nowrap; font:600 12px var(--font-sans); }
    .hu-editor-loop button { width:14px; height:18px; margin-top:-10px; padding:0; border:0; background:var(--hu-loop); cursor:ew-resize; pointer-events:auto; touch-action:none; }
    .hu-time-range { position:absolute; top:0; bottom:0; z-index:2; box-shadow:inset 2px 0 0 var(--k-line),inset -2px 0 0 var(--k-line); background:rgba(248,245,236,.1); pointer-events:none; }
    .hu-time-range span { position:sticky; top:32px; display:inline-block; padding:2px 5px; background:var(--k-n0); color:var(--k-line); font:600 12px var(--font-sans); white-space:nowrap; }
    .hu-piano-bar { position:absolute; top:0; height:24px; border-left:1px solid var(--border-hover); padding:4px 7px; color:var(--text-tertiary); font:600 12px var(--font-sans); }
    .hu-note { position:absolute; height:12px; background:var(--k-n4); cursor:grab; min-width:5px; z-index:3; }
    .hu-note-handle { position:absolute; right:0; top:0; bottom:0; width:7px; cursor:ew-resize; background:rgba(13,14,17,.3); }
    .hu-note.is-selected { background:var(--k-core-hi); box-shadow:0 0 0 2px var(--k-line); }
    .hu-note.is-muted { filter:grayscale(1); opacity:.28!important; background:var(--text-tertiary); }
    .hu-note.is-overlap { box-shadow:0 0 0 2px var(--k-orange1); }
    .hu-drag-feedback { position:fixed; z-index:1300; pointer-events:none; padding:7px 12px; background:var(--ke-pop); color:var(--text-primary); font:600 13px var(--font-sans); }
    .hu-empty { padding:18px 8px; text-align:center; color:var(--text-tertiary); font-size:var(--font-size-3xs); line-height:1.6; }
    .hu-status { margin-left:auto; width:260px; max-width:260px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; color:var(--text-tertiary); font:500 13px var(--font-sans); }
    /* \uC800\uC7A5 \uC2E4\uD328\uB294 \uC798\uB9AC\uC9C0 \uC54A\uACE0 \uC881\uC740 \uCC3D\uC5D0\uC11C\uB3C4 \uBCF4\uC784 */
    .hu-status.is-alert { width:auto; max-width:none; }
    @media(max-width:850px) { .hu-root{height:auto;min-height:720px;--hu-head:132px}.hu-toolbar{flex-wrap:nowrap;overflow-x:auto;overscroll-behavior-x:contain}.hu-toolbar .hu-spacer{display:none}.hu-track-head{padding:5px 4px}.hu-track-head input[type=range]{height:18px}.hu-track-title input{font-size:var(--font-size-3xs)}.hu-track-actions .hu-mini{width:32px;height:32px}.hu-editor.is-empty{height:96px}.hu-work{grid-template-columns:1fr;min-height:760px}.hu-side{max-height:250px}.hu-scroll{height:420px}.hu-editor{height:340px}.hu-editor.is-expanded{inset:2dvh 2vw;height:auto}.hu-audio-controls{grid-template-columns:1fr 1fr}.hu-toolbar .hu-status:not(.is-alert){display:none}.hu-toolbar .hu-status.is-alert{order:-1;display:flex;align-items:center;align-self:stretch;position:sticky;left:0;z-index:1;padding:0 6px;background:var(--bg-secondary)}.hu-guide{align-items:flex-start;gap:7px}.hu-guide span,.hu-guide small{flex:1 0 100%}.hu-note-handle,.hu-handle{width:16px} }
`;

  // src/widgets/heung/shell.ts
  var HEUNG_SHELL = `<div class="hu-root">
      <h1 class="kl-sr">\uD765</h1>
      <div class="hu-toolbar">
        <span class="hu-brand" aria-hidden="true">\uD765</span><button class="btn btn-tool" data-act="new">\uC0C8 \uACE1</button><button class="btn btn-tool" data-act="open">\uD504\uB85C\uC81D\uD2B8 \uC5F4\uAE30</button><button class="btn btn-tool" data-act="save" title="\uB2E4\uB978 \uAE30\uAE30\uC5D0\uC11C\uB3C4 \uC5F4 \uC218 \uC788\uB294 \uD504\uB85C\uC81D\uD2B8 \uD30C\uC77C\uC744 \uBC1B\uC2B5\uB2C8\uB2E4">\uD504\uB85C\uC81D\uD2B8 \uBC1B\uAE30</button><button class="btn btn-tool" data-act="undo" title="\uC2E4\uD589 \uCDE8\uC18C (Ctrl+Z)">\u21B6</button><button class="btn btn-tool" data-act="redo" title="\uB2E4\uC2DC \uC2E4\uD589 (Ctrl+Y)">\u21B7</button>
        <input class="hu-project-name" data-bind="project-name" aria-label="\uD504\uB85C\uC81D\uD2B8 \uC774\uB984">
        <button class="btn btn-tool" data-act="back" aria-label="\uCC98\uC74C\uC73C\uB85C">|\u25C0</button><button class="btn btn-tool" data-act="play" aria-label="\uC7AC\uC0DD">\u25B6</button><button class="btn btn-tool" data-act="stop" aria-label="\uC815\uC9C0">\u25A0</button><button class="btn btn-tool" data-act="record" aria-label="\uB9C8\uC774\uD06C \uB179\uC74C">REC</button><button class="btn btn-tool" data-act="metronome" title="\uBC15\uC790 \uC18C\uB9AC (\uB9C8\uB514 \uCCAB \uBC15\uC740 \uB192\uAC8C)">CLICK</button><button class="btn btn-tool" data-act="count-in" title="\uB179\uC74C \uC804\uC5D0 \uD55C \uB9C8\uB514 \uC138\uC5B4 \uC900\uB2E4">COUNT-IN</button>
        <span class="hu-time" data-role="time">1.1.00</span><label>BPM <input class="hu-number" data-bind="bpm" type="number" min="30" max="300"></label><label>METER <select class="hu-number" data-bind="meter"><option value="3">3/4</option><option value="4">4/4</option><option value="5">5/4</option><option value="6">6/4</option><option value="7">7/4</option></select></label>
        <label>SWING <select class="hu-number" data-bind="swing"><option value="0">0</option><option value="0.15">15%</option><option value="0.3">30%</option><option value="0.45">45%</option><option value="0.6">60%</option></select></label><label>SNAP <select class="hu-number" data-bind="snap"><option value="1">1</option><option value="0.5">1/2</option><option value="0.25">1/4</option><option value="0.125">1/8</option><option value="0.0625">1/16</option><option value="0.3333333333333333">1/4 \uC14B\uC787\uB2E8</option><option value="0.16666666666666666">1/8 \uC14B\uC787\uB2E8</option><option value="0.08333333333333333">1/16 \uC14B\uC787\uB2E8</option><option value="0.375">1/4 \uC810\uC74C\uD45C</option><option value="0.1875">1/8 \uC810\uC74C\uD45C</option></select></label>
        <button class="btn btn-tool is-on" data-tool="draw" title="\uADF8\uB9AC\uAE30 (P)">DRAW</button><button class="btn btn-tool" data-tool="select" title="\uC120\uD0DD (E)">SELECT</button><button class="btn btn-tool" data-tool="slice" title="\uC790\uB974\uAE30 (C)">SLICE</button>
        <button class="btn btn-tool" data-act="loop">\uAD6C\uAC04 \uBC18\uBCF5</button><button class="btn btn-tool" data-act="tap" title="\uBC15\uC790\uC5D0 \uB9DE\uCDB0 \uC5EC\uB7EC \uBC88 \uB20C\uB7EC \uBE60\uB974\uAE30\uB97C \uC815\uD569\uB2C8\uB2E4">\uBC15\uC790 \uB450\uB4DC\uB9AC\uAE30</button><button class="btn btn-tool" data-act="play-selection" title="\uACE0\uB978 \uD074\uB9BD \uAD6C\uAC04\uB9CC \uBC18\uBCF5 \uC7AC\uC0DD (Shift+Space)">\uACE0\uB978 \uAD6C\uAC04 \uBC18\uBCF5</button><button class="btn btn-tool" data-act="audio">+ \uC624\uB514\uC624 \uD2B8\uB799</button><button class="btn btn-tool" data-act="midi">+ \uC545\uAE30 \uD2B8\uB799</button><button class="btn btn-tool" data-act="import-audio">\uC74C\uC6D0 \uAC00\uC838\uC624\uAE30</button><button class="btn btn-tool" data-act="import-midi">MIDI \uAC00\uC838\uC624\uAE30</button><button class="btn btn-tool" data-act="export-midi">MIDI \uB0B4\uBCF4\uB0B4\uAE30</button>
        <button class="btn btn-tool" data-act="cut" title="\uC798\uB77C\uB0B4\uAE30 (Ctrl+X)">CUT</button><button class="btn btn-tool" data-act="copy" title="\uBCF5\uC0AC (Ctrl+C)">COPY</button><button class="btn btn-tool" data-act="paste" title="\uBD99\uC5EC\uB123\uAE30 (Ctrl+V)">PASTE</button>
        <span class="hu-spacer"></span><button class="btn btn-tool" data-act="zoom-out" aria-label="\uC791\uAC8C">\u2212</button><button class="btn btn-tool" data-act="zoom-in" aria-label="\uD06C\uAC8C">\uFF0B</button><button class="btn btn-tool" data-act="export-wav">WAV\uB85C \uC644\uC131\uD558\uAE30</button><button class="btn btn-tool" data-act="help" title="\uB2E8\uCD95\uD0A4 (?)">?</button><button class="btn btn-tool" data-act="restore-prev" title="\uC0C8 \uACE1\uC774\uB098 \uD504\uB85C\uC81D\uD2B8 \uC5F4\uAE30 \uC9C1\uC804\uC758 \uACE1\uC73C\uB85C \uB418\uB3CC\uB9BD\uB2C8\uB2E4" hidden>\uC9C1\uC804 \uACE1 \uB418\uCC3E\uAE30</button><span class="hu-status" data-role="status" role="status" aria-live="polite">\uC900\uBE44\uB428, \uC790\uB3D9 \uC800\uC7A5 \uCF1C\uC9D0</span>
      </div>
      <div class="hu-guide" data-role="guide" hidden><b>\uCCAB \uC18C\uB9AC\uAE4C\uC9C0 3\uB2E8\uACC4</b><span>1. <em>First idea</em>\uB97C \uB354\uBE14\uD074\uB9AD</span><span>2. \uC67C\uCABD \uAC74\uBC18\uC73C\uB85C \uB4E3\uACE0 \uBE48\uCE78\uC5D0 \uC74C \uCC0D\uAE30</span><span>3. <em>\u25B6</em>\uB85C \uB4E3\uACE0 <em>WAV\uB85C \uC644\uC131\uD558\uAE30</em></span><small>\uC0D8\uD50C\uC740 \uC5F0\uC2B5\uC6A9\uC774\uBA70 \uC5B8\uC81C\uB4E0 \uC9C0\uC6CC\uB3C4 \uB429\uB2C8\uB2E4. \uC791\uC5C5\uC740 \uC774 \uBE0C\uB77C\uC6B0\uC800\uC5D0 \uC790\uB3D9 \uC800\uC7A5\uB429\uB2C8\uB2E4.</small><span class="hu-spacer"></span><button class="btn btn-tool" data-act="guide-close" title="\uB2E4\uC2DC \uC548 \uBCF4\uAE30">\uC2DC\uC791\uD558\uAE30</button></div><div class="hu-work"><div class="hu-arranger"><div class="hu-scroll" data-role="scroll"><div class="hu-ruler" data-role="ruler"></div><div data-role="tracks"></div><div class="hu-playhead" data-role="playhead"></div><div class="hu-band" data-role="band" hidden></div></div><div class="hu-editor" data-role="editor"></div></div>
      <div class="hu-side"><div class="hu-side-tabs"><button class="btn btn-tool is-on" data-side="inspector">INSPECTOR</button><button class="btn btn-tool" data-side="mixer">MIXER</button></div><div class="hu-side-body" data-role="side"></div></div></div>
      <div class="hu-modal-backdrop" data-role="backdrop"></div><div data-role="export"></div><div data-role="help"></div><div class="hu-context" data-role="context" role="menu" hidden></div>
      <input type="file" data-file="audio" accept="audio/*" multiple hidden><input type="file" data-file="midi" accept="audio/midi,audio/x-midi,.mid,.midi" hidden><input type="file" data-file="project" accept="application/json,.json" hidden>
    </div>`;

  // src/widgets/heung/gesture.ts
  var GestureHost = class {
    constructor(fallback) {
      this.fallback = fallback;
      this.live = null;
    }
    get active() {
      return this.live !== null;
    }
    /**
     * 새 끌기를 시작한다. 앞 끌기가 살아 있으면 **취소하고** 시작한다.
     * capture 요소가 화면에서 빠졌거나 capture 가 실패하면 시작하지 않고 `false` 를 돌려준다.
     */
    begin(request) {
      this.cancel();
      const captureTarget = request.capture ?? null;
      if (captureTarget && captureTarget.isConnected === false) return false;
      if (captureTarget && request.pointerId !== void 0 && captureTarget.setPointerCapture) {
        try {
          captureTarget.setPointerCapture(request.pointerId);
        } catch (_) {
          return false;
        }
      }
      const target = captureTarget ?? this.fallback;
      const move = (event) => {
        request.move(event);
      };
      const up = (event) => {
        this.release();
        request.commit?.(event);
      };
      const abort = () => {
        this.release();
        request.cancel?.();
      };
      this.live = { target, move, up, abort, onCancel: request.cancel };
      target.addEventListener("pointermove", move);
      target.addEventListener("pointerup", up);
      target.addEventListener("pointercancel", abort);
      target.addEventListener("lostpointercapture", abort);
      return true;
    }
    /** 살아 있는 끌기를 되돌린다. 되돌릴 게 있었으면 `true`. */
    cancel() {
      const live = this.live;
      if (!live) return false;
      this.release();
      live.onCancel?.();
      return true;
    }
    /** 리스너만 뗀다. 끝맺음 호출은 부르는 쪽이 한다. */
    release() {
      const live = this.live;
      if (!live) return;
      this.live = null;
      live.target.removeEventListener("pointermove", live.move);
      live.target.removeEventListener("pointerup", live.up);
      live.target.removeEventListener("pointercancel", live.abort);
      live.target.removeEventListener("lostpointercapture", live.abort);
    }
  };

  // ../karmolab/src/lib/ui-zoom.ts
  function uiZoom(el) {
    if (typeof getComputedStyle !== "function") return 1;
    let z = 1;
    for (let n = el; n; n = n.parentElement) {
      const v = parseFloat(getComputedStyle(n).zoom || "1");
      if (v > 0) z *= v;
    }
    return z > 0 ? z : 1;
  }
  function placeAtPointer(el, x, y, pad = 8) {
    const box = el.getBoundingClientRect();
    const left = x + box.width + pad > window.innerWidth ? Math.max(pad, x - box.width) : x;
    const top = y + box.height + pad > window.innerHeight ? Math.max(pad, y - box.height) : y;
    const z = uiZoom(el);
    el.style.left = `${left / z}px`;
    el.style.top = `${top / z}px`;
  }

  // src/widgets/heung/shortcuts.ts
  var SHORTCUTS = [
    {
      title: "\uC7AC\uC0DD",
      items: [
        { keys: ["Space"], what: "\uC7AC\uC0DD / \uBA48\uCDA4, \uBA48\uCD98 \uCC44\uB85C \uB204\uB974\uBA74 \uCC98\uC74C\uC73C\uB85C" },
        { keys: ["Shift+Space"], what: "\uACE0\uB978 \uD074\uB9BD \uAD6C\uAC04\uB9CC \uBC18\uBCF5 \uC7AC\uC0DD" },
        { keys: ["Alt+\u2190", "Alt+\u2192"], what: "\uC55E\uB4A4 \uAD6C\uAC04 \uC774\uB984\uD45C\uB85C \uAC74\uB108\uB6F0\uAE30" }
      ]
    },
    {
      title: "\uB3C4\uAD6C",
      items: [
        { keys: ["P"], what: "\uADF8\uB9AC\uAE30. \uBE48 \uC790\uB9AC\uB97C \uB20C\uB7EC \uD074\uB9BD, \uC74C\uC744 \uB9CC\uB4E0\uB2E4" },
        { keys: ["E"], what: "\uACE0\uB974\uAE30. \uBE48 \uACF3\uC744 \uB04C\uC5B4 \uC5EC\uB7EC \uAC1C\uB97C \uBB36\uB294\uB2E4" },
        { keys: ["C"], what: "\uC790\uB974\uAE30. \uD074\uB9BD\uC744 \uB20C\uB7EC \uADF8 \uC790\uB9AC\uC5D0\uC11C \uB098\uB208\uB2E4" }
      ]
    },
    {
      title: "\uD3B8\uC9D1",
      items: [
        { keys: ["Ctrl+Z", "Ctrl+Shift+Z", "Ctrl+Y"], what: "\uB418\uB3CC\uB9AC\uAE30 / \uB2E4\uC2DC \uD558\uAE30" },
        { keys: ["Ctrl+C", "Ctrl+X", "Ctrl+V"], what: "\uBCF5\uC0AC / \uC798\uB77C\uB0B4\uAE30 / \uBD99\uC5EC\uB123\uAE30 (\uBB36\uC74C \uADF8\uB300\uB85C)" },
        { keys: ["Ctrl+B"], what: "\uACE0\uB978 \uAC83 \uBCF5\uC81C" },
        { keys: ["Delete", "Backspace"], what: "\uACE0\uB978 \uAC83 \uC0AD\uC81C (\uC7A0\uAE34 \uD074\uB9BD\uC740 \uB0A8\uB294\uB2E4)" },
        { keys: ["M"], what: "\uACE0\uB978 \uD074\uB9BD \uC18C\uB9AC \uB044\uAE30 / \uCF1C\uAE30" },
        { keys: ["Escape"], what: "\uB04C\uB358 \uAC83 \uCDE8\uC18C, \uBA54\uB274, \uD070 \uCC3D \uB2EB\uAE30" }
      ]
    },
    {
      title: "\uACE0\uB974\uAE30",
      items: [
        { keys: ["Shift+\uD074\uB9AD"], what: "\uBB36\uC74C\uC5D0 \uB354\uD558\uAE30" },
        { keys: ["Ctrl+\uD074\uB9AD"], what: "\uBB36\uC74C\uC5D0\uC11C \uBE7C\uAE30 / \uB123\uAE30" },
        { keys: ["Alt+\uB04C\uAE30"], what: "\uD074\uB9BD \uBCF5\uC81C\uD558\uBA70 \uB04C\uAE30" }
      ]
    }
  ];
  function shortcutsHtml(esc) {
    const groups = SHORTCUTS.map((group) => `<section><h5>${esc(group.title)}</h5>${group.items.map((item) => `<p><span class="hu-keys">${item.keys.map((key) => `<kbd>${esc(key)}</kbd>`).join("")}</span><span>${esc(item.what)}</span></p>`).join("")}</section>`).join("");
    return `<div class="hu-help" role="dialog" aria-modal="true" aria-label="\uB2E8\uCD95\uD0A4"><div class="hu-help-head"><strong>\uB2E8\uCD95\uD0A4</strong><button class="btn btn-tool" data-help-act="close">\uB2EB\uAE30</button></div><div class="hu-help-body">${groups}</div></div>`;
  }

  // src/widgets/heung/midi.ts
  function parseMidiMessage(data) {
    const none = { kind: "other", pitch: -1, velocity: 0, channel: 0 };
    if (!data || data.length < 3) return none;
    const status = data[0];
    if (typeof status !== "number") return none;
    const type = status & 240;
    const channel = status & 15;
    const pitch = data[1] & 127;
    const raw = data[2] & 127;
    if (type === 144) {
      return raw > 0 ? { kind: "on", pitch, velocity: raw / 127, channel } : { kind: "off", pitch, velocity: 0, channel };
    }
    if (type === 128) return { kind: "off", pitch, velocity: 0, channel };
    return { ...none, channel };
  }
  function describeInputs(names) {
    const clean = names.map((name, index) => String(name ?? "").trim() || `\uAC74\uBC18 ${index + 1}`);
    if (!clean.length) return "\uC5F0\uACB0\uB41C \uAC74\uBC18 \uC5C6\uC74C";
    if (clean.length === 1) return clean[0];
    return `${clean[0]} \uC678 ${clean.length - 1}\uB300`;
  }

  // src/widgets/heung/piano-view.ts
  var PIANO_GEOMETRY = {
    /* C7 부터 C1 까지. 84-36 이던 시절엔 베이스 음을 마우스로 못 찍었다 */
    high: 96,
    low: 24,
    row: 16,
    keyWidth: 68,
    rulerHeight: 24
  };
  var NOTE_NAMES = ["C", "C\u266F", "D", "D\u266F", "E", "F", "F\u266F", "G", "G\u266F", "A", "A\u266F", "B"];
  function noteName(pitch) {
    return `${NOTE_NAMES[pitch % 12]}${Math.floor(pitch / 12) - 1}`;
  }
  function pianoScale(clip, pxPerBeat, expanded, viewportWidth) {
    if (!expanded) return pxPerBeat;
    return Math.max(pxPerBeat, Math.min(160, (viewportWidth - 180) / Math.max(clip.duration, 8)));
  }
  function initialScrollTop(clip, drum = false) {
    if (drum) {
      const pieces = Object.keys(DRUM_PIECES).map(Number);
      const middle = (Math.min(...pieces) + Math.max(...pieces)) / 2;
      return Math.max(0, (PIANO_GEOMETRY.high - middle) * PIANO_GEOMETRY.row - 120);
    }
    const topPitch = clip.notes.length ? Math.max(...clip.notes.map((note) => note.pitch)) : 72;
    return Math.max(0, (PIANO_GEOMETRY.high - topPitch) * PIANO_GEOMETRY.row - 64);
  }
  function buildPianoView(input) {
    const { clip, beatsPerBar, expanded, isSelected, esc } = input;
    const step = input.step === true;
    const drum = input.drum === true;
    const { high, low, keyWidth, rulerHeight } = PIANO_GEOMETRY;
    const row = input.rowHeight ?? PIANO_GEOMETRY.row;
    const pianoPxPerBeat = input.manualScale ? Math.max(24, Math.min(260, input.pxPerBeat)) : pianoScale(clip, input.pxPerBeat, expanded, input.viewportWidth);
    const width = Math.max(640, clip.duration * pianoPxPerBeat);
    let keys = "";
    let offScale = "";
    const scale = input.scale && input.scale.id !== "off" ? input.scale : void 0;
    for (let pitch = high; pitch >= low; pitch--) {
      const black = [1, 3, 6, 8, 10].includes(pitch % 12);
      const piece = drum ? DRUM_PIECES[pitch] : void 0;
      const label = piece ?? noteName(pitch);
      keys += `<button type="button" class="hu-key${black ? " is-black" : ""}${piece ? " is-piece" : ""}" data-key-pitch="${pitch}" aria-label="${label} \uC18C\uB9AC \uB4E3\uAE30" style="top:${rulerHeight + (high - pitch) * row}px">${label}</button>`;
      if (scale && !pitchInScale(pitch, scale.root, scale.id)) {
        offScale += `<span class="hu-off-scale" style="top:${rulerHeight + (high - pitch) * row}px;height:${row}px"></span>`;
      }
    }
    let bars = "";
    for (let beat = 0; beat <= clip.duration; beat += beatsPerBar) {
      bars += `<span class="hu-piano-bar" style="left:${beat * pianoPxPerBeat}px">${beat / beatsPerBar + 1}</span>`;
    }
    const overlaps = new Set(clip.notes.filter((note, index) => clip.notes.some((other, otherIndex) => otherIndex !== index && other.pitch === note.pitch && other.beat < note.beat + note.duration && note.beat < other.beat + other.duration)).map((note) => note.id));
    const ghostNotes = (input.ghosts ?? []).slice(0, 600).map((note) => `<i class="hu-ghost-note" aria-hidden="true" style="left:${keyWidth + note.beat * pianoPxPerBeat}px;top:${rulerHeight + (high - note.pitch) * row}px;width:${Math.max(3, note.duration * pianoPxPerBeat)}px;height:${row - 2}px"></i>`).join("");
    const notes = clip.notes.map((note) => `<i class="hu-note${isSelected(note.id) ? " is-selected" : ""}${note.muted ? " is-muted" : ""}${overlaps.has(note.id) ? " is-overlap" : ""}" title="${noteName(note.pitch)}, velocity ${Math.round(note.velocity * 127)}${note.muted ? ", \uC18C\uB9AC \uAEBC\uC9D0" : ""}${overlaps.has(note.id) ? ", \uACB9\uCE68" : ""}" data-note="${note.id}" style="left:${keyWidth + note.beat * pianoPxPerBeat}px;top:${rulerHeight + (high - note.pitch) * row + Math.max(1, Math.round((1 - note.velocity) * 5))}px;width:${note.duration * pianoPxPerBeat}px;height:${Math.round(7 + note.velocity * 7)}px;opacity:${0.5 + note.velocity * 0.5}"><b class="hu-note-handle" data-note-resize="1"></b></i>`).join("");
    const velocityBars = clip.notes.map((note) => `<i class="hu-vel${isSelected(note.id) ? " is-selected" : ""}" data-vel="${note.id}" title="velocity ${Math.round(note.velocity * 127)}" style="left:${keyWidth + note.beat * pianoPxPerBeat}px;width:${Math.max(4, Math.min(10, note.duration * pianoPxPerBeat))}px;height:${Math.max(3, Math.round(note.velocity * 50))}px"></i>`).join("");
    const velocitySeed = (clip.notes.find((note) => isSelected(note.id)) || clip.notes[0])?.velocity ?? 0.8;
    const tools = `<div class="hu-piano-tools">
        <button class="btn btn-tool" data-note-act="quantize" title="\uC120\uD0DD\uD55C \uC74C(\uC5C6\uC73C\uBA74 \uC804\uBD80)\uC744 \uACA9\uC790\uC5D0 \uBD99\uC778\uB2E4">QUANTIZE</button>
        <button class="btn btn-tool" data-note-act="quantize-half" title="\uACA9\uC790\uAE4C\uC9C0 \uC808\uBC18\uB9CC \uB2F9\uAE34\uB2E4. \uC0AC\uB78C \uB290\uB08C \uBCF4\uC874">Q 50%</button>
        <button class="btn btn-tool" data-note-act="legato" title="\uC55E \uC74C\uC758 \uB05D\uC744 \uB2E4\uC74C \uC74C \uC2DC\uC791\uAE4C\uC9C0 \uB298\uB9B0\uB2E4">LEGATO</button>
        <button class="btn btn-tool${step ? " is-on" : ""}" data-note-act="step" title="\uC790\uD310\uC744 \uAC74\uBC18\uC73C\uB85C. Z~M \uC544\uB7AB\uC904, Q~I \uC717\uC904. \uCF1C\uBA74 \uB3C4\uAD6C \uB2E8\uCD95\uD0A4\uB294 \uC270\uB2E4">STEP</button>
        <button class="btn btn-tool${input.midi ? " is-on" : ""}" data-note-act="midi" title="${esc(input.midiLabel || "MIDI \uAC74\uBC18 \uC5F0\uACB0")}">MIDI</button>
        <button class="btn btn-tool" data-note-act="mute" title="\uACE0\uB978 \uC74C\uC758 \uC18C\uB9AC\uB97C \uB044\uAC70\uB098 \uCF20\uB2E4">\uC74C \uB044\uAE30</button><label>\uACB9\uCE5C \uC74C <select class="hu-number" data-overlap-mode><option value="merge"${input.overlapMode === "merge" ? " selected" : ""}>\uD569\uCE58\uAE30</option><option value="replace"${input.overlapMode === "replace" ? " selected" : ""}>\uAD50\uCCB4</option><option value="allow"${input.overlapMode === "allow" ? " selected" : ""}>\uD5C8\uC6A9</option></select></label>
        ${expanded ? `<span class="hu-tool-separator"></span><button class="btn btn-tool" data-editor-edit="zoom-time-out" aria-label="\uC2DC\uAC04 \uCD95\uC18C">\uC2DC\uAC04 \u2212</button><button class="btn btn-tool" data-editor-edit="zoom-time-in" aria-label="\uC2DC\uAC04 \uD655\uB300">\uC2DC\uAC04 +</button><button class="btn btn-tool" data-editor-edit="zoom-pitch-out" aria-label="\uC74C\uB192\uC774 \uD589 \uCD95\uC18C">\uC74C\uB192\uC774 \u2212</button><button class="btn btn-tool" data-editor-edit="zoom-pitch-in" aria-label="\uC74C\uB192\uC774 \uD589 \uD655\uB300">\uC74C\uB192\uC774 +</button><button class="btn btn-tool" data-editor-edit="fit-clip">\uD074\uB9BD \uC804\uCCB4</button><button class="btn btn-tool" data-editor-edit="fit-selection">\uC120\uD0DD \uBCF4\uAE30</button><span class="hu-grid-label">\uACA9\uC790 ${input.gridBeat ?? 1}\uBC15, Alt=\uC790\uC720</span>` : ""}
        <span class="hu-spacer"></span>
        <button class="btn btn-tool" data-note-act="octave-down" title="\uD55C \uC625\uD0C0\uBE0C \uB0B4\uB9BC">\u221212</button>
        <button class="btn btn-tool" data-note-act="down" title="\uBC18\uC74C \uB0B4\uB9BC">\u22121</button>
        <button class="btn btn-tool" data-note-act="up" title="\uBC18\uC74C \uC62C\uB9BC">+1</button>
        <button class="btn btn-tool" data-note-act="octave-up" title="\uD55C \uC625\uD0C0\uBE0C \uC62C\uB9BC">+12</button>
        <label>VELOCITY <input class="hu-number" type="range" min="0.05" max="1" step="0.01" value="${velocitySeed}" data-note-velocity aria-label="\uC120\uD0DD\uD55C \uC74C\uC758 \uC138\uAE30"></label>
      </div>`;
    const relativePlayhead = Math.max(0, Math.min(clip.duration, input.playheadBeat ?? 0));
    const activeWidth = clip.duration * pianoPxPerBeat;
    const listenMode = input.listenMode ?? "clip";
    const loopStart = Math.max(0, Math.min(clip.duration, input.loopStartBeat ?? 0));
    const loopEnd = Math.max(loopStart, Math.min(clip.duration, input.loopEndBeat ?? clip.duration));
    const loopBrace = expanded ? `<div class="hu-editor-loop" data-editor-loop style="left:${keyWidth + loopStart * pianoPxPerBeat}px;width:${Math.max(2, (loopEnd - loopStart) * pianoPxPerBeat)}px" aria-label="\uD074\uB9BD \uBC18\uBCF5 \uAD6C\uAC04"><button type="button" data-editor-loop-edge="start" aria-label="\uBC18\uBCF5 \uC2DC\uC791\uC810"></button><span>${Math.floor(loopStart / beatsPerBar) + 1}\uB9C8\uB514 \u2192 ${Math.floor(Math.max(loopStart, loopEnd - 1e-3) / beatsPerBar) + 1}\uB9C8\uB514</span><button type="button" data-editor-loop-edge="end" aria-label="\uBC18\uBCF5 \uB05D\uC810"></button></div>` : "";
    const rangeStart = input.rangeStartBeat ?? null;
    const rangeEnd = input.rangeEndBeat ?? null;
    const timeRange = expanded && rangeStart !== null && rangeEnd !== null && rangeEnd > rangeStart ? `<div class="hu-time-range" data-time-range style="left:${keyWidth + rangeStart * pianoPxPerBeat}px;width:${(rangeEnd - rangeStart) * pianoPxPerBeat}px"><span>${rangeStart.toFixed(2)} \u2192 ${rangeEnd.toFixed(2)}\uBC15</span></div>` : "";
    const rangeTools = expanded && rangeStart !== null && rangeEnd !== null ? `<div class="hu-range-tools" aria-label="\uC2DC\uAC04 \uBC94\uC704 \uD3B8\uC9D1"><button class="btn btn-tool" data-editor-edit="range-loop">\uBC94\uC704 \uBC18\uBCF5</button><button class="btn btn-tool" data-editor-edit="range-copy">\uBC94\uC704 \uBCF5\uC0AC</button><button class="btn btn-tool" data-editor-edit="range-left">\u2190 \uBC94\uC704 \uC774\uB3D9</button><button class="btn btn-tool" data-editor-edit="range-right">\uBC94\uC704 \uC774\uB3D9 \u2192</button><button class="btn btn-tool" data-editor-edit="range-delete">\uC74C \uC0AD\uC81C</button><button class="btn btn-tool" data-editor-edit="time-insert">\uC2DC\uAC04 \uC0BD\uC785</button><button class="btn btn-tool" data-editor-edit="time-delete">\uC2DC\uAC04 \uB2F9\uACA8 \uC0AD\uC81C</button><button class="btn btn-tool" data-editor-edit="loop-half">\uB8E8\uD504 \xBD</button><button class="btn btn-tool" data-editor-edit="loop-double">\uB8E8\uD504 \xD72</button><button class="btn btn-tool" data-editor-edit="loop-duplicate">\uB8E8\uD504 \uBCF5\uC81C</button></div>` : "";
    const transport = expanded ? `<div class="hu-editor-transport" aria-label="\uD53C\uC544\uB178\uB864 \uC7AC\uC0DD"><button class="btn btn-tool${listenMode === "clip" ? " is-on" : ""}" data-editor-mode="clip">\uD074\uB9BD \uB4E3\uAE30</button><button class="btn btn-tool${listenMode === "song" ? " is-on" : ""}" data-editor-mode="song">\uACE1 \uC804\uCCB4</button><button class="btn btn-tool" data-editor-act="back" aria-label="\uD074\uB9BD \uCC98\uC74C\uC73C\uB85C">|\u25C0</button><button class="btn btn-tool${input.playing ? " is-on" : ""}" data-editor-act="play" aria-label="\uC7AC\uC0DD \uB610\uB294 \uC77C\uC2DC\uC815\uC9C0">${input.playing ? "\u2161" : "\u25B6"}</button><button class="btn btn-tool" data-editor-act="stop" aria-label="\uC815\uC9C0\uD558\uACE0 \uD074\uB9BD \uCC98\uC74C\uC73C\uB85C">\u25A0</button><button class="btn btn-tool${input.metronome ? " is-on" : ""}" data-editor-act="metronome">\uBC15\uC790 \uC18C\uB9AC</button><span data-piano-time>${Math.floor(relativePlayhead / beatsPerBar) + 1}\uB9C8\uB514</span></div>` : "";
    const html = `<div class="hu-editor-head"><strong>\uD53C\uC544\uB178\uB864, ${esc(clip.name)}</strong><span>${clip.duration / beatsPerBar}\uB9C8\uB514, \uAC74\uBC18=\uB4E3\uAE30, \uBE48\uCE78=\uC74C \uCC0D\uAE30</span><span class="hu-spacer"></span>${transport}${drum ? '<button class="btn btn-tool" data-act="grid-on">\uACA9\uC790\uB85C</button>' : ""}<button class="btn btn-tool" data-act="toggle-editor">${expanded ? "\uC791\uAC8C" : "\uD06C\uAC8C \uC5F4\uAE30"}</button></div>${tools}${rangeTools}<div class="hu-piano" data-piano="1" style="--hu-piano-grid:${Math.max(4, (input.gridBeat ?? 1) * pianoPxPerBeat)}px;--hu-piano-row:${row}px"><div style="position:relative;width:${keyWidth + width}px;height:${rulerHeight + (high - low + 1) * row}px"><div class="hu-piano-ruler" data-piano-ruler style="width:${activeWidth}px">${bars}</div>${loopBrace}${timeRange}<div class="hu-after-end" style="left:${keyWidth + activeWidth}px;width:${Math.max(0, width - activeWidth)}px" aria-hidden="true"><span>\uD074\uB9BD \uB05D</span></div><i class="hu-clip-end" style="left:${keyWidth + activeWidth}px"></i>${offScale}${ghostNotes}${keys}${notes}<i class="hu-piano-playhead" data-piano-playhead style="left:${keyWidth + relativePlayhead * pianoPxPerBeat}px"></i><div class="hu-band" data-role="piano-band" hidden></div></div></div><div class="hu-velocity" data-velocity><div style="position:relative;width:${keyWidth + width}px;height:100%">${velocityBars}</div><div class="hu-velocity-scale">\uC138\uAE30</div></div>`;
    return { html, pianoPxPerBeat };
  }

  // src/widgets/heung/grid-view.ts
  var GRID_GEOMETRY = { row: 30, label: 96, cell: 34, gap: 3 };
  function gridRows() {
    return Object.keys(DRUM_PIECES).map(Number).sort((left, right) => right - left).map((pitch) => ({ pitch, name: DRUM_PIECES[pitch] }));
  }
  function gridSteps(clip, step) {
    return Math.max(1, Math.min(256, Math.round(clip.duration / step)));
  }
  function buildGridView(input) {
    const { clip, step, beatsPerBar, esc } = input;
    const steps = gridSteps(clip, step);
    const rows = gridRows();
    const head = Array.from({ length: steps }, (unused, index) => {
      const beat = index * step;
      const strong = Math.abs(beat % beatsPerBar) < 1e-6;
      return `<span class="hu-grid-tick${strong ? " is-strong" : ""}">${strong ? Math.floor(beat / beatsPerBar) + 1 : ""}</span>`;
    }).join("");
    const body = rows.map((row) => {
      const cells = Array.from({ length: steps }, (unused, index) => {
        const beat = index * step;
        const on = stepNoteAt(clip.notes, row.pitch, beat, step);
        const strong = Math.abs(beat % beatsPerBar) < 1e-6;
        const level = on ? Math.max(0.15, Math.min(1, on.velocity)) : 0;
        const style = on ? ` style="--hu-grid-level:${level.toFixed(2)}"` : "";
        const reading = on ? `, \uC138\uAE30 ${Math.round(on.velocity * 127)}` : "";
        return `<button type="button" class="hu-grid-cell${on ? " is-on" : ""}${strong ? " is-strong" : ""}" data-grid-pitch="${row.pitch}" data-grid-beat="${beat}"${style} aria-pressed="${on ? "true" : "false"}" aria-label="${esc(row.name)} ${Math.floor(beat / beatsPerBar) + 1}\uB9C8\uB514 ${beat % beatsPerBar + 1}\uBC15${reading}"></button>`;
      }).join("");
      return `<div class="hu-grid-row"><span class="hu-grid-name">${esc(row.name)}</span>${cells}</div>`;
    }).join("");
    return `<div class="hu-grid" data-grid style="--hu-grid-cell:${GRID_GEOMETRY.cell}px"><div class="hu-grid-row hu-grid-head"><span class="hu-grid-name"></span>${head}</div>${body}</div>`;
  }

  // src/widgets/heung/ogg-comments.ts
  var CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let index = 0; index < 256; index++) {
      let value = index << 24;
      for (let bit = 0; bit < 8; bit++) value = value & 2147483648 ? (value << 1 ^ 79764919) >>> 0 : value << 1 >>> 0;
      table[index] = value >>> 0;
    }
    return table;
  })();
  function oggCrc32(bytes) {
    let crc = 0;
    for (let index = 0; index < bytes.length; index++) crc = (crc << 8 ^ CRC_TABLE[(crc >>> 24 ^ bytes[index]) & 255]) >>> 0;
    return crc >>> 0;
  }
  function readOggPages(bytes) {
    const pages = [];
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = 0;
    while (at + 27 <= bytes.length) {
      if (bytes[at] !== 79 || bytes[at + 1] !== 103 || bytes[at + 2] !== 103 || bytes[at + 3] !== 83) break;
      const count = bytes[at + 26];
      const tableAt = at + 27;
      if (tableAt + count > bytes.length) break;
      const segments = [];
      let bodyLength = 0;
      for (let index = 0; index < count; index++) {
        const size = bytes[tableAt + index];
        segments.push(size);
        bodyLength += size;
      }
      const bodyAt = tableAt + count;
      if (bodyAt + bodyLength > bytes.length) break;
      pages.push({
        start: at,
        end: bodyAt + bodyLength,
        headerType: bytes[at + 5],
        granule: view.getBigUint64(at + 6, true),
        serial: view.getUint32(at + 14, true),
        sequence: view.getUint32(at + 18, true),
        segments,
        body: bytes.subarray(bodyAt, bodyAt + bodyLength)
      });
      at = bodyAt + bodyLength;
    }
    return pages;
  }
  function splitPackets(page) {
    const packets = [];
    let at = 0;
    let length = 0;
    for (const size of page.segments) {
      length += size;
      if (size < 255) {
        packets.push(page.body.subarray(at, at + length));
        at += length;
        length = 0;
      }
    }
    if (length) packets.push(page.body.subarray(at, at + length));
    return packets;
  }
  function encodeText(text) {
    const out = [];
    for (const point of text) {
      const code = point.codePointAt(0) ?? 0;
      if (code < 128) out.push(code);
      else if (code < 2048) out.push(192 | code >> 6, 128 | code & 63);
      else if (code < 65536) out.push(224 | code >> 12, 128 | code >> 6 & 63, 128 | code & 63);
      else out.push(240 | code >> 18, 128 | code >> 12 & 63, 128 | code >> 6 & 63, 128 | code & 63);
    }
    return Uint8Array.from(out);
  }
  function rebuildCommentPacket(packet, extra) {
    if (packet.length < 11 || packet[0] !== 3) return null;
    const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
    const vendorLength = view.getUint32(7, true);
    let at = 11 + vendorLength;
    if (at + 4 > packet.length) return null;
    const count = view.getUint32(at, true);
    at += 4;
    const lines = [];
    for (let index = 0; index < count; index++) {
      if (at + 4 > packet.length) return null;
      const size2 = view.getUint32(at, true);
      at += 4;
      if (at + size2 > packet.length) return null;
      lines.push(packet.subarray(at, at + size2));
      at += size2;
    }
    for (const [key, value] of Object.entries(extra)) lines.push(encodeText(`${key}=${value}`));
    let size = 11 + vendorLength + 4;
    for (const line of lines) size += 4 + line.length;
    size += 1;
    const out = new Uint8Array(size);
    const outView = new DataView(out.buffer);
    out.set(packet.subarray(0, 11 + vendorLength), 0);
    let write = 11 + vendorLength;
    outView.setUint32(write, lines.length, true);
    write += 4;
    for (const line of lines) {
      outView.setUint32(write, line.length, true);
      write += 4;
      out.set(line, write);
      write += line.length;
    }
    out[write] = 1;
    return out;
  }
  function buildPage(page, packets) {
    const segments = [];
    for (const packet of packets) {
      let left = packet.length;
      while (left >= 255) {
        segments.push(255);
        left -= 255;
      }
      segments.push(left);
    }
    if (segments.length > 255) return null;
    let bodyLength = 0;
    for (const packet of packets) bodyLength += packet.length;
    const out = new Uint8Array(27 + segments.length + bodyLength);
    const view = new DataView(out.buffer);
    out.set([79, 103, 103, 83, 0], 0);
    out[5] = page.headerType;
    view.setBigUint64(6, page.granule, true);
    view.setUint32(14, page.serial, true);
    view.setUint32(18, page.sequence, true);
    view.setUint32(22, 0, true);
    out[26] = segments.length;
    for (let index = 0; index < segments.length; index++) out[27 + index] = segments[index];
    let write = 27 + segments.length;
    for (const packet of packets) {
      out.set(packet, write);
      write += packet.length;
    }
    view.setUint32(22, oggCrc32(out), true);
    return out;
  }
  function injectVorbisComments(bytes, extra) {
    const pages = readOggPages(bytes);
    for (let index = 0; index < pages.length; index++) {
      const page = pages[index];
      const packets = splitPackets(page);
      const commentAt = packets.findIndex((packet) => packet.length > 6 && packet[0] === 3 && packet[1] === 118 && packet[2] === 111 && packet[3] === 114);
      if (commentAt < 0) continue;
      const rebuilt = rebuildCommentPacket(packets[commentAt], extra);
      if (!rebuilt) return { bytes, injected: false };
      const next = packets.slice();
      next[commentAt] = rebuilt;
      const pageBytes = buildPage(page, next);
      if (!pageBytes) return { bytes, injected: false };
      const out = new Uint8Array(bytes.length - (page.end - page.start) + pageBytes.length);
      out.set(bytes.subarray(0, page.start), 0);
      out.set(pageBytes, page.start);
      out.set(bytes.subarray(page.end), page.start + pageBytes.length);
      return { bytes: out, injected: true };
    }
    return { bytes, injected: false };
  }

  // src/widgets/heung/arranger-view.ts
  var AUTOMATION_GEOMETRY = { height: 46 };
  function automationY(value, param = "volume") {
    const { height } = AUTOMATION_GEOMETRY;
    const { min, max } = AUTOMATION_RANGE[param];
    const ratio = (Math.max(min, Math.min(max, value)) - min) / (max - min);
    return height - ratio * height;
  }
  function automationValue(ratioFromTop, param = "volume") {
    const { min, max } = AUTOMATION_RANGE[param];
    return min + (1 - Math.max(0, Math.min(1, ratioFromTop))) * (max - min);
  }
  var AUTOMATION_NAMES = { volume: "\uBCFC\uB968", pan: "\uD32C", reverb: "\uB9AC\uBC84\uBE0C" };
  function automationText(value, param) {
    return param === "pan" ? Math.abs(value) < 0.02 ? "\uAC00\uC6B4\uB370" : `${value < 0 ? "L" : "R"}${Math.round(Math.abs(value) * 100)}` : `${Math.round(value * 100)}%`;
  }
  function waveformPath(samples, columns = 96) {
    const { data, start, end } = samples;
    if (end <= start || columns < 2) return "";
    let path = "";
    for (let column = 0; column < columns; column++) {
      const from = Math.floor(start + (end - start) * column / columns);
      const to = Math.max(from + 1, Math.floor(start + (end - start) * (column + 1) / columns));
      let low = 1;
      let high = -1;
      for (let index = from; index < to; index++) {
        const value = data[index] || 0;
        if (value < low) low = value;
        if (value > high) high = value;
      }
      const x = column / (columns - 1) * 100;
      path += `M${x.toFixed(2)} ${(16 - high * 14).toFixed(2)}L${x.toFixed(2)} ${(16 - low * 14).toFixed(2)}`;
    }
    return path;
  }
  function waveformSvg(path, label, className = "") {
    return `<svg class="hu-wave-svg ${className}" viewBox="0 0 100 32" preserveAspectRatio="none" aria-label="${label} \uD30C\uD615"><path d="${path}"></path></svg>`;
  }
  function waveMissing(decoding) {
    return `<div class="hu-wave-missing">${decoding ? "DECODING..." : "AUDIO MISSING"}</div>`;
  }
  function previewNotes(notes, widthPx) {
    const cap = Math.max(8, Math.min(64, Math.round(widthPx / 4)));
    if (notes.length <= cap) return notes;
    const step = notes.length / cap;
    const out = [];
    for (let index = 0; index < cap; index++) out.push(notes[Math.floor(index * step)]);
    return out;
  }
  function clipHtml(input) {
    const { track, clip, pxPerBeat, selected, audioBody, esc } = input;
    let body;
    if (clip.notes.length) {
      const pitches = clip.notes.map((item) => item.pitch);
      const low = Math.min(...pitches);
      const high = Math.max(...pitches, low + 1);
      const preview = previewNotes(clip.notes, clip.duration * pxPerBeat);
      body = `<div class="hu-midi-notes">${preview.map((note) => `<i class="hu-midi-note" style="left:${note.beat / clip.duration * 100}%;width:${Math.max(1, note.duration / clip.duration * 100)}%;bottom:${(note.pitch - low) / (high - low) * 90}%"></i>`).join("")}</div>`;
    } else {
      body = audioBody();
    }
    return `<div class="hu-clip${selected ? " is-selected" : ""}${clip.mute ? " is-muted" : ""}${clip.locked ? " is-locked" : ""}" data-clip="${clip.id}" data-track="${track.id}" style="--clip:${clip.color || track.color};left:${clip.start * pxPerBeat}px;width:${clip.duration * pxPerBeat}px"><div class="hu-clip-name">${esc(clip.name)}</div>${body}<div class="hu-handle" data-resize="1"></div></div>`;
  }
  function automationPickerHtml(trackId, param) {
    const SHORT = { volume: "VOL", pan: "PAN", reverb: "REV" };
    return `<span class="hu-auto-pick">${["volume", "pan", "reverb"].map((option) => `<button class="hu-mini${option === param ? " is-on" : ""}" data-auto-param="${option}" data-track="${trackId}" title="${SHORT[option]} \uC790\uB3D9\uD654">${SHORT[option]}</button>`).join("")}</span>`;
  }
  function automationHtml(input) {
    const { trackId, param, fallback, pxPerBeat, width, projectBeats, beatLabel } = input;
    const y = (value) => automationY(value, param);
    const points = [...input.points].sort((a, b) => a.beat - b.beat);
    const line = points.length ? `M0,${y(points[0].value)} ` + points.map((point) => `L${point.beat * pxPerBeat},${y(point.value)}`).join(" ") + ` L${width},${y(points[points.length - 1].value)}` : `M0,${y(fallback)} L${width},${y(fallback)}`;
    const NAMES = { volume: "VOLUME", pan: "PAN", reverb: "REVERB" };
    const dots = points.map((point) => `<i data-auto-point="${point.id}" data-track="${trackId}" style="left:${point.beat * pxPerBeat}px;top:${y(point.value)}px" title="${beatLabel(point.beat)}, ${automationText(point.value, param)}"></i>`).join("");
    const name = NAMES[param];
    const tag = points.length ? `, ${points.length}\uC810` : `, \uC810 \uC5C6\uC74C(\uD2B8\uB799 ${AUTOMATION_NAMES[param]} \uADF8\uB300\uB85C)`;
    return `<div class="hu-auto" data-auto="${trackId}" data-auto-kind="${param}" style="width:${width}px" title="\uBE48 \uACF3 \uD074\uB9AD = \uC810 \uCD94\uAC00, \uC810 \uB4DC\uB798\uADF8 = \uC774\uB3D9, \uC6B0\uD074\uB9AD = \uC0AD\uC81C"><svg viewBox="0 0 ${Math.max(1, projectBeats * pxPerBeat)} ${AUTOMATION_GEOMETRY.height}" preserveAspectRatio="none"><path d="${line}"></path></svg><span class="hu-auto-tag">${name}${tag}</span>${dots}</div>`;
  }
  function visibleClips(clips, fromBeat, toBeat, marginBeats = 0) {
    const from = Math.min(fromBeat, toBeat) - marginBeats;
    const to = Math.max(fromBeat, toBeat) + marginBeats;
    return clips.filter((clip) => clip.start + clip.duration > from && clip.start < to);
  }
  function laneHint(tool, kind) {
    if (tool === "select") return "\uB04C\uC5B4\uC11C \uC5EC\uB7EC \uAC1C \uACE0\uB974\uAE30";
    if (tool === "slice") return "\uD074\uB9BD\uC744 \uB20C\uB7EC \uC790\uB974\uAE30";
    return kind === "midi" ? "\uB20C\uB7EC\uC11C MIDI \uD074\uB9BD \uB9CC\uB4E4\uAE30" : "IMPORT AUDIO \uB85C \uC74C\uC6D0 \uB123\uAE30";
  }

  // src/widgets/heung/selection.ts
  function markMode(event) {
    if (event.ctrlKey || event.metaKey) return "toggle";
    if (event.shiftKey) return "add";
    return "replace";
  }
  function clipKey(ref) {
    return `${ref.trackId}\0${ref.clipId}`;
  }
  function noteKey(ref) {
    return `${ref.clipId}\0${ref.noteId}`;
  }
  var RefMarks = class {
    constructor(key) {
      this.key = key;
      this.entries = /* @__PURE__ */ new Map();
    }
    get size() {
      return this.entries.size;
    }
    has(ref) {
      return this.entries.has(this.key(ref));
    }
    list() {
      return [...this.entries.values()];
    }
    clear() {
      this.entries.clear();
    }
    add(ref) {
      this.entries.set(this.key(ref), ref);
    }
    remove(ref) {
      this.entries.delete(this.key(ref));
    }
    replace(refs) {
      this.entries.clear();
      for (const ref of refs) this.add(ref);
    }
    /**
     * 클릭 1회의 결과를 적용한다. `replace` 로 이미 표시된 대상을 다시 클릭하면
     * 묶음을 유지한다. 묶음 drag 를 시작하려면 첫 pointerdown 이 묶음을 깨면 안 된다.
     */
    apply(ref, mode) {
      if (mode === "toggle") {
        if (this.has(ref)) this.remove(ref);
        else this.add(ref);
        return;
      }
      if (mode === "add") {
        this.add(ref);
        return;
      }
      if (this.has(ref) && this.entries.size > 1) return;
      this.replace([ref]);
    }
    /** 프로젝트에서 사라진 참조를 떨어낸다 (삭제, undo 후). */
    prune(alive) {
      for (const [key, ref] of [...this.entries]) {
        if (!alive(ref)) this.entries.delete(key);
      }
    }
  };
  function clipMarks() {
    return new RefMarks(clipKey);
  }
  function noteMarks() {
    return new RefMarks(noteKey);
  }
  function dragRect(ax, ay, bx, by) {
    return {
      left: Math.min(ax, bx),
      top: Math.min(ay, by),
      right: Math.max(ax, bx),
      bottom: Math.max(ay, by)
    };
  }
  function rectOverlaps(a, b) {
    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  }
  function isBoxDrag(rect, threshold = 4) {
    return rect.right - rect.left >= threshold || rect.bottom - rect.top >= threshold;
  }

  // src/widgets/heung/midi-file.ts
  var PPQ = 480;
  var vlq = (value) => {
    const bytes = [value & 127];
    for (value >>= 7; value; value >>= 7) bytes.unshift(value & 127 | 128);
    return bytes;
  };
  var u16 = (value) => [value >> 8 & 255, value & 255];
  var u32 = (value) => [value >>> 24 & 255, value >>> 16 & 255, value >>> 8 & 255, value & 255];
  function encodeMidi(notes, bpm) {
    const events = [];
    const tempo = Math.round(6e7 / Math.max(1, bpm));
    events.push({ tick: 0, order: 0, data: [255, 81, 3, tempo >> 16 & 255, tempo >> 8 & 255, tempo & 255] });
    for (const note of notes) {
      const start = Math.max(0, Math.round(note.beat * PPQ)), end = Math.max(start + 1, Math.round((note.beat + note.duration) * PPQ)), velocity = Math.max(1, Math.min(127, Math.round(note.velocity * 127)));
      events.push({ tick: start, order: 1, data: [144, note.pitch & 127, velocity] }, { tick: end, order: 0, data: [128, note.pitch & 127, 0] });
    }
    events.sort((a, b) => a.tick - b.tick || a.order - b.order);
    const track = [];
    let tick = 0;
    for (const event of events) {
      track.push(...vlq(event.tick - tick), ...event.data);
      tick = event.tick;
    }
    track.push(0, 255, 47, 0);
    return new Uint8Array([...Array.from(new TextEncoder().encode("MThd")), ...u32(6), ...u16(0), ...u16(1), ...u16(PPQ), ...Array.from(new TextEncoder().encode("MTrk")), ...u32(track.length), ...track]);
  }
  function decodeMidi(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const text = (at, n) => new TextDecoder().decode(bytes.slice(at, at + n));
    if (text(0, 4) !== "MThd") throw new Error("MIDI \uD5E4\uB354\uAC00 \uC544\uB2C8\uB2E4");
    const tracks = view.getUint16(10), division = view.getUint16(12);
    if (division & 32768) throw new Error("SMPTE MIDI\uB294 \uC544\uC9C1 \uC9C0\uC6D0\uD558\uC9C0 \uC54A\uB294\uB2E4");
    let offset = 8 + view.getUint32(4), bpm = 120, maxTick = 0;
    const notes = [];
    const active = /* @__PURE__ */ new Map();
    const readVlq = (end) => {
      let value = 0, byte = 0;
      do {
        if (offset >= end) throw new Error("\uC798\uB9B0 MIDI");
        byte = bytes[offset++];
        value = value << 7 | byte & 127;
      } while (byte & 128);
      return value;
    };
    for (let trackIndex = 0; trackIndex < tracks; trackIndex++) {
      if (text(offset, 4) !== "MTrk") throw new Error("MIDI \uD2B8\uB799\uC774 \uC5C6\uB2E4");
      const end = offset + 8 + view.getUint32(offset + 4);
      offset += 8;
      let tick = 0, running = 0;
      while (offset < end) {
        tick += readVlq(end);
        maxTick = Math.max(maxTick, tick);
        let status = bytes[offset++];
        if (status < 128) {
          offset--;
          status = running;
        } else if (status < 240) running = status;
        if (status === 255) {
          const type = bytes[offset++], length = readVlq(end);
          if (type === 81 && length === 3) bpm = Math.round(6e7 / (bytes[offset] << 16 | bytes[offset + 1] << 8 | bytes[offset + 2]));
          offset += length;
          continue;
        }
        if (status === 240 || status === 247) {
          offset += readVlq(end);
          continue;
        }
        const kind = status & 240, channel = status & 15, pitch = bytes[offset++], velocity = kind === 192 || kind === 208 ? 0 : bytes[offset++];
        if (kind === 144 && velocity > 0) active.set(`${channel}:${pitch}`, { tick, velocity, pitch });
        else if (kind === 128 || kind === 144 && velocity === 0) {
          const start = active.get(`${channel}:${pitch}`);
          if (start) {
            notes.push({ beat: start.tick / division, duration: Math.max(1 / division, (tick - start.tick) / division), pitch: start.pitch, velocity: start.velocity / 127, muted: false });
            active.delete(`${channel}:${pitch}`);
          }
        }
      }
      offset = end;
    }
    return { bpm, duration: Math.max(1, maxTick / division), notes };
  }

  // src/widgets/heung/heung.ts
  (function() {
    const esc = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const icon = '<path d="M3 17V7M7 20V4M11 15V9M15 19V5M19 14V10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M2 12h20" stroke="currentColor" stroke-width="1" opacity=".35"/>';
    Mdd.injectCSS("heung", HEUNG_CSS);
    Toolbox.register({
      ...Toolbox.getLazyWidgetPublicMeta?.("heung") || {},
      id: "heung",
      title: "\uD765",
      desc: "\uB179\uC74C\uBD80\uD130 \uD3B8\uACE1, \uBBF9\uC2F1, WAV \uCD9C\uB825\uAE4C\uC9C0 \uD55C \uD504\uB85C\uC81D\uD2B8\uC5D0\uC11C \uC644\uC131\uD558\uB294 \uBE0C\uB77C\uC6B0\uC800 DAW",
      layout: "full",
      icon,
      accepts: ["audio/*", "application/json"],
      produces: ["audio/wav", "application/json"],
      tabs: [{ id: "app", label: "\uD765", build(container) {
        buildStudio(container);
      } }]
    });
    function buildStudio(container) {
      let project = loadProject() || newProject();
      let selection = { type: "clip", trackId: project.tracks[0].id, clipId: project.tracks[0].clips[0].id };
      let playhead = 0;
      let pxPerBeat = 72;
      let sideMode = "inspector";
      let editTool = "draw";
      let assets = /* @__PURE__ */ new Map();
      let raf;
      let saveTimer;
      let recording = null;
      let recordChunks = [];
      let recordStart = 0;
      let armedTrackId = "";
      let taps = [];
      let stepMode = false;
      let stepOctave = 4;
      let stepBeat = 0;
      let stepAdded = [];
      let midiOn = false;
      let midiLabel = "MIDI \uAC74\uBC18 \uC5F0\uACB0";
      let metronome = false;
      let countIn = false;
      const autoLanes = /* @__PURE__ */ new Map();
      let exportOptions = { range: "song", sampleRate: 44100, mono: false, normalize: true, stems: false, loopPoints: false, sections: false, format: "wav" };
      let editorExpanded = false;
      let editorScrollTop = 0;
      let editorScrollLeft = 0;
      let editorClipId = "";
      let pianoPxPerBeat = pxPerBeat;
      let editorListenMode = "clip";
      let editorLoopStart = 0;
      let editorLoopEnd = 0;
      let editorTimePx = pxPerBeat;
      let editorRowHeight = PIANO_GEOMETRY.row;
      let editorRangeStart = null;
      let editorRangeEnd = null;
      let lastNoteDuration = project.snap * 2;
      let suppressPianoRulerClick = false;
      let gridMode = true;
      let editorDrum = false;
      let gridDragged = false;
      let overlapMode = "merge";
      let overlapCycle = { key: "", index: 0, at: 0 };
      let editorReturnFocus = null;
      const gestures = new GestureHost(window);
      let clipboard = null;
      const engine = new HeungEngine();
      const history = new ProjectHistory(project, normalizeProject);
      const marks = clipMarks();
      function reconcileMarks() {
        marks.prune((ref) => Boolean(findClip(project, ref.trackId, ref.clipId)));
        if (selection && (selection.type === "clip" || selection.type === "note")) {
          const ref = { trackId: selection.trackId, clipId: selection.clipId };
          if (!marks.has(ref)) marks.replace([ref]);
        } else marks.clear();
      }
      function markedRefs() {
        reconcileMarks();
        return marks.list();
      }
      function markedClips() {
        return markedRefs().flatMap((ref) => {
          const track = findTrack(project, ref.trackId);
          const clip = findClip(project, ref.trackId, ref.clipId);
          return track && clip ? [{ track, clip }] : [];
        });
      }
      const noteSel = noteMarks();
      function reconcileNotes() {
        const clip = selectedClip();
        noteSel.prune((ref) => Boolean(clip && ref.clipId === clip.id && clip.notes.some((note) => note.id === ref.noteId)));
        if (selection?.type === "note") {
          const ref = { clipId: selection.clipId, noteId: selection.noteId };
          if (!noteSel.has(ref)) noteSel.replace([ref]);
        } else noteSel.clear();
      }
      function markedNotes() {
        reconcileNotes();
        const clip = selectedClip();
        if (!clip) return [];
        return noteSel.list().flatMap((ref) => {
          const note = clip.notes.find((item) => item.id === ref.noteId);
          return note ? [{ clip, note }] : [];
        });
      }
      function noteTargets() {
        const clip = selectedClip();
        if (!clip || clip.kind !== "midi") return null;
        const marked = markedNotes().map((item) => item.note);
        return { clip, notes: marked.length ? marked : clip.notes };
      }
      function applyNoteTool(act) {
        const target = noteTargets();
        if (!target || !target.notes.length) {
          status("Open a MIDI clip first");
          return;
        }
        const { clip, notes } = target;
        const scope = notes.length === clip.notes.length ? "clip" : `${notes.length} notes`;
        if (act === "midi") {
          void connectMidi();
          return;
        }
        if (act === "step") {
          stepMode = !stepMode;
          stepBeat = 0;
          stepAdded = [];
          renderEditor();
          status(stepMode ? "\uC790\uD310 \uAC74\uBC18 \uCF2C. Z~M \uC544\uB7AB\uC904, Q~I \uC717\uC904, \u2190\u2192 \uC790\uB9AC \uC774\uB3D9, Backspace \uC9C0\uC6B0\uAE30" : "\uC790\uD310 \uAC74\uBC18 \uB054");
          return;
        }
        if (act === "mute") {
          const next = !notes.every((note) => note.muted === true);
          for (const note of notes) note.muted = next;
          saveSoon("note-mute");
          renderEditor();
          renderTracks();
          renderSide();
          status(next ? `${notes.length}\uAC1C \uC74C \uC18C\uB9AC \uB054` : `${notes.length}\uAC1C \uC74C \uC18C\uB9AC \uCF2C`);
          return;
        }
        if (act === "quantize" || act === "quantize-half") {
          const moved = quantizeNotes(notes, project.snap, act === "quantize" ? 1 : 0.5);
          status(moved ? `Quantized ${moved} of ${scope}` : "Already on the grid");
        } else if (act === "legato") {
          const changed = legatoNotes(notes, clip.duration);
          status(changed ? `Legato, ${changed} notes` : "Nothing to stretch");
        } else {
          const step = act === "up" ? 1 : act === "down" ? -1 : act === "octave-up" ? 12 : -12;
          const moved = transposeNotes(notes, step, PIANO_GEOMETRY.low, PIANO_GEOMETRY.high);
          status(moved ? `Transposed ${scope} by ${moved > 0 ? "+" : ""}${moved}` : "Pitch range reached");
        }
        for (const note of notes) note.beat = Math.max(0, Math.min(clip.duration - note.duration, note.beat));
        saveSoon(`note-tool:${act}`);
        renderEditor();
        renderTracks();
        renderSide();
      }
      container.innerHTML = HEUNG_SHELL;
      const root = container.querySelector(".hu-root");
      const $ = (selector) => root.querySelector(selector);
      const RESULT_HOLD_MS = 5e3;
      let resultAt = 0;
      let saveNote = "";
      let saveNoteTimer;
      const paintStatus = (message, failed = false) => {
        const line = $("[data-role=status]");
        line.classList.toggle("is-alert", failed);
        line.textContent = message;
      };
      const paintSaveNote = () => {
        if (saveNote === "failed") paintStatus("\uBE0C\uB77C\uC6B0\uC800 \uC800\uC7A5\uC774 \uAF49 \uCC3C\uB2E4. \uD504\uB85C\uC81D\uD2B8 \uBC1B\uAE30\uB85C \uD30C\uC77C\uC744 \uB0B4\uB824\uB77C", true);
        else if (saveNote === "saved") {
          saveNote = "";
          paintStatus("\uC800\uC7A5\uB428");
        }
      };
      const queueSaveNote = () => {
        clearTimeout(saveNoteTimer);
        if (saveNote) saveNoteTimer = window.setTimeout(paintSaveNote, Math.max(0, resultAt + RESULT_HOLD_MS - Date.now()));
      };
      const status = (message) => {
        resultAt = Date.now();
        paintStatus(message);
        queueSaveNote();
      };
      const saveLater = () => {
        if (saveTimer !== void 0) clearTimeout(saveTimer);
        saveTimer = window.setTimeout(() => {
          saveTimer = void 0;
          try {
            saveProject(project);
            saveNote = "saved";
            queueSaveNote();
          } catch (_) {
            saveNote = "failed";
            clearTimeout(saveNoteTimer);
            paintSaveNote();
          }
        }, 250);
      };
      const saveSoon = (mergeKey = "") => {
        history.record(project, mergeKey);
        engine.updateProject(project);
        saveLater();
      };
      const reviveSelection = (previous, next) => {
        if (previous) {
          const track = findTrack(next, previous.trackId);
          if (track) {
            if (previous.type === "track") return previous;
            const clip = track.clips.find((item) => item.id === previous.clipId);
            if (clip) {
              if (previous.type === "clip") return previous;
              if (clip.notes.some((note) => note.id === previous.noteId)) return previous;
              return { type: "clip", trackId: track.id, clipId: clip.id };
            }
            return { type: "track", trackId: track.id };
          }
        }
        return next.tracks[0] ? { type: "track", trackId: next.tracks[0].id } : null;
      };
      const restoreHistory = (direction) => {
        const result = direction === "undo" ? history.undo(project) : history.redo(project);
        if (!result.changed) {
          status(direction === "undo" ? "\uB418\uB3CC\uB9B4 \uAC83\uC774 \uC5C6\uB2E4" : "\uB2E4\uC2DC \uC2E4\uD589\uD560 \uAC83\uC774 \uC5C6\uB2E4");
          return;
        }
        const before = selection;
        project = result.value;
        selection = reviveSelection(before, project);
        engine.updateProject(project);
        saveLater();
        renderAll();
        void refreshAssets();
        status(direction === "undo" ? "\uB418\uB3CC\uB9BC" : "\uB2E4\uC2DC \uC2E4\uD589");
      };
      const beatText = (beat) => {
        const bar = Math.floor(beat / project.beatsPerBar) + 1;
        const within = beat % project.beatsPerBar;
        return `${bar}.${Math.floor(within) + 1}.${String(Math.floor(within % 1 * 100)).padStart(2, "0")}`;
      };
      const trackWidth = () => Math.max(900, projectLength(project) * pxPerBeat);
      function selectedTrack() {
        return selection ? findTrack(project, selection.trackId) : void 0;
      }
      function selectedClip() {
        return selection?.type === "clip" || selection?.type === "note" ? findClip(project, selection.trackId, selection.clipId) : void 0;
      }
      function copySelection() {
        if (selection?.type === "note") {
          const chosen = markedNotes();
          if (!chosen.length) return false;
          const notes = chosen.map((item) => ({ ...item.note }));
          clipboard = { type: "notes", origin: Math.min(...notes.map((note) => note.beat)), notes };
          status(notes.length > 1 ? `${notes.length} notes copied` : "MIDI note copied");
          return true;
        }
        if (selection?.type === "clip") {
          const chosen = markedClips();
          if (!chosen.length) return false;
          const items = chosen.map((item) => ({ sourceTrackId: item.track.id, kind: item.track.kind, clip: cloneClip(item.clip, item.clip.start) }));
          clipboard = { type: "clips", origin: Math.min(...items.map((item) => item.clip.start)), items };
          status(items.length > 1 ? `${items.length} clips copied` : "Clip copied");
          return true;
        }
        return false;
      }
      function pasteClipboard() {
        if (!clipboard) {
          status("Clipboard is empty");
          return false;
        }
        const at = snapBeat(playhead, project.snap);
        if (clipboard.type === "clips") {
          const selected = selectedTrack();
          const pasted = [];
          const multiSource = new Set(clipboard.items.map((item) => item.sourceTrackId)).size > 1;
          for (const item of clipboard.items) {
            const source = findTrack(project, item.sourceTrackId);
            const target = multiSource ? source || (selected?.kind === item.kind ? selected : void 0) : selected?.kind === item.kind ? selected : source;
            if (!target) continue;
            const copy = cloneClip(item.clip, Math.max(0, at + (item.clip.start - clipboard.origin)));
            copy.trackId = target.id;
            target.clips.push(copy);
            pasted.push({ trackId: target.id, clipId: copy.id });
          }
          if (!pasted.length) {
            status("\uB9DE\uB294 \uD2B8\uB799\uC774 \uC5C6\uB2E4");
            return false;
          }
          marks.replace(pasted);
          selection = { type: "clip", trackId: pasted[0].trackId, clipId: pasted[0].clipId };
          status(pasted.length > 1 ? `Pasted ${pasted.length} clips at ${beatText(at)}` : `Pasted clip at ${beatText(at)}`);
        } else {
          const clip = selectedClip();
          const track = selectedTrack();
          if (!clip || clip.kind !== "midi" || !track) {
            status("Select a MIDI clip before pasting a note");
            return false;
          }
          const base = Math.max(0, snapBeat(at - clip.start, project.snap));
          const pasted = [];
          for (const source of clipboard.notes) {
            const beat = Math.max(0, Math.min(clip.duration - source.duration, base + (source.beat - clipboard.origin)));
            const note = { ...source, id: studioId("note"), beat };
            clip.notes.push(note);
            pasted.push({ clipId: clip.id, noteId: note.id });
          }
          if (!pasted.length) return false;
          noteSel.replace(pasted);
          selection = { type: "note", trackId: track.id, clipId: clip.id, noteId: pasted[0].noteId };
          status(pasted.length > 1 ? `Pasted ${pasted.length} notes at ${beatText(clip.start + base)}` : `Pasted note at ${beatText(clip.start + base)}`);
        }
        saveSoon();
        renderAll();
        return true;
      }
      function cutSelection() {
        const kind = selection?.type;
        if (!copySelection()) return;
        deleteSelection();
        status(kind === "note" ? clipboard?.type === "notes" && clipboard.notes.length > 1 ? `${clipboard.notes.length} notes cut` : "MIDI note cut" : clipboard?.type === "clips" && clipboard.items.length > 1 ? `${clipboard.items.length} clips cut` : "Clip cut");
      }
      function duplicateSelection() {
        if (selection?.type === "note") {
          const chosen2 = markedNotes();
          const clip = selectedClip();
          const track = selectedTrack();
          if (clip && track && chosen2.length) {
            const begin = Math.min(...chosen2.map((item) => item.note.beat));
            const end = Math.max(...chosen2.map((item) => item.note.beat + item.note.duration));
            const shift2 = snapBeat(Math.max(end - begin, project.snap), project.snap);
            const copies2 = chosen2.map((item) => {
              const copy = { ...item.note, id: studioId("note"), beat: Math.max(0, Math.min(clip.duration - item.note.duration, snapBeat(item.note.beat + shift2, project.snap))) };
              clip.notes.push(copy);
              return copy;
            });
            noteSel.replace(copies2.map((copy) => ({ clipId: clip.id, noteId: copy.id })));
            selection = { type: "note", trackId: track.id, clipId: clip.id, noteId: copies2[0].id };
            if (copies2.length > 1) status(`Duplicated ${copies2.length} notes`);
            saveSoon();
            renderEditor();
            renderTracks();
            renderSide();
          }
          return;
        }
        const chosen = markedClips();
        if (!chosen.length) return;
        const span = chosen.reduce((end, item) => Math.max(end, item.clip.start + item.clip.duration), 0) - chosen.reduce((begin, item) => Math.min(begin, item.clip.start), Infinity);
        const shift = snapBeat(Math.max(span, project.snap), project.snap);
        const copies = chosen.map((item) => {
          const copy = cloneClip(item.clip, Math.max(0, snapBeat(item.clip.start + shift, project.snap)));
          item.track.clips.push(copy);
          return { trackId: item.track.id, clipId: copy.id };
        });
        marks.replace(copies);
        selection = { type: "clip", trackId: copies[0].trackId, clipId: copies[0].clipId };
        if (copies.length > 1) status(`Duplicated ${copies.length} clips`);
        saveSoon();
        renderAll();
      }
      function addPianoNote(event) {
        if (editTool === "select") return false;
        const target = event.target;
        const piano = target.closest("[data-piano]");
        const clip = selectedClip();
        const track = selectedTrack();
        if (!piano || !clip || clip.kind !== "midi" || !track || target.closest(".hu-note,.hu-key,.hu-piano-ruler")) return false;
        const rect = piano.firstElementChild.getBoundingClientRect();
        const pitch = Math.max(PIANO_GEOMETRY.low, Math.min(PIANO_GEOMETRY.high, PIANO_GEOMETRY.high - Math.floor((event.clientY - rect.top - PIANO_GEOMETRY.rulerHeight) / editorRowHeight)));
        const rawBeat = (event.clientX - rect.left - PIANO_GEOMETRY.keyWidth) / pianoPxPerBeat;
        const beat = event.altKey ? rawBeat : snapBeat(rawBeat, project.snap);
        if (beat < 0 || beat >= clip.duration) return false;
        const existing = clip.notes.find((note2) => note2.pitch === pitch && Math.abs(note2.beat - beat) < project.snap / 2);
        if (existing && overlapMode === "merge") {
          existing.duration = Math.max(existing.duration, lastNoteDuration);
          selection = { type: "note", trackId: track.id, clipId: clip.id, noteId: existing.id };
          saveSoon("note-overlap");
          renderEditor();
          renderSide();
          status("\uACB9\uCE5C \uC74C\uC744 \uD569\uCCE4\uB2E4");
          return true;
        }
        if (existing && overlapMode === "replace") clip.notes = clip.notes.filter((note2) => note2.id !== existing.id);
        const note = { id: studioId("note"), beat, duration: Math.min(lastNoteDuration, clip.duration - beat), pitch, velocity: 0.8 };
        clip.notes.push(note);
        selection = { type: "note", trackId: track.id, clipId: clip.id, noteId: note.id };
        void engine.preview(track, pitch);
        saveSoon();
        renderEditor();
        renderTracks();
        renderSide();
        return true;
      }
      function createMidiClip(track, start, open = false) {
        const snapped = snapBeat(start, project.snap);
        const existing = track.clips.find((clip2) => clip2.kind === "midi" && Math.abs(clip2.start - snapped) < project.snap / 2);
        if (existing) {
          selection = { type: "clip", trackId: track.id, clipId: existing.id };
          renderAll();
          if (open) setEditorExpanded(true);
          return existing;
        }
        const clip = { id: studioId("clip"), trackId: track.id, kind: "midi", name: "MIDI Clip", start: snapped, duration: project.beatsPerBar, offset: 0, notes: [], gain: 1, fadeIn: 0, fadeOut: 0, mute: false, locked: false };
        track.clips.push(clip);
        selection = { type: "clip", trackId: track.id, clipId: clip.id };
        saveSoon();
        renderAll();
        if (open) setEditorExpanded(true);
        return clip;
      }
      function hideContextMenu() {
        const menu = $("[data-role=context]");
        menu.hidden = true;
        menu.innerHTML = "";
      }
      function closeHelp() {
        $("[data-role=help]").innerHTML = "";
        $("[data-role=backdrop]").classList.toggle("is-open", editorExpanded);
      }
      function openHelp() {
        const host = $("[data-role=help]");
        host.innerHTML = shortcutsHtml(esc);
        $("[data-role=backdrop]").classList.add("is-open");
        host.querySelector("[data-help-act=close]")?.focus();
      }
      function closeExport() {
        $("[data-role=export]").innerHTML = "";
        $("[data-role=backdrop]").classList.toggle("is-open", editorExpanded);
      }
      function openExport() {
        const host = $("[data-role=export]");
        const marked = markedClips().map((item) => item.clip);
        host.innerHTML = `<div class="hu-export" role="dialog" aria-modal="true" aria-label="WAV \uB0B4\uBCF4\uB0B4\uAE30">
        <h2>EXPORT WAV</h2>
        <label>\uBC94\uC704 <select data-export="range">
          <option value="song"${exportOptions.range === "song" ? " selected" : ""}>\uACE1 \uC804\uCCB4</option>
          <option value="loop"${exportOptions.range === "loop" ? " selected" : ""}>LOOP \uAD6C\uAC04 (${beatText(project.loopStart)} \u2192 ${beatText(project.loopEnd)})</option>
          <option value="selection"${exportOptions.range === "selection" ? " selected" : ""}>\uACE0\uB978 \uD074\uB9BD ${marked.length}\uAC1C</option>
        </select></label>
        <label>\uD45C\uBCF8\uC728 <select data-export="sampleRate">
          ${[22050, 44100, 48e3].map((rate) => `<option value="${rate}"${exportOptions.sampleRate === rate ? " selected" : ""}>${rate} Hz</option>`).join("")}
        </select></label>
        <label>\uCC44\uB110 <select data-export="mono">
          <option value="0"${exportOptions.mono ? "" : " selected"}>\uC2A4\uD14C\uB808\uC624</option>
          <option value="1"${exportOptions.mono ? " selected" : ""}>\uBAA8\uB178</option>
        </select></label>
        <label>\uD53C\uD06C \uB9DE\uCD94\uAE30 (-1 dBFS) <input type="checkbox" data-export="normalize"${exportOptions.normalize ? " checked" : ""}></label>
        <label>\uD2B8\uB799\uBCC4\uB85C \uB530\uB85C (ZIP) <input type="checkbox" data-export="stems"${exportOptions.stems ? " checked" : ""}></label>
        <label>\uD30C\uC77C \uD615\uC2DD <select data-export="format"><option value="wav"${exportOptions.format === "wav" ? " selected" : ""}>WAV (\uC6D0\uBCF8, \uD07C)</option><option value="ogg"${exportOptions.format === "ogg" ? " selected" : ""}>OGG (\uAC8C\uC784\uC6A9, 10\uBD84\uC758 1)</option></select></label>
        <label>\uB8E8\uD504 \uC9C0\uC810 \uB123\uAE30 (\uAC8C\uC784\uC6A9) <input type="checkbox" data-export="loopPoints"${exportOptions.loopPoints ? " checked" : ""}></label>
        ${exportOptions.loopPoints || exportOptions.sections ? `<p class="hu-hint">Unity \uB294 \uC784\uD3EC\uD2B8\uD560 \uB54C \uAE30\uBCF8\uC73C\uB85C Vorbis \uB85C \uB2E4\uC2DC \uC555\uCD95\uD55C\uB2E4. \uADF8\uB7EC\uBA74 \uB8E8\uD504 \uC9C0\uC810\uC774 \uC870\uC6A9\uD788 \uAE68\uC9C4\uB2E4. Compression Format \uC744 PCM \uC774\uB098 ADPCM \uC73C\uB85C, \uB610\uB294 Load Type \uC744 Decompress On Load \uB85C \uB450\uC5B4\uB77C.</p>` : ""}
        <label>\uC778\uD2B8\uB85C, \uB8E8\uD504, \uC544\uC6C3\uD2B8\uB85C 3\uD30C\uC77C (ZIP) <input type="checkbox" data-export="sections"${exportOptions.sections ? " checked" : ""}></label>
        <p class="hu-export-note" data-role="export-note">\uB044\uBA74 1 \uC744 \uB118\uB294 \uD45C\uBCF8\uC740 \uAE4E\uC778\uB2E4. \uCF1C\uBA74 \uAC00\uC7A5 \uD070 \uC18C\uB9AC\uB97C -1 dBFS \uC5D0 \uB9DE\uCD98\uB2E4.</p>
        <div class="hu-export-actions"><button class="btn btn-tool" data-export-act="cancel">\uCDE8\uC18C</button><button class="btn btn-tool" data-export-act="seam" title="\uB8E8\uD504 \uB05D\uACFC \uC2DC\uC791\uC774 \uC5BC\uB9C8\uB098 \uBC8C\uC5B4\uC84C\uB294\uC9C0 \uC7AC\uACE0, \uADF8 \uC790\uB9AC\uB9CC \uBC18\uBCF5\uD574 \uB4E4\uB824\uC90D\uB2C8\uB2E4">\uC774\uC74C\uB9E4 \uB4E3\uAE30</button><button class="btn btn-tool" data-export-act="go">\uB0B4\uBCF4\uB0B4\uAE30</button></div>
      </div>`;
        $("[data-role=backdrop]").classList.add("is-open");
        host.querySelector("[data-export-act=go]")?.focus();
      }
      async function runStemExport(range, note) {
        const live = project.tracks.filter((track) => track.clips.length);
        if (!live.length) {
          status("\uB0B4\uBCF4\uB0BC \uD2B8\uB799\uC774 \uC5C6\uB2E4");
          if (note) note.textContent = "\uD074\uB9BD\uC774 \uC788\uB294 \uD2B8\uB799\uC774 \uC5C6\uB2E4";
          return;
        }
        await Toolbox.ensureScript?.("vendor/jszip.min");
        const JSZipCtor = window.JSZip;
        if (!JSZipCtor) {
          status("ZIP \uB3C4\uAD6C\uB97C \uBABB \uBD88\uB7EC\uC654\uB2E4");
          if (note) note.textContent = "ZIP \uB3C4\uAD6C\uB97C \uBABB \uBD88\uB7EC\uC654\uB2E4";
          return;
        }
        const zip = new JSZipCtor();
        const names = uniqueNames(live.map((track, index) => stemFileName(track.name, index)));
        let loudest = -Infinity;
        const stems = [];
        for (let index = 0; index < live.length; index++) {
          const track = live[index];
          if (note) note.textContent = `${index + 1}/${live.length}, ${track.name}`;
          status(`\uAD7D\uB294 \uC911 ${index + 1}/${live.length}, ${track.name}`);
          const only = { ...project, tracks: project.tracks.map((item) => ({ ...item, mute: item.id !== track.id, solo: false })) };
          stems.push(await renderProject(only, assets, range.from, range.to, exportOptions.sampleRate, exportOptions.mono ? 1 : 2));
        }
        const gain = exportOptions.normalize ? commonNormalizeGain(stems.map((buffer) => analysePeak(buffer).peak), -1) : 1;
        for (let index = 0; index < stems.length; index++) {
          const rendered = stems[index];
          if (exportOptions.normalize) applyGain(rendered, gain);
          else clampBuffer(rendered);
          loudest = Math.max(loudest, analysePeak(rendered).dbfs);
          zip.file(names[index], toWav(rendered));
        }
        if (note) note.textContent = "\uBB36\uB294 \uC911...";
        const blob = await zip.generateAsync({ type: "blob" });
        download2(blob, `${project.name || "\uD765"}-stems.zip`);
        status(`\uD2B8\uB799 ${live.length}\uAC1C, ${(blob.size / 1048576).toFixed(1)} MB, \uCD5C\uB300 peak ${loudest.toFixed(1)} dBFS`);
        closeExport();
      }
      async function runSectionExport(range, note) {
        const sections = loopSections(range, { from: project.loopStart, to: project.loopEnd });
        if (sections.length < 2) {
          status("\uB8E8\uD504 \uAD6C\uAC04\uC774 \uACE1 \uC804\uCCB4\uB77C \uB098\uB20C \uAC83\uC774 \uC5C6\uB2E4");
          if (note) note.textContent = "\uB8E8\uD504 \uAD6C\uAC04\uC744 \uACE1 \uC548\uCABD\uC73C\uB85C \uC7A1\uC544\uB77C";
          return;
        }
        await Toolbox.ensureScript?.("vendor/jszip.min");
        const JSZipCtor = window.JSZip;
        if (!JSZipCtor) {
          status("ZIP \uB3C4\uAD6C\uB97C \uBABB \uBD88\uB7EC\uC654\uB2E4");
          if (note) note.textContent = "ZIP \uB3C4\uAD6C\uB97C \uBABB \uBD88\uB7EC\uC654\uB2E4";
          return;
        }
        const zip = new JSZipCtor();
        const rendered = [];
        for (let index = 0; index < sections.length; index++) {
          const section = sections[index];
          if (note) note.textContent = `${index + 1}/${sections.length}, ${section.name}`;
          status(`\uAD7D\uB294 \uC911 ${index + 1}/${sections.length}, ${section.name}`);
          rendered.push(await renderProject(project, assets, section.from, section.to, exportOptions.sampleRate, exportOptions.mono ? 1 : 2));
        }
        const gain = exportOptions.normalize ? commonNormalizeGain(rendered.map((buffer) => analysePeak(buffer).peak), -1) : 1;
        for (let index = 0; index < sections.length; index++) {
          const buffer = rendered[index];
          if (exportOptions.normalize) applyGain(buffer, gain);
          else clampBuffer(buffer);
          const chunk = sections[index].name === "loop" ? smplChunk(buffer.sampleRate, 0, beatToSample(sections[index].to - sections[index].from, project.bpm, buffer.sampleRate)) : void 0;
          zip.file(`${project.name || "heung"}-${sections[index].name}.wav`, toWav(buffer, chunk));
        }
        zip.file("\uC77D\uC5B4\uBCF4\uAE30.txt", new Blob([[
          `${project.name || "\uD765"} \uAC8C\uC784 \uB8E8\uD504 \uBB36\uC74C`,
          "",
          `intro \uB294 \uD55C \uBC88, loop \uB294 \uACC4\uC18D, outro \uB294 \uB05D\uB0A0 \uB54C.`,
          `loop \uD30C\uC77C \uC548\uC5D0 \uB8E8\uD504 \uC9C0\uC810(smpl)\uC774 \uB4E4\uC5B4 \uC788\uB2E4. \uB2E8\uC704\uB294 \uCD08\uAC00 \uC544\uB2C8\uB77C \uD45C\uBCF8\uC774\uB2E4.`,
          "",
          "Unity \uB85C \uAC00\uC838\uAC08 \uB54C:",
          "- Compression Format \uC744 PCM \uC774\uB098 ADPCM \uC73C\uB85C \uB450\uC5B4\uB77C. \uAE30\uBCF8\uAC12 Vorbis \uB294 \uB2E4\uC2DC \uC555\uCD95\uD558\uBA74\uC11C \uB8E8\uD504 \uC9C0\uC810\uC744 \uAE68\uB728\uB9B0\uB2E4.",
          "- \uB610\uB294 Load Type \uC744 Decompress On Load \uB85C.",
          "- Preload Audio Data \uB97C \uCF1C\uBA74 \uB8E8\uD504 \uC2DC\uC791\uC774 \uBC00\uB9AC\uC9C0 \uC54A\uB294\uB2E4.",
          "",
          `BPM ${project.bpm}, \uB8E8\uD504 ${(project.loopEnd - project.loopStart).toFixed(2)}\uBC15`
        ].join(String.fromCharCode(10))], { type: "text/plain" }));
        const blob = await zip.generateAsync({ type: "blob" });
        download2(blob, `${project.name || "\uD765"}-sections.zip`);
        status(`${sections.map((section) => section.name).join(", ")} ${sections.length}\uD30C\uC77C, ${(blob.size / 1048576).toFixed(1)} MB`);
        closeExport();
      }
      async function runSeamCheck() {
        const note = $("[data-role=export-note]");
        const from = project.loopStart, to = project.loopEnd;
        if (to - from <= 0) {
          status("\uB8E8\uD504 \uAD6C\uAC04\uC774 \uC5C6\uB2E4");
          if (note) note.textContent = "\uAD6C\uAC04 \uBC18\uBCF5\uC744 \uBA3C\uC800 \uC7A1\uC544\uB77C";
          return;
        }
        if (note) note.textContent = "\uC774\uC74C\uB9E4 \uC7AC\uB294 \uC911...";
        const rendered = await renderProject(project, assets, from, to, exportOptions.sampleRate, 1);
        const boundary = Math.round((to - from) * (60 / project.bpm) * rendered.sampleRate);
        const seam = seamDiscontinuity(rendered, boundary);
        const verdict = seam.dbfs < -60 ? "\uC548 \uB4E4\uB9B0\uB2E4" : seam.dbfs < -20 ? "\uD76C\uBBF8\uD558\uAC8C \uB4E4\uB9B4 \uC218 \uC788\uB2E4" : "\uB531 \uC18C\uB9AC\uAC00 \uB4E4\uB9B0\uB2E4";
        const tail = seam.tailDbfs === -Infinity ? "" : `, \uC798\uB9AC\uB294 \uAF2C\uB9AC ${seam.tailDbfs.toFixed(1)} dBFS ${seam.tailSeconds.toFixed(1)}\uCD08`;
        const text = `\uC774\uC74C\uB9E4 \uCC28\uC774 ${seam.dbfs === -Infinity ? "\uC5C6\uC74C" : `${seam.dbfs.toFixed(1)} dBFS`}, ${verdict}${tail}`;
        if (note) note.textContent = text;
        status(text);
        closeExport();
        const runUp = Math.min(2, Math.max(0.5, (to - from) / 4));
        project.loop = true;
        renderToggles();
        playhead = Math.max(from, to - runUp);
        play();
      }
      async function oggWithLoop(rendered, loop) {
        const encoded = await toOggVorbis(rendered);
        if (!loop || loop.end <= loop.start) return encoded;
        const bytes = new Uint8Array(await encoded.arrayBuffer());
        const result = injectVorbisComments(bytes, { LOOPSTART: String(loop.start), LOOPLENGTH: String(loop.end - loop.start) });
        if (!result.injected) status("OGG \uB85C \uAD6C\uC6E0\uC9C0\uB9CC \uB8E8\uD504 \uC9C0\uC810\uC744 \uBABB \uC801\uC5C8\uB2E4");
        return new Blob([result.bytes.slice().buffer], { type: "audio/ogg" });
      }
      async function runExport() {
        stop();
        const note = $("[data-role=export-note]");
        const marked = markedClips().map((item) => ({ start: item.clip.start, duration: item.clip.duration }));
        const range = exportRange(exportOptions.range, { from: 0, to: projectLength(project) }, { from: project.loopStart, to: project.loopEnd }, marked);
        status("Rendering WAV...");
        if (note) note.textContent = "\uB80C\uB354 \uC911...";
        try {
          if (exportOptions.stems) {
            await runStemExport(range, note);
            return;
          }
          if (exportOptions.sections) {
            await runSectionExport(range, note);
            return;
          }
          const rendered = await renderProject(project, assets, range.from, range.to, exportOptions.sampleRate, exportOptions.mono ? 1 : 2);
          const before = analysePeak(rendered);
          if (exportOptions.normalize) applyGain(rendered, normalizeGain(before.peak, -1));
          const clamped = exportOptions.normalize ? 0 : clampBuffer(rendered);
          const after = analysePeak(rendered);
          const loopChunk = exportOptions.loopPoints ? smplChunk(
            rendered.sampleRate,
            beatToSample(Math.max(0, project.loopStart - range.from), project.bpm, rendered.sampleRate),
            beatToSample(Math.max(0, Math.min(range.to, project.loopEnd) - range.from), project.bpm, rendered.sampleRate)
          ) : void 0;
          const loopFrom = Math.max(0, project.loopStart - range.from);
          const loopTo = Math.max(0, Math.min(range.to, project.loopEnd) - range.from);
          const blob = exportOptions.format === "ogg" ? await oggWithLoop(rendered, exportOptions.loopPoints ? { start: beatToSample(loopFrom, project.bpm, rendered.sampleRate), end: beatToSample(loopTo, project.bpm, rendered.sampleRate) } : null) : toWav(rendered, loopChunk);
          const extension = exportOptions.format === "ogg" ? "ogg" : "wav";
          const suffix = exportOptions.range === "song" ? "" : `-${exportOptions.range}`;
          download2(blob, `${project.name || "\uD765"}${suffix}.${extension}`);
          Toolbox.offerNext?.($("[data-role=status]"), { blob, name: `${project.name}${suffix}.${extension}`, from: "heung" });
          const headroom = `peak ${after.dbfs.toFixed(1)} dBFS`;
          const warn = clamped ? `, \uAE4E\uC778 \uD45C\uBCF8 ${clamped}\uAC1C` : before.clipped && exportOptions.normalize ? `, \uC6D0\uB798 ${before.clipped}\uAC1C\uAC00 \uB118\uCCE4\uB294\uB370 \uB9DE\uCDB0\uC11C \uB0B4\uB838\uB2E4` : "";
          status(`WAV ready, ${(blob.size / 1048576).toFixed(1)} MB, ${headroom}${warn}`);
          closeExport();
        } catch (error) {
          const message = error.message;
          status(`Render failed: ${message}`);
          if (note) note.textContent = `\uC2E4\uD328: ${message}`;
        }
      }
      function setEditorExpanded(next) {
        const editor = $("[data-role=editor]");
        if (next && !editorExpanded) editorReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        editorExpanded = next;
        editor.classList.toggle("is-expanded", next);
        editor.toggleAttribute("role", next);
        editor.toggleAttribute("aria-modal", next);
        if (next) {
          editor.setAttribute("role", "dialog");
          editor.setAttribute("aria-modal", "true");
          editor.tabIndex = -1;
        } else {
          editor.removeAttribute("role");
          editor.removeAttribute("aria-modal");
          editor.removeAttribute("tabindex");
        }
        $("[data-role=backdrop]").classList.toggle("is-open", next);
        renderEditor();
        if (next) editor.focus({ preventScroll: true });
        else editorReturnFocus?.focus({ preventScroll: true });
      }
      function showContextMenu(x, y, items) {
        const menu = $("[data-role=context]");
        menu.innerHTML = items.map(([act, label]) => `<button type="button" role="menuitem" data-context-act="${act}">${label}</button>`).join("");
        menu.hidden = false;
        placeAtPointer(menu, x, y);
        menu.querySelector("button")?.focus({ preventScroll: true });
      }
      function renderAll() {
        const scrollElement = root.querySelector("[data-role=scroll]");
        const arrangerLeft = scrollElement?.scrollLeft || 0;
        const arrangerTop = scrollElement?.scrollTop || 0;
        root.style.setProperty("--hu-beat", `${pxPerBeat}px`);
        root.style.setProperty("--hu-grid", `${Math.max(4, project.snap * pxPerBeat)}px`);
        root.dataset.tool = editTool;
        root.querySelectorAll("[data-tool]").forEach((button) => button.classList.toggle("is-on", button.dataset.tool === editTool));
        $("[data-bind=project-name]").value = project.name;
        $("[data-bind=bpm]").value = String(project.bpm);
        $("[data-bind=meter]").value = String(project.beatsPerBar);
        $("[data-bind=snap]").value = String(project.snap);
        $("[data-bind=swing]").value = String(project.swing);
        root.querySelector("[data-act=loop]")?.classList.toggle("is-on", project.loop);
        renderRuler();
        renderTracks();
        renderSide();
        renderEditor();
        updatePlayhead();
        renderToggles();
        if (scrollElement) {
          scrollElement.scrollLeft = arrangerLeft;
          scrollElement.scrollTop = arrangerTop;
        }
      }
      function renderToggles() {
        root.querySelector("[data-act=metronome]")?.classList.toggle("is-on", metronome);
        root.querySelector("[data-act=count-in]")?.classList.toggle("is-on", countIn);
        root.querySelector("[data-act=loop]")?.classList.toggle("is-on", project.loop);
        const restore = root.querySelector("[data-act=restore-prev]");
        if (restore) restore.hidden = !loadPrevious();
      }
      function renderRuler() {
        const ruler = $("[data-role=ruler]");
        const length = Math.ceil(projectLength(project));
        ruler.style.width = `${172 + trackWidth()}px`;
        let html = '<div class="hu-ruler-head"></div>';
        for (let beat = 0; beat <= length; beat += project.beatsPerBar) html += `<div class="hu-mark" style="left:${172 + beat * pxPerBeat}px">${beat / project.beatsPerBar + 1}</div>`;
        html += `<div class="hu-loop" data-loop style="left:${172 + project.loopStart * pxPerBeat}px;width:${(project.loopEnd - project.loopStart) * pxPerBeat}px"><b class="hu-loop-grip" data-loop-edge="start"></b><b class="hu-loop-grip is-end" data-loop-edge="end"></b></div>`;
        html += project.markers.map((marker) => `<div class="hu-marker" data-marker="${marker.id}" style="left:${172 + marker.beat * pxPerBeat}px" title="${esc(marker.name)}, ${beatText(marker.beat)}. \uB04C\uC5B4\uC11C \uC774\uB3D9, \uC6B0\uD074\uB9AD \uC0AD\uC81C, \uB354\uBE14\uD074\uB9AD \uC774\uB984">\u258E${esc(marker.name)}</div>`).join("");
        ruler.innerHTML = html;
      }
      function audioBody(clip, className = "") {
        const runtime = clip.assetId ? assets.get(clip.assetId) : void 0;
        const buffer = runtime?.buffer;
        if (!buffer) return waveMissing(Boolean(runtime));
        const data = buffer.getChannelData(0);
        const secondsPerBeat = 60 / project.bpm;
        const start = Math.max(0, Math.floor(clip.offset * secondsPerBeat * buffer.sampleRate));
        const end = Math.min(data.length, Math.ceil((clip.offset + clip.duration) * secondsPerBeat * buffer.sampleRate));
        return waveformSvg(waveformPath({ data, start, end }), esc(runtime?.name || clip.name), className);
      }
      function trackClipHtml(track, clip) {
        const selected = marks.has({ trackId: track.id, clipId: clip.id }) || (selection?.type === "clip" || selection?.type === "note") && selection.clipId === clip.id;
        return clipHtml({ track, clip, pxPerBeat, selected, audioBody: () => audioBody(clip), esc });
      }
      function trackAutomationHtml(track, width) {
        const param = autoLanes.get(track.id);
        if (!param) return "";
        return automationHtml({
          trackId: track.id,
          param,
          points: track.automation[param],
          fallback: param === "pan" ? track.pan : param === "reverb" ? track.reverb : track.volume,
          pxPerBeat,
          width,
          projectBeats: Math.max(projectLength(project), 1),
          beatLabel: beatText
        });
      }
      function viewBeats() {
        const scrollEl = root.querySelector("[data-role=scroll]");
        if (!scrollEl || !scrollEl.clientWidth) return { from: 0, to: Number.POSITIVE_INFINITY, margin: 0 };
        const from = Math.max(0, (scrollEl.scrollLeft - 172) / pxPerBeat);
        const to = from + scrollEl.clientWidth / pxPerBeat;
        return { from, to, margin: scrollEl.clientWidth / pxPerBeat };
      }
      let paintedRange = { from: 0, to: Number.POSITIVE_INFINITY };
      function trackRowHtml(track, width, view) {
        return `<div class="hu-track-row${track.folded ? " is-folded" : ""}" data-track-row="${track.id}" style="width:${172 + width}px;--hu-row:${track.folded ? 22 : track.height}px">
        <div class="hu-track-head"><div class="hu-track-title"><span class="hu-track-grip" data-track-grip="${track.id}" title="\uB04C\uC5B4\uC11C \uC21C\uC11C \uBC14\uAFB8\uAE30">\u28FF</span><span class="hu-track-color" style="background:${track.color}"></span><input data-track-name="${track.id}" value="${esc(track.name)}" aria-label="\uD2B8\uB799 \uC774\uB984"></div>
        <div class="hu-track-actions"><button class="hu-mini${track.mute ? " is-on" : ""}" data-track-act="mute" data-track="${track.id}">M</button><button class="hu-mini${track.solo ? " is-on" : ""}" data-track-act="solo" data-track="${track.id}">S</button><button class="hu-mini${track.folded ? " is-on" : ""}" data-track-act="fold" data-track="${track.id}" title="\uC811\uAE30/\uD3BC\uCE58\uAE30">${track.folded ? "\u25B8" : "\u25BE"}</button><button class="hu-mini${autoLanes.has(track.id) ? " is-on" : ""}" data-track-act="auto" data-track="${track.id}" title="\uBCFC\uB968 \uC790\uB3D9\uD654 \uC904 \uBCF4\uC774\uAE30">A</button><button class="hu-mini${armedTrackId === track.id ? " is-on" : ""}" data-track-act="arm" data-track="${track.id}" title="${track.kind === "audio" ? "\uB179\uC74C \uB300\uC0C1\uC73C\uB85C \uC9C0\uC815" : "\uC624\uB514\uC624 \uD2B8\uB799\uB9CC \uB179\uC74C \uB300\uC0C1\uC774 \uB41C\uB2E4"}"${track.kind === "audio" ? "" : " disabled"}>\u25CF</button><button class="hu-mini" data-track-act="delete" data-track="${track.id}" title="\uD2B8\uB799 \uC9C0\uC6B0\uAE30"></button></div>
        <input type="range" min="0" max="1.2" step="0.01" value="${track.volume}" data-track-volume="${track.id}" aria-label="${esc(track.name)} \uBCFC\uB968">${autoLanes.has(track.id) ? automationPickerHtml(track.id, autoLanes.get(track.id)) : ""}<b class="hu-track-resize" data-track-resize="${track.id}" title="\uB04C\uC5B4\uC11C \uC904 \uB192\uC774"></b></div>
        <div class="hu-lane" data-lane="${track.id}" data-kind="${track.kind}" style="width:${width}px">${visibleClips(track.clips, view.from, view.to, view.margin).map((clip) => trackClipHtml(track, clip)).join("")}${track.clips.length ? "" : `<span class="hu-lane-hint">${esc(laneHint(editTool, track.kind))}</span>`}</div>${trackAutomationHtml(track, width)}</div>`;
      }
      const paintedRows = /* @__PURE__ */ new Map();
      function renderTracks() {
        reconcileMarks();
        const view = viewBeats();
        paintedRange = { from: view.from - view.margin, to: view.to + view.margin };
        const tracks = $("[data-role=tracks]");
        const width = trackWidth();
        const wanted = project.tracks.map((track) => ({ id: track.id, html: trackRowHtml(track, width, view) }));
        const sameOrder = tracks.children.length === wanted.length && wanted.every((row, index) => tracks.children[index].dataset.trackRow === row.id);
        if (!sameOrder) {
          tracks.innerHTML = wanted.map((row) => row.html).join("");
          paintedRows.clear();
          for (const row of wanted) paintedRows.set(row.id, row.html);
          return;
        }
        for (let index = 0; index < wanted.length; index++) {
          const row = wanted[index];
          if (paintedRows.get(row.id) === row.html) continue;
          tracks.children[index].outerHTML = row.html;
          paintedRows.set(row.id, row.html);
        }
      }
      const field = (label, input) => `<label class="hu-field"><span>${label}</span>${input}</label>`;
      function renderSide() {
        root.querySelectorAll("[data-side]").forEach((button) => button.classList.toggle("is-on", button.dataset.side === sideMode));
        const side = $("[data-role=side]");
        if (sideMode === "mixer") {
          side.innerHTML = project.tracks.map((track2) => `<section class="hu-section"><h2><span style="color:${track2.color}">\u25CF</span> ${esc(track2.name)}</h2>${field("VOLUME", `<input type="range" min="0" max="1.2" step="0.01" value="${track2.volume}" data-mix="volume" data-track="${track2.id}">`)}${field("PAN", `<input type="range" min="-1" max="1" step="0.01" value="${track2.pan}" data-mix="pan" data-track="${track2.id}">`)}<div class="hu-meter-row"><div class="hu-meter" data-meter="${track2.id}" title="\uC9C0\uAE08 \uB098\uB294 \uC18C\uB9AC. \uD770 \uC904\uC740 \uCD5C\uADFC \uCD5C\uACE0\uCE58"><span></span><i></i><b></b></div><span class="hu-meter-db" data-meter-db="${track2.id}">\u2212\u221E</span></div><button class="hu-mini" data-meter-reset="${track2.id}" title="\uB118\uCE68 \uD45C\uC2DC \uC9C0\uC6B0\uAE30">CLIP RESET</button></section>`).join("") + `<section class="hu-section"><h2>MASTER</h2>${field("VOLUME", `<input type="range" min="0" max="1" step="0.01" value="${project.masterVolume}" data-master="volume">`)}</section>`;
          return;
        }
        const track = selectedTrack();
        const clip = selectedClip();
        if (!track) {
          side.innerHTML = '<div class="hu-empty">\uD2B8\uB799\uC774\uB098 \uD074\uB9BD\uC744 \uC120\uD0DD\uD558\uC138\uC694.</div>';
          return;
        }
        const noteSelection = selection?.type === "note" ? selection : null;
        const chosenNote = noteSelection && clip ? clip.notes.find((note) => note.id === noteSelection.noteId) : void 0;
        const chosenNotes = noteSelection ? markedNotes().map((item) => item.note) : [];
        side.innerHTML = `<section class="hu-section"><h2>PROJECT</h2>${field("\uD0A4", `<select data-project-ins="scaleRoot">${PITCH_NAMES.map((name, index) => `<option value="${index}"${index === (project.scale?.root ?? 0) ? " selected" : ""}>${name}</option>`).join("")}</select>`) + field("\uC74C\uACC4", `<select data-project-ins="scaleId">${SCALES.map((item) => `<option value="${item.id}"${item.id === (project.scale?.id ?? "off") ? " selected" : ""}>${esc(item.name)}</option>`).join("")}</select>`) + field("LOOP START", `<input type="number" min="0" step="${project.snap}" value="${project.loopStart}" data-project-ins="loopStart">`)}${field("LOOP END", `<input type="number" min="${project.snap}" step="${project.snap}" value="${project.loopEnd}" data-project-ins="loopEnd">`)}</section><section class="hu-section"><h2>TRACK, ${track.kind.toUpperCase()}</h2>
        ${field("NAME", `<input value="${esc(track.name)}" data-ins="track-name">`)}${field("COLOR", `<input type="color" value="${track.color}" data-ins="color">`)}
        ${field("VOLUME", `<input type="range" min="0" max="1.2" step="0.01" value="${track.volume}" data-ins="volume">`)}${field("PAN", `<input type="range" min="-1" max="1" step="0.01" value="${track.pan}" data-ins="pan">`)}
        ${track.kind === "midi" ? field("\uC545\uAE30", `<select data-ins="preset"><option value="">\uC9C1\uC811 \uB9DE\uCD94\uAE30</option>${INSTRUMENT_PRESETS.map((item) => `<option value="${item.id}"${item.id === track.presetId ? " selected" : ""}>${esc(item.name)}</option>`).join("")}</select>`) + field("SYNTH", `<select data-ins="instrument">${TRACK_INSTRUMENTS.map((wave) => `<option value="${wave}"${wave === track.instrument ? " selected" : ""}>${wave === "drum" ? "\uB4DC\uB7FC \uD55C \uBC8C" : wave === "sampler" ? "\uB0B4 \uC18C\uB9AC" : wave}</option>`).join("")}</select>`) + (track.instrument === "sampler" ? field("\uC18C\uB9AC", `<select data-ins="sampleAssetId"><option value=""${track.sampleAssetId ? "" : " selected"}>\uC74C\uC6D0\uC744 \uACE0\uB974\uC138\uC694</option>${project.assets.map((asset) => `<option value="${esc(asset.id)}"${asset.id === track.sampleAssetId ? " selected" : ""}>${esc(asset.name)}</option>`).join("")}</select>`) + field("\uBCF8\uB514 \uC74C", `<input type="number" min="0" max="127" value="${track.sampleRootPitch ?? 60}" data-ins="sampleRootPitch" title="\uC774 \uC74C\uC744 \uCC0D\uC73C\uBA74 \uC6D0\uB798 \uC18D\uB3C4\uB85C \uB0A9\uB2C8\uB2E4">`) + (project.assets.length ? "" : `<p class="hu-hint">\uC74C\uC6D0 \uAC00\uC838\uC624\uAE30\uB85C \uC18C\uB9AC\uB97C \uBA3C\uC800 \uB123\uC5B4\uB77C</p>`) : "") + field("\uD754\uB4E4\uAE30 \uBE44\uC728", `<input type="number" min="0.125" max="12" step="0.125" value="${track.fm.ratio}" data-fm="ratio" title="\uC74C\uB192\uC774\uC758 \uBA87 \uBC30\uB85C \uD754\uB4E4\uC9C0">`) + field("\uD754\uB4E4\uAE30 \uC138\uAE30", `<input type="range" min="0" max="1" step="0.01" value="${track.fm.amount}" data-fm="amount" title="0 \uC774\uBA74 \uB054. \uBCA8\uACFC \uC77C\uB809\uD53C\uC544\uB178\uAC00 \uC5EC\uAE30\uC11C \uB098\uC635\uB2C8\uB2E4">`) + field("ATTACK", `<input type="range" min="0" max="1" step="0.005" value="${track.envelope.attack}" data-env="attack" title="\uBD99\uB294 \uC18D\uB3C4">`) + field("DECAY", `<input type="range" min="0" max="1.5" step="0.01" value="${track.envelope.decay}" data-env="decay" title="\uC904\uC5B4\uB4DC\uB294 \uC18D\uB3C4">`) + field("SUSTAIN", `<input type="range" min="0" max="1" step="0.01" value="${track.envelope.sustain}" data-env="sustain" title="\uBC84\uD2F0\uB294 \uD06C\uAE30">`) + field("RELEASE", `<input type="range" min="0.01" max="2" step="0.01" value="${track.envelope.release}" data-env="release" title="\uAF2C\uB9AC \uAE38\uC774">`) + field("CUTOFF", `<input type="range" min="200" max="16000" step="50" value="${track.filter.cutoff}" data-filter="cutoff" title="\uC5B4\uB514\uBD80\uD130 \uC5B4\uB461\uAC8C">`) + field("FILTER ENV", `<input type="range" min="0" max="5" step="0.05" value="${track.filter.envelope}" data-filter="envelope" title="\uCE60 \uB54C \uC5F4\uB9AC\uB294 \uC815\uB3C4">`) + field("DETUNE", `<input type="range" min="0" max="40" step="1" value="${track.detune}" data-detune="1" title="\uB450\uD23C\uD568 (0 = \uD55C \uBAA9\uC18C\uB9AC)">`) : ""}</section>
        <section class="hu-section"><h2>CHANNEL STRIP</h2>${field("LOW EQ", `<input type="range" min="-12" max="12" step="0.5" value="${track.eqLow}" data-ins="eqLow">`)}${field("MID EQ", `<input type="range" min="-12" max="12" step="0.5" value="${track.eqMid}" data-ins="eqMid">`)}${field("HIGH EQ", `<input type="range" min="-12" max="12" step="0.5" value="${track.eqHigh}" data-ins="eqHigh">`)}${field("COMP", `<input type="range" min="0" max="1" step="0.01" value="${track.compressor}" data-ins="compressor">`)}${field("REVERB", `<input type="range" min="0" max="0.8" step="0.01" value="${track.reverb}" data-ins="reverb">`)}</section>
        ${clip ? `<section class="hu-section"><h2>CLIP</h2>${field("NAME", `<input value="${esc(clip.name)}" data-clip-ins="name">`)}${field("START", `<input type="number" min="0" step="${project.snap}" value="${clip.start}" data-clip-ins="start">`)}${field("LENGTH", `<input type="number" min="${project.snap}" step="${project.snap}" value="${clip.duration}" data-clip-ins="duration">`)}${field("GAIN", `<input type="range" min="0" max="2" step="0.01" value="${clip.gain}" data-clip-ins="gain">`)}<div style="display:flex;gap:5px;flex-wrap:wrap"><button class="btn btn-tool" data-act="duplicate">DUPLICATE</button><button class="btn btn-tool" data-act="split">SPLIT @ PLAYHEAD</button><button class="btn btn-tool" data-act="delete-clip">DELETE</button></div></section>` : ""}
        ${chosenNote ? `<section class="hu-section"><h2>MIDI NOTE${chosenNotes.length > 1 ? `S, ${chosenNotes.length}\uAC1C (\uCC28\uC774 \uC801\uC6A9)` : `, ${chosenNote.pitch}`}</h2>${field("PITCH", `<input type="number" min="0" max="127" value="${chosenNote.pitch}" data-note-ins="pitch">`)}${field("START", `<input type="number" min="0" max="${clip?.duration || 1}" step="${project.snap}" value="${chosenNote.beat}" data-note-ins="beat">`)}${field("LENGTH", `<input type="number" min="${project.snap}" step="${project.snap}" value="${chosenNote.duration}" data-note-ins="duration">`)}${field("VELOCITY", `<input type="range" min="0.05" max="1" step="0.01" value="${chosenNote.velocity}" data-note-ins="velocity">`)}</section>` : ""}`;
      }
      function ghostNotesFor(clip) {
        const from = clip.start, to = clip.start + clip.duration;
        const out = [];
        for (const track of project.tracks) {
          for (const other of track.clips) {
            if (other.id === clip.id || other.kind !== "midi" || other.mute) continue;
            if (other.start + other.duration <= from || other.start >= to) continue;
            for (const note of other.notes) {
              const beat = other.start + note.beat - from;
              if (beat + note.duration <= 0 || beat >= clip.duration) continue;
              out.push({ ...note, beat });
              if (out.length >= 600) return out;
            }
          }
        }
        return out;
      }
      function renderEditor() {
        const editor = $("[data-role=editor]");
        const previousPiano = editor.querySelector(".hu-piano");
        if (previousPiano) {
          editorScrollTop = previousPiano.scrollTop;
          editorScrollLeft = previousPiano.scrollLeft;
        }
        const track = selectedTrack();
        const clip = selectedClip();
        editor.classList.toggle("is-expanded", editorExpanded);
        editor.classList.toggle("is-empty", !track || !clip);
        if (!track || !clip) {
          editorExpanded = false;
          editor.classList.remove("is-expanded");
          $("[data-role=backdrop]").classList.remove("is-open");
          editor.innerHTML = `<div class="hu-editor-head">CLIP EDITOR</div><div class="hu-empty">\uD074\uB9BD\uC744 \uC120\uD0DD\uD558\uBA74 \uD3B8\uC9D1\uAE30\uAC00 \uC5F4\uB9BD\uB2C8\uB2E4.<br>\uD074\uB9BD\uC744 \uB354\uBE14\uD074\uB9AD\uD558\uBA74 \uD070 \uC804\uC6A9 \uD3B8\uC9D1 \uCC3D\uC73C\uB85C \uBD05\uB2C8\uB2E4.</div>`;
          return;
        }
        if (clip.kind === "audio") {
          const runtime = clip.assetId ? assets.get(clip.assetId) : void 0;
          editor.innerHTML = `<div class="hu-editor-head"><strong>AUDIO CLIP, ${esc(clip.name)}</strong><span>${runtime ? `${runtime.duration.toFixed(2)}s, ${Math.round((runtime.buffer?.sampleRate || 0) / 1e3)}kHz` : "\uC6D0\uBCF8 \uC74C\uC6D0\uC744 \uCC3E\uC744 \uC218 \uC5C6\uC74C"}</span><span class="hu-spacer"></span><span>\uB354\uBE14\uD074\uB9AD: \uD070 \uD3B8\uC9D1 \uCC3D</span><button class="btn btn-tool" data-act="toggle-editor">${editorExpanded ? "\uC791\uAC8C" : "\uD06C\uAC8C \uC5F4\uAE30"}</button></div><div class="hu-audio-editor"><div class="hu-audio-wave"><i class="hu-audio-zero"></i>${audioBody(clip, "hu-wave-large")}</div><div class="hu-audio-controls">${field("START", `<input type="number" min="0" step="${project.snap}" value="${clip.start}" data-clip-ins="start">`)}${field("LENGTH", `<input type="number" min="${project.snap}" step="${project.snap}" value="${clip.duration}" data-clip-ins="duration">`)}${field("FADE IN", `<input type="number" min="0" step="${project.snap}" value="${clip.fadeIn}" data-clip-ins="fadeIn">`)}${field("FADE OUT", `<input type="number" min="0" step="${project.snap}" value="${clip.fadeOut}" data-clip-ins="fadeOut">`)}</div></div>`;
          return;
        }
        reconcileNotes();
        const drumNow = track.instrument === "drum";
        if (editorClipId !== clip.id || editorDrum !== drumNow) {
          editorClipId = clip.id;
          editorDrum = drumNow;
          editorScrollLeft = 0;
          editorScrollTop = initialScrollTop(clip, drumNow);
          editorLoopStart = 0;
          editorLoopEnd = clip.duration;
          editorRangeStart = null;
          editorRangeEnd = null;
          editorTimePx = pxPerBeat;
          editorRowHeight = PIANO_GEOMETRY.row;
        }
        if (track.instrument === "drum" && gridMode) {
          editor.innerHTML = `<div class="hu-editor-head"><strong>\uACA9\uC790, ${esc(clip.name)}</strong><span>\uCE78\uC744 \uB20C\uB7EC \uCF1C\uACE0 \uB048\uB2E4</span><span class="hu-spacer"></span><button class="btn btn-tool" data-act="grid-off">\uD53C\uC544\uB178\uB864\uB85C</button></div>${buildGridView({ clip, step: project.snap, beatsPerBar: project.beatsPerBar, playheadBeat: playhead - clip.start, esc })}`;
          return;
        }
        const view = buildPianoView({
          clip,
          beatsPerBar: project.beatsPerBar,
          expanded: editorExpanded,
          pxPerBeat: editorExpanded ? editorTimePx : pxPerBeat,
          step: stepMode,
          drum: track.instrument === "drum",
          midi: midiOn,
          midiLabel,
          scale: project.scale,
          ghosts: ghostNotesFor(clip),
          playheadBeat: playhead - clip.start,
          playing: engine.isPlaying(),
          metronome,
          listenMode: editorListenMode,
          loopStartBeat: editorLoopStart,
          loopEndBeat: editorLoopEnd || clip.duration,
          rowHeight: editorRowHeight,
          rangeStartBeat: editorRangeStart,
          rangeEndBeat: editorRangeEnd,
          gridBeat: editorTimePx >= 110 ? project.snap : editorTimePx >= 48 ? 1 : project.beatsPerBar,
          manualScale: editorExpanded,
          overlapMode,
          viewportWidth: window.innerWidth,
          isSelected: (noteId) => noteSel.has({ clipId: clip.id, noteId }) || selection?.type === "note" && selection.noteId === noteId,
          esc
        });
        pianoPxPerBeat = view.pianoPxPerBeat;
        editor.innerHTML = view.html;
        const piano = editor.querySelector(".hu-piano");
        if (piano) {
          piano.scrollTop = editorScrollTop;
          piano.scrollLeft = editorScrollLeft;
          const pin = () => {
            const ruler = piano.querySelector("[data-piano-ruler]");
            const brace = piano.querySelector("[data-editor-loop]");
            if (ruler) ruler.style.top = `${piano.scrollTop}px`;
            if (brace) brace.style.top = `${piano.scrollTop + 18}px`;
          };
          piano.addEventListener("scroll", pin, { passive: true });
          pin();
        }
      }
      function updatePlayhead() {
        $("[data-role=playhead]").style.left = `${172 + playhead * pxPerBeat}px`;
        $("[data-role=time]").textContent = beatText(playhead);
        const clip = selectedClip();
        const pianoHead = root.querySelector("[data-piano-playhead]");
        if (clip && pianoHead) {
          const relative = playhead - clip.start;
          const inside = relative >= 0 && relative <= clip.duration;
          pianoHead.hidden = !inside;
          pianoHead.style.left = `${PIANO_GEOMETRY.keyWidth + Math.max(0, Math.min(clip.duration, relative)) * pianoPxPerBeat}px`;
          const label = root.querySelector("[data-piano-time]");
          if (label) label.textContent = `${Math.floor(Math.max(0, relative) / project.beatsPerBar) + 1}\uB9C8\uB514, ${(Math.max(0, relative) % project.beatsPerBar + 1).toFixed(2)}\uBC15`;
        }
      }
      const meterHold = /* @__PURE__ */ new Map();
      const meterClipped = /* @__PURE__ */ new Set();
      function paintMeters() {
        const levels = engine.levels();
        root.querySelectorAll("[data-meter]").forEach((element) => {
          const id = element.dataset.meter || "";
          const level = levels.get(id);
          const peak = level ? level.peak : 0;
          const rms = level ? level.rms : 0;
          const hold = Math.max(peak, (meterHold.get(id) ?? 0) - 0.02);
          meterHold.set(id, hold);
          if (peak >= 0.99) meterClipped.add(id);
          element.classList.toggle("is-clipped", meterClipped.has(id));
          const bar = element.querySelector("span");
          const tip = element.querySelector("i");
          if (bar) bar.style.width = `${Math.min(100, rms * 140)}%`;
          if (tip) tip.style.left = `${Math.min(99, hold * 100)}%`;
          const label = root.querySelector(`[data-meter-db="${id}"]`);
          if (label) label.textContent = hold > 5e-4 ? `${(20 * Math.log10(hold)).toFixed(1)} dB` : "\u2212\u221E";
        });
      }
      function transportLoop() {
        if (!engine.isPlaying()) {
          paintMeters();
          return;
        }
        paintMeters();
        playhead = engine.currentBeat();
        updatePlayhead();
        const scroll2 = $("[data-role=scroll]");
        const x = 172 + playhead * pxPerBeat;
        if (x > scroll2.scrollLeft + scroll2.clientWidth - 80) scroll2.scrollLeft = x - scroll2.clientWidth * 0.45;
        const piano = root.querySelector("[data-piano]");
        const clip = selectedClip();
        if (editorExpanded && piano && clip) {
          const localX = PIANO_GEOMETRY.keyWidth + (playhead - clip.start) * pianoPxPerBeat;
          if (localX > piano.scrollLeft + piano.clientWidth - 80) piano.scrollLeft = Math.max(0, localX - piano.clientWidth * 0.45);
        }
        raf = requestAnimationFrame(transportLoop);
      }
      let midiAccess = null;
      async function connectMidi() {
        const request = navigator.requestMIDIAccess;
        if (!request) {
          midiLabel = "\uC774 \uBE0C\uB77C\uC6B0\uC800\uB294 MIDI \uB97C \uC9C0\uC6D0 \uC548 \uD55C\uB2E4";
          status(midiLabel);
          renderEditor();
          return;
        }
        try {
          midiAccess = await request.call(navigator);
          const inputs = [...midiAccess?.inputs.values() ?? []];
          midiOn = inputs.length > 0;
          midiLabel = describeInputs(inputs.map((input) => input.name));
          for (const input of inputs) input.onmidimessage = (event) => handleMidi(event.data);
          status(midiOn ? `MIDI, ${midiLabel}` : "\uC5F0\uACB0\uB41C \uAC74\uBC18\uC774 \uC5C6\uB2E4");
          renderEditor();
        } catch (_) {
          midiOn = false;
          midiLabel = "MIDI \uB97C \uBABB \uC5F4\uC5C8\uB2E4 (\uAD8C\uD55C \uD655\uC778)";
          status(midiLabel);
          renderEditor();
        }
      }
      function handleMidi(data) {
        const event = parseMidiMessage(data);
        if (event.kind !== "on") return;
        const track = selectedTrack();
        if (!track) return;
        void engine.preview(track, event.pitch, Math.max(0.05, event.velocity));
        if (!stepMode) return;
        const clip = selectedClip();
        if (!clip || clip.kind !== "midi" || stepBeat >= clip.duration) return;
        const note = { id: studioId("note"), beat: stepBeat, duration: Math.min(project.snap, clip.duration - stepBeat), pitch: event.pitch, velocity: Math.max(0.05, event.velocity) };
        clip.notes.push(note);
        stepAdded.push(note.id);
        noteSel.replace([{ clipId: clip.id, noteId: note.id }]);
        selection = { type: "note", trackId: track.id, clipId: clip.id, noteId: note.id };
        stepBeat = Math.min(clip.duration, stepBeat + project.snap);
        saveSoon("step");
        renderEditor();
        renderTracks();
        renderSide();
      }
      let loopBefore = null;
      function playSelection() {
        const range = selectionRange(markedClips().map((item) => item.clip));
        if (!range) {
          status("\uD074\uB9BD\uC744 \uACE0\uB974\uACE0 \uB20C\uB7EC\uB77C");
          play();
          return;
        }
        loopBefore = { on: project.loop, from: project.loopStart, to: project.loopEnd };
        project.loop = true;
        project.loopStart = range.from;
        project.loopEnd = range.to;
        playhead = range.from;
        updatePlayhead();
        renderRuler();
        renderToggles();
        play();
        status(`\uC120\uD0DD \uAD6C\uAC04 ${beatText(range.from)} \u2192 ${beatText(range.to)} \uBC18\uBCF5`);
      }
      function playEditor(clip) {
        if (editorListenMode === "clip") {
          if (!loopBefore) loopBefore = { on: project.loop, from: project.loopStart, to: project.loopEnd };
          project.loop = true;
          project.loopStart = clip.start + editorLoopStart;
          project.loopEnd = clip.start + editorLoopEnd;
          if (playhead < project.loopStart || playhead >= project.loopEnd) playhead = project.loopStart;
          renderRuler();
          renderToggles();
        } else if (loopBefore) {
          project.loop = loopBefore.on;
          project.loopStart = loopBefore.from;
          project.loopEnd = loopBefore.to;
          loopBefore = null;
          renderRuler();
          renderToggles();
        }
        play();
      }
      function play() {
        engine.setAssets(assets);
        engine.metronome = metronome;
        engine.play(project, playhead);
        root.querySelector("[data-act=play]")?.classList.add("is-on");
        if (raf !== void 0) cancelAnimationFrame(raf);
        transportLoop();
      }
      function stop() {
        engine.stop();
        if (loopBefore) {
          project.loop = loopBefore.on;
          project.loopStart = loopBefore.from;
          project.loopEnd = loopBefore.to;
          loopBefore = null;
          renderRuler();
          renderToggles();
        }
        root.querySelector("[data-act=play]")?.classList.remove("is-on");
        if (raf !== void 0) cancelAnimationFrame(raf);
        raf = void 0;
        meterHold.clear();
        paintMeters();
      }
      engine.onEnded = () => {
        root.querySelector("[data-act=play]")?.classList.remove("is-on");
      };
      async function refreshAssets() {
        const AC = window.AudioContext || window.webkitAudioContext;
        const context = new AC();
        assets = await hydrateAssets(project, context);
        await context.close();
        engine.setAssets(assets);
      }
      async function importAudio(files) {
        const armed = armedTrackId ? findTrack(project, armedTrackId) : void 0;
        const selectedAudioTrack = selectedTrack();
        const audioTrack = armed?.kind === "audio" ? armed : selectedAudioTrack?.kind === "audio" ? selectedAudioTrack : project.tracks.find((track) => track.kind === "audio") || (() => {
          const track = newTrack("audio", project.tracks.length + 1);
          project.tracks.push(track);
          return track;
        })();
        const AC = window.AudioContext || window.webkitAudioContext;
        const context = new AC();
        for (const file of files) {
          try {
            const bytes = await file.arrayBuffer();
            const buffer = await context.decodeAudioData(bytes.slice(0));
            const asset = { id: studioId("asset"), name: file.name, type: file.type || "audio/wav", duration: buffer.duration, buffer };
            await addAsset(new Blob([bytes], { type: asset.type }), asset);
            assets.set(asset.id, asset);
            project.assets.push(asset);
            const duration = buffer.duration / (60 / project.bpm);
            const clip = { id: studioId("clip"), trackId: audioTrack.id, kind: "audio", name: file.name.replace(/\.[^.]+$/, ""), start: snapBeat(playhead, project.snap), duration, offset: 0, assetId: asset.id, notes: [], gain: 1, fadeIn: 0.02 / (60 / project.bpm), fadeOut: 0.02 / (60 / project.bpm), mute: false, locked: false };
            audioTrack.clips.push(clip);
            selection = { type: "clip", trackId: audioTrack.id, clipId: clip.id };
            status(`Imported ${file.name}`);
          } catch (error) {
            status(`Could not decode ${file.name}`);
          }
        }
        await context.close();
        saveSoon();
        renderAll();
      }
      let countInTimer;
      function runCountIn() {
        const bar = project.beatsPerBar;
        const secondsPerBeat = 60 / project.bpm;
        status(`Count-in, ${bar}`);
        engine.metronome = true;
        engine.setAssets(assets);
        engine.play({ ...project, tracks: [], loop: false }, 0);
        return new Promise((resolve) => {
          let left = bar;
          countInTimer = window.setInterval(() => {
            left--;
            if (left > 0) {
              status(`Count-in, ${left}`);
              return;
            }
            window.clearInterval(countInTimer);
            countInTimer = void 0;
            engine.stop();
            engine.metronome = metronome;
            resolve();
          }, secondsPerBeat * 1e3);
        });
      }
      async function startRecording() {
        if (recording) {
          recording.stop();
          return;
        }
        if (countInTimer !== void 0) {
          window.clearInterval(countInTimer);
          countInTimer = void 0;
          engine.stop();
          engine.metronome = metronome;
          status("Count-in cancelled");
          return;
        }
        if (countIn) {
          root.querySelector("[data-act=record]")?.classList.add("is-recording");
          await runCountIn();
        }
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, autoGainControl: false, noiseSuppression: false } });
          recordChunks = [];
          recording = new MediaRecorder(stream);
          recordStart = playhead;
          recording.ondataavailable = (event) => {
            if (event.data.size) recordChunks.push(event.data);
          };
          recording.onstop = () => {
            const blob = new Blob(recordChunks, { type: recording?.mimeType || "audio/webm" });
            stream.getTracks().forEach((track) => track.stop());
            recording = null;
            root.querySelector("[data-act=record]")?.classList.remove("is-recording");
            playhead = recordStart;
            void importAudio([new File([blob], `Recording ${(/* @__PURE__ */ new Date()).toLocaleTimeString()}.webm`, { type: blob.type })]);
          };
          recording.start();
          root.querySelector("[data-act=record]")?.classList.add("is-recording");
          if (!engine.isPlaying()) play();
          status("Recording microphone...");
        } catch (_) {
          status("Microphone permission was not granted");
        }
      }
      const download2 = (blob, name) => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2e3);
      };
      function exportMidiFile() {
        const clip = selectedClip();
        if (!clip || clip.kind !== "midi") {
          status("MIDI \uD074\uB9BD\uC744 \uBA3C\uC800 \uACE8\uB77C\uB77C");
          return;
        }
        const encoded = encodeMidi(clip.notes, project.bpm);
        const bytes = new Uint8Array(encoded.length);
        bytes.set(encoded);
        download2(new Blob([bytes.buffer], { type: "audio/midi" }), `${clip.name || "clip"}.mid`);
        status(`${clip.notes.length}\uAC1C \uC74C MIDI \uB0B4\uBCF4\uB0C4`);
      }
      async function importMidiFile(file) {
        try {
          const data = decodeMidi(new Uint8Array(await file.arrayBuffer()));
          let track = selectedTrack();
          if (!track || track.kind !== "midi") {
            track = newTrack("midi", project.tracks.length + 1);
            project.tracks.push(track);
          }
          const start = Math.max(0, snapBeat(playhead, project.snap));
          const clip = { id: studioId("clip"), trackId: track.id, kind: "midi", name: file.name.replace(/\.midi?$/i, ""), start, duration: Math.max(project.snap, data.duration), offset: 0, notes: data.notes.map((note) => ({ ...note, id: studioId("note") })), gain: 1, fadeIn: 0, fadeOut: 0, mute: false, locked: false };
          track.clips.push(clip);
          project.bpm = data.bpm;
          selection = { type: "clip", trackId: track.id, clipId: clip.id };
          saveSoon("midi-import");
          renderAll();
          status(`${file.name}, ${clip.notes.length}\uAC1C \uC74C \uAC00\uC838\uC634`);
        } catch (error) {
          status(`MIDI \uC5F4\uAE30 \uC2E4\uD328: ${error instanceof Error ? error.message : "\uC54C \uC218 \uC5C6\uC74C"}`);
        }
      }
      function editorRange() {
        if (editorRangeStart === null || editorRangeEnd === null) return null;
        const from = Math.min(editorRangeStart, editorRangeEnd), to = Math.max(editorRangeStart, editorRangeEnd);
        return to > from ? { from, to, span: to - from } : null;
      }
      function runEditorEdit(action) {
        const clip = selectedClip();
        if (!clip || clip.kind !== "midi") return;
        const range = editorRange();
        if (action === "zoom-time-in" || action === "zoom-time-out") {
          editorTimePx = Math.max(24, Math.min(260, editorTimePx * (action.endsWith("in") ? 1.25 : 0.8)));
          renderEditor();
          status(`\uC2DC\uAC04 \uD655\uB300 ${Math.round(editorTimePx)}px/\uBC15`);
          return;
        }
        if (action === "zoom-pitch-in" || action === "zoom-pitch-out") {
          editorRowHeight = Math.max(10, Math.min(32, editorRowHeight + (action.endsWith("in") ? 2 : -2)));
          renderEditor();
          status(`\uC74C\uB192\uC774 \uD589 ${editorRowHeight}px`);
          return;
        }
        if (action === "fit-clip") {
          const piano = root.querySelector("[data-piano]");
          editorTimePx = Math.max(24, Math.min(260, (Math.max(320, piano?.clientWidth || window.innerWidth) - PIANO_GEOMETRY.keyWidth - 24) / Math.max(1, clip.duration)));
          editorScrollLeft = 0;
          renderEditor();
          status("\uD074\uB9BD \uC804\uCCB4 \uBCF4\uAE30");
          return;
        }
        if (action === "fit-selection") {
          const chosen = markedNotes();
          const from = range?.from ?? (chosen.length ? Math.min(...chosen.map((item) => item.note.beat)) : 0);
          const to = range?.to ?? (chosen.length ? Math.max(...chosen.map((item) => item.note.beat + item.note.duration)) : clip.duration);
          const piano = root.querySelector("[data-piano]");
          editorTimePx = Math.max(24, Math.min(260, (Math.max(320, piano?.clientWidth || window.innerWidth) - PIANO_GEOMETRY.keyWidth - 40) / Math.max(project.snap, to - from)));
          editorScrollLeft = Math.max(0, from * editorTimePx - 20);
          renderEditor();
          status("\uC120\uD0DD \uBC94\uC704 \uBCF4\uAE30");
          return;
        }
        if (!range) {
          status("\uC704 \uB208\uAE08\uC790\uB97C \uB04C\uC5B4 \uC2DC\uAC04 \uBC94\uC704\uB97C \uBA3C\uC800 \uACE8\uB77C\uB77C");
          return;
        }
        if (action === "range-loop") {
          editorLoopStart = range.from;
          editorLoopEnd = range.to;
          renderEditor();
          status("\uACE0\uB978 \uC2DC\uAC04 \uBC18\uBCF5");
          return;
        }
        if (action === "range-copy") {
          const notes = clip.notes.filter((note) => note.beat < range.to && note.beat + note.duration > range.from).map((note) => ({ ...note, beat: Math.max(range.from, note.beat) }));
          clipboard = { type: "notes", origin: range.from, notes };
          status(`${notes.length}\uAC1C \uC74C \uBC94\uC704 \uBCF5\uC0AC`);
          return;
        }
        if (action === "range-left" || action === "range-right") {
          const direction = action.endsWith("right") ? 1 : -1;
          const shift = direction * range.span;
          if (range.from + shift < 0 || range.to + shift > clip.duration) {
            status("\uD074\uB9BD \uACBD\uACC4 \uBC16\uC73C\uB85C\uB294 \uC62E\uAE38 \uC218 \uC5C6\uB2E4");
            return;
          }
          for (const note of clip.notes) if (note.beat >= range.from && note.beat < range.to) note.beat += shift;
          editorRangeStart = range.from + shift;
          editorRangeEnd = range.to + shift;
          saveSoon("range-move");
          renderEditor();
          renderTracks();
          status(`\uBC94\uC704 ${direction > 0 ? "\uC624\uB978\uCABD" : "\uC67C\uCABD"} \uC774\uB3D9`);
          return;
        }
        if (action === "range-delete") {
          const before = clip.notes.length;
          clip.notes = clip.notes.filter((note) => note.beat >= range.to || note.beat + note.duration <= range.from);
          saveSoon("range-delete");
          renderEditor();
          renderTracks();
          status(`${before - clip.notes.length}\uAC1C \uC74C \uC0AD\uC81C`);
          return;
        }
        if (action === "time-insert") {
          for (const note of clip.notes) if (note.beat >= range.from) note.beat += range.span;
          clip.duration += range.span;
          editorLoopEnd = Math.min(clip.duration, editorLoopEnd + range.span);
          editorRangeStart = range.from;
          editorRangeEnd = range.to;
          saveSoon("time-insert");
          renderEditor();
          renderTracks();
          status(`${range.span}\uBC15 \uC2DC\uAC04 \uC0BD\uC785`);
          return;
        }
        if (action === "time-delete") {
          const next = [];
          for (const note of clip.notes) {
            const end = note.beat + note.duration;
            if (end <= range.from) next.push(note);
            else if (note.beat >= range.to) next.push({ ...note, beat: note.beat - range.span });
            else if (note.beat < range.from && end > range.to) next.push({ ...note, duration: note.duration - range.span });
            else if (note.beat < range.from) next.push({ ...note, duration: range.from - note.beat });
          }
          clip.notes = next;
          clip.duration = Math.max(project.snap, clip.duration - range.span);
          editorLoopStart = Math.min(editorLoopStart, clip.duration - project.snap);
          editorLoopEnd = Math.min(clip.duration, Math.max(editorLoopStart + project.snap, editorLoopEnd - range.span));
          editorRangeEnd = editorRangeStart = null;
          saveSoon("time-delete");
          renderEditor();
          renderTracks();
          status(`${range.span}\uBC15 \uB2F9\uACA8 \uC0AD\uC81C`);
          return;
        }
        const loopSpan = editorLoopEnd - editorLoopStart;
        if (action === "loop-half") {
          editorLoopEnd = editorLoopStart + Math.max(project.snap, loopSpan / 2);
          renderEditor();
          status("\uB8E8\uD504 \uC808\uBC18");
          return;
        }
        if (action === "loop-double") {
          editorLoopEnd = Math.min(clip.duration, editorLoopStart + loopSpan * 2);
          renderEditor();
          status("\uB8E8\uD504 \uB450 \uBC30");
          return;
        }
        if (action === "loop-duplicate") {
          const copies = clip.notes.filter((note) => note.beat >= editorLoopStart && note.beat < editorLoopEnd).map((note) => ({ ...note, id: studioId("note"), beat: note.beat + loopSpan }));
          clip.notes.push(...copies);
          clip.duration = Math.max(clip.duration, editorLoopEnd + loopSpan);
          editorLoopEnd += loopSpan;
          lastNoteDuration = copies[copies.length - 1]?.duration ?? lastNoteDuration;
          saveSoon("loop-duplicate");
          renderEditor();
          renderTracks();
          status(`\uB8E8\uD504 \uBCF5\uC81C, ${copies.length}\uAC1C \uC74C`);
        }
      }
      root.addEventListener("click", (event) => {
        const raw = event.target;
        const editorEdit = raw.closest("[data-editor-edit]")?.dataset.editorEdit;
        if (editorEdit) {
          event.stopImmediatePropagation();
          runEditorEdit(editorEdit);
          return;
        }
        const gridCell = raw.closest("[data-grid-pitch]");
        if (gridCell && gridDragged) {
          gridDragged = false;
          return;
        }
        if (gridCell) {
          const track = selectedTrack();
          const clip = selectedClip();
          if (track && clip && clip.kind === "midi") {
            const pitch = Number(gridCell.dataset.gridPitch);
            const beat = Number(gridCell.dataset.gridBeat);
            const result = toggleStepNote(clip.notes, pitch, beat, project.snap);
            if (result === "added") void engine.preview(track, pitch);
            saveSoon("grid");
            renderEditor();
            renderTracks();
          }
          return;
        }
        const pianoKey = raw.closest("[data-key-pitch]");
        if (pianoKey) {
          event.stopImmediatePropagation();
          const track = selectedTrack();
          const pitch = Number(pianoKey.dataset.keyPitch);
          if (track && Number.isFinite(pitch)) {
            void engine.preview(track, pitch);
            status(`${pianoKey.textContent?.trim() || "\uAC74\uBC18"} \uC18C\uB9AC \uB4E3\uAE30`);
          }
          return;
        }
        const editorAct = raw.closest("[data-editor-act]")?.dataset.editorAct;
        const editorMode = raw.closest("[data-editor-mode]")?.dataset.editorMode;
        if (editorMode === "clip" || editorMode === "song") {
          event.stopImmediatePropagation();
          const clip = selectedClip();
          if (!clip) return;
          if (engine.isPlaying()) {
            playhead = engine.currentBeat();
            stop();
          }
          editorListenMode = editorMode;
          renderEditor();
          status(editorMode === "clip" ? "\uD074\uB9BD \uBC18\uBCF5 \uB4E3\uAE30" : "\uACE1 \uC804\uCCB4\uC5D0\uC11C \uB4E3\uAE30");
          return;
        }
        if (editorAct) {
          event.stopImmediatePropagation();
          const clip = selectedClip();
          if (!clip) return;
          if (editorAct === "play") {
            if (engine.isPlaying()) {
              playhead = engine.currentBeat();
              stop();
              updatePlayhead();
              renderEditor();
              status("\uC77C\uC2DC\uC815\uC9C0, \uD604\uC7AC \uC704\uCE58 \uC720\uC9C0");
            } else {
              if (editorListenMode === "clip" && (playhead < clip.start + editorLoopStart || playhead >= clip.start + editorLoopEnd)) playhead = clip.start + editorLoopStart;
              playEditor(clip);
              renderEditor();
              status(editorListenMode === "clip" ? `${clip.name} \uBC18\uBCF5 \uC7AC\uC0DD` : "\uACE1 \uC804\uCCB4 \uC7AC\uC0DD");
            }
          } else if (editorAct === "stop") {
            stop();
            playhead = clip.start;
            updatePlayhead();
            renderEditor();
            status(`${clip.name} \uCC98\uC74C\uC73C\uB85C`);
          } else if (editorAct === "back") {
            playhead = clip.start;
            updatePlayhead();
            status(`${clip.name} \uCC98\uC74C\uC73C\uB85C`);
          } else if (editorAct === "metronome") {
            metronome = !metronome;
            engine.metronome = metronome;
            renderToggles();
            renderEditor();
            status(metronome ? "\uBC15\uC790 \uC18C\uB9AC \uCF2C" : "\uBC15\uC790 \uC18C\uB9AC \uB054");
          }
          return;
        }
        const pianoRuler = raw.closest("[data-piano-ruler]");
        if (pianoRuler) {
          event.stopImmediatePropagation();
          if (suppressPianoRulerClick) {
            suppressPianoRulerClick = false;
            return;
          }
          const clip = selectedClip();
          if (!clip) return;
          const beat = Math.max(0, Math.min(clip.duration, (event.clientX - pianoRuler.getBoundingClientRect().left) / pianoPxPerBeat));
          playhead = clip.start + (event.altKey ? beat : snapBeat(beat, project.snap));
          updatePlayhead();
          status(`${Math.floor(beat / project.beatsPerBar) + 1}\uB9C8\uB514\uB85C \uC774\uB3D9`);
        }
      }, true);
      root.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        const handle = event.target.closest("[data-editor-loop-edge]");
        if (!handle) return;
        const clip = selectedClip();
        const piano = handle.closest("[data-piano]");
        if (!clip || !piano) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        const surface = piano.firstElementChild.getBoundingClientRect();
        const originalStart = editorLoopStart, originalEnd = editorLoopEnd;
        const set = (moveEvent) => {
          const raw = (moveEvent.clientX - surface.left - PIANO_GEOMETRY.keyWidth) / pianoPxPerBeat;
          const beat = moveEvent.altKey ? raw : snapBeat(raw, project.snap);
          const minimum = moveEvent.altKey ? 0.01 : project.snap;
          if (handle.dataset.editorLoopEdge === "start") editorLoopStart = Math.max(0, Math.min(editorLoopEnd - minimum, beat));
          else editorLoopEnd = Math.min(clip.duration, Math.max(editorLoopStart + minimum, beat));
          const brace = root.querySelector("[data-editor-loop]");
          if (brace) {
            brace.style.left = `${PIANO_GEOMETRY.keyWidth + editorLoopStart * pianoPxPerBeat}px`;
            brace.style.width = `${Math.max(2, (editorLoopEnd - editorLoopStart) * pianoPxPerBeat)}px`;
          }
        };
        gestures.begin({ capture: handle, pointerId: event.pointerId, move: set, commit: () => {
          if (engine.isPlaying() && editorListenMode === "clip") {
            project.loopStart = clip.start + editorLoopStart;
            project.loopEnd = clip.start + editorLoopEnd;
            engine.updateProject(project);
          }
          renderEditor();
          status(`\uBC18\uBCF5 ${beatText(editorLoopStart)} \u2192 ${beatText(editorLoopEnd)}`);
        }, cancel: () => {
          editorLoopStart = originalStart;
          editorLoopEnd = originalEnd;
          renderEditor();
        } });
      }, true);
      root.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        const ruler = event.target.closest("[data-piano-ruler]");
        if (!ruler) return;
        const clip = selectedClip();
        if (!clip) return;
        const at = (moveEvent) => {
          const raw = (moveEvent.clientX - ruler.getBoundingClientRect().left) / pianoPxPerBeat;
          return Math.max(0, Math.min(clip.duration, moveEvent.altKey ? raw : snapBeat(raw, project.snap)));
        };
        const anchor = at(event);
        let dragged = false;
        const beforeStart = editorRangeStart, beforeEnd = editorRangeEnd;
        gestures.begin({ capture: ruler, pointerId: event.pointerId, move: (moveEvent) => {
          if (Math.abs(moveEvent.clientX - event.clientX) < 4) return;
          dragged = true;
          editorRangeStart = Math.min(anchor, at(moveEvent));
          editorRangeEnd = Math.max(anchor, at(moveEvent));
          let range = root.querySelector("[data-time-range]");
          if (!range) {
            range = document.createElement("div");
            range.className = "hu-time-range";
            range.dataset.timeRange = "";
            ruler.parentElement?.append(range);
          }
          range.style.left = `${PIANO_GEOMETRY.keyWidth + editorRangeStart * pianoPxPerBeat}px`;
          range.style.width = `${(editorRangeEnd - editorRangeStart) * pianoPxPerBeat}px`;
        }, commit: () => {
          if (!dragged) return;
          suppressPianoRulerClick = true;
          setTimeout(() => {
            suppressPianoRulerClick = false;
          }, 0);
          renderEditor();
          status(`\uC2DC\uAC04 \uBC94\uC704 ${beatText(editorRangeStart || 0)} \u2192 ${beatText(editorRangeEnd || 0)}`);
        }, cancel: () => {
          editorRangeStart = beforeStart;
          editorRangeEnd = beforeEnd;
          renderEditor();
        } });
      }, true);
      root.addEventListener("click", (event) => {
        const raw = event.target;
        if (raw.closest("[data-help-act]")) {
          closeHelp();
          return;
        }
        if (raw.closest("[data-act=help]")) {
          openHelp();
          return;
        }
        if (raw.closest("[data-act=guide-close]")) {
          $("[data-role=guide]").hidden = true;
          try {
            localStorage.setItem(GUIDE_KEY, "1");
          } catch (_) {
          }
          return;
        }
        const exportAct = raw.closest("[data-export-act]")?.dataset.exportAct;
        if (exportAct) {
          if (exportAct === "cancel") closeExport();
          else if (exportAct === "seam") void runSeamCheck();
          else void runExport();
          return;
        }
        if (addPianoNote(event)) return;
        const contextAct = raw.closest("[data-context-act]")?.dataset.contextAct;
        if (contextAct) {
          hideContextMenu();
          if (contextAct === "open-editor") setEditorExpanded(true);
          else if (contextAct === "copy") copySelection();
          else if (contextAct === "cut") cutSelection();
          else if (contextAct === "duplicate") root.querySelector("[data-act=duplicate]")?.click();
          else if (contextAct === "duplicate-note" && selection?.type === "note") {
            const noteId = selection.noteId;
            const clip = selectedClip();
            const note = clip?.notes.find((item) => item.id === noteId);
            const track = selectedTrack();
            if (clip && note && track) {
              const copy = { ...note, id: studioId("note"), beat: Math.min(clip.duration - note.duration, snapBeat(note.beat + project.snap, project.snap)) };
              clip.notes.push(copy);
              selection = { type: "note", trackId: track.id, clipId: clip.id, noteId: copy.id };
              saveSoon();
              renderEditor();
              renderTracks();
            }
          } else if (contextAct === "split") root.querySelector("[data-act=split]")?.click();
          else if (contextAct === "rename") {
            const chosen = markedClips();
            if (chosen.length) {
              const next = prompt("\uD074\uB9BD \uC774\uB984", chosen[0].clip.name);
              if (next !== null) {
                const name = next.trim() || chosen[0].clip.name;
                for (const item of chosen) item.clip.name = name;
                saveSoon("clip-name");
                renderAll();
                status(chosen.length > 1 ? `${chosen.length}\uAC1C \uC774\uB984 \u2192 ${name}` : `\uC774\uB984 \u2192 ${name}`);
              }
            }
          } else if (contextAct === "mute") {
            const chosen = markedClips();
            const focus = selectedClip() || chosen[0]?.clip;
            if (chosen.length && focus) {
              const next = !focus.mute;
              for (const item of chosen) item.clip.mute = next;
              engine.updateProject(project);
              saveSoon("clip-mute");
              renderAll();
              status(next ? `${chosen.length}\uAC1C \uC18C\uB9AC \uB054` : `${chosen.length}\uAC1C \uC18C\uB9AC \uCF2C`);
            }
          } else if (contextAct === "lock") {
            const chosen = markedClips();
            const focus = selectedClip() || chosen[0]?.clip;
            if (chosen.length && focus) {
              const next = !focus.locked;
              for (const item of chosen) item.clip.locked = next;
              saveSoon("clip-lock");
              renderAll();
              status(next ? `${chosen.length}\uAC1C \uC7A0\uAE08` : `${chosen.length}\uAC1C \uC7A0\uAE08 \uD480\uAE30`);
            }
          } else if (contextAct === "color") {
            const chosen = markedClips();
            const focus = selectedClip() || chosen[0]?.clip;
            if (chosen.length && focus) {
              const next = nextClipColor(focus.color);
              for (const item of chosen) item.clip.color = next;
              saveSoon("clip-color");
              renderAll();
              status(next ? `\uC0C9 ${next}` : "\uD2B8\uB799 \uC0C9\uC73C\uB85C");
            }
          } else if (contextAct === "delete") deleteSelection();
          return;
        }
        const pickEl = raw.closest("[data-auto-param]");
        if (pickEl) {
          const track = findTrack(project, pickEl.dataset.track || "");
          const pick = pickEl.dataset.autoParam;
          if (track && pick) {
            autoLanes.set(track.id, pick);
            renderTracks();
            status(`${track.name}, ${AUTOMATION_NAMES[pick]} \uC790\uB3D9\uD654`);
          }
          return;
        }
        const meterReset = raw.closest("[data-meter-reset]")?.dataset.meterReset;
        if (meterReset) {
          meterClipped.delete(meterReset);
          paintMeters();
          status("Clip indicator cleared");
          return;
        }
        const noteAct = raw.closest("[data-note-act]")?.dataset.noteAct;
        if (noteAct) {
          applyNoteTool(noteAct);
          return;
        }
        const tool = raw.closest(".btn-tool[data-tool]")?.dataset.tool;
        if (tool) {
          editTool = tool;
          renderAll();
          status(`${tool.toUpperCase()} tool`);
          return;
        }
        const target = raw.closest("[data-act],[data-side],[data-track-act]");
        if (!target) {
          hideContextMenu();
          return;
        }
        if (target.dataset.side) {
          sideMode = target.dataset.side;
          renderSide();
          return;
        }
        const trackAct = target.dataset.trackAct;
        if (trackAct) {
          const track = findTrack(project, target.dataset.track || "");
          if (!track) return;
          if (trackAct === "mute") track.mute = !track.mute;
          else if (trackAct === "solo") track.solo = !track.solo;
          else if (trackAct === "fold") {
            track.folded = !track.folded;
            saveSoon("fold");
            renderTracks();
            status(track.folded ? `${track.name} \uC811\uC74C` : `${track.name} \uD3BC\uCE68`);
            return;
          } else if (trackAct === "auto") {
            if (autoLanes.has(track.id)) autoLanes.delete(track.id);
            else autoLanes.set(track.id, "volume");
            renderTracks();
            status(autoLanes.has(track.id) ? `${track.name} \uC790\uB3D9\uD654 \uC904 \uC5F4\uB9BC` : "\uC790\uB3D9\uD654 \uC904 \uB2EB\uD798");
            return;
          } else if (trackAct === "arm") {
            if (track.kind !== "audio") {
              status("Only audio tracks can be armed");
              return;
            }
            armedTrackId = armedTrackId === track.id ? "" : track.id;
            status(armedTrackId ? `Armed ${track.name}` : "Disarmed");
            renderAll();
            return;
          } else if (trackAct === "delete" && confirm(`Delete ${track.name}?`)) {
            project.tracks = project.tracks.filter((item) => item.id !== track.id);
            selection = null;
          }
          saveSoon();
          renderAll();
          return;
        }
        const act = target.dataset.act;
        if (act === "play") engine.isPlaying() ? stop() : play();
        else if (act === "stop") stop();
        else if (act === "back") {
          stop();
          playhead = 0;
          updatePlayhead();
        } else if (act === "loop") {
          project.loop = !project.loop;
          saveSoon();
          renderAll();
        } else if (act === "tap") {
          const now = Date.now();
          taps = [...taps.filter((time) => now - time < 3e3), now];
          const bpm = tapTempo(taps);
          if (bpm) {
            project.bpm = bpm;
            saveSoon("bpm");
            renderAll();
            status(`BPM ${bpm} (${taps.length}\uBC88)`);
          } else status("\uD55C \uBC88 \uB354 \uB450\uB4DC\uB824\uB77C");
        } else if (act === "play-selection") {
          playSelection();
        } else if (act === "metronome") {
          metronome = !metronome;
          engine.metronome = metronome;
          renderToggles();
          status(metronome ? "Metronome on" : "Metronome off");
        } else if (act === "count-in") {
          countIn = !countIn;
          renderToggles();
          status(countIn ? "Count-in: one bar before recording" : "Count-in off");
        } else if (act === "audio" || act === "midi") {
          const track = newTrack(act, project.tracks.length + 1);
          project.tracks.push(track);
          selection = { type: "track", trackId: track.id };
          saveSoon();
          renderAll();
        } else if (act === "import-audio") $("[data-file=audio]").click();
        else if (act === "import-midi") $("[data-file=midi]").click();
        else if (act === "export-midi") exportMidiFile();
        else if (act === "open") $("[data-file=project]").click();
        else if (act === "new" && confirm("\uC0C8 \uACE1\uC744 \uC2DC\uC791\uD55C\uB2E4. \uC9C0\uAE08 \uACE1\uC740 \uD55C \uCE78 \uB4A4\uB85C \uBC00\uB9AC\uACE0 Ctrl+Z \uB85C \uB3CC\uC544\uC62C \uC218 \uC788\uB2E4. \uACC4\uC18D\uD560\uAE4C.")) {
          stop();
          backupCurrent();
          project = newProject();
          assets.clear();
          selection = { type: "clip", trackId: project.tracks[0].id, clipId: project.tracks[0].clips[0].id };
          playhead = 0;
          saveSoon();
          renderAll();
        } else if (act === "save") {
          void portableProject(project).then((json) => download2(new Blob([json], { type: "application/json" }), `${project.name || "\uD765"}.karmo.json`));
        } else if (act === "export-wav") {
          openExport();
        } else if (act === "zoom-in" || act === "zoom-out") {
          pxPerBeat = Math.max(28, Math.min(180, pxPerBeat * (act === "zoom-in" ? 1.25 : 0.8)));
          renderAll();
        } else if (act === "record") void startRecording();
        else if (act === "duplicate") duplicateSelection();
        else if (act === "copy") copySelection();
        else if (act === "cut") cutSelection();
        else if (act === "paste") pasteClipboard();
        else if (act === "undo") restoreHistory("undo");
        else if (act === "redo") restoreHistory("redo");
        else if (act === "toggle-editor") setEditorExpanded(!editorExpanded);
        else if (act === "split") {
          const clip = selectedClip();
          const track = selectedTrack();
          if (clip && track) {
            const right = splitClip(clip, snapBeat(playhead, project.snap));
            if (right) {
              track.clips.push(right);
              selection = { type: "clip", trackId: track.id, clipId: right.id };
              saveSoon();
              renderAll();
            } else status("Place the playhead inside the selected clip");
          }
        } else if (act === "grid-off") {
          gridMode = false;
          renderEditor();
          status("\uD53C\uC544\uB178\uB864\uB85C \uBC14\uAFC8");
        } else if (act === "grid-on") {
          gridMode = true;
          renderEditor();
          status("\uACA9\uC790\uB85C \uBC14\uAFC8");
        } else if (act === "restore-prev") {
          const previous = loadPrevious();
          if (!previous) {
            status("\uB418\uCC3E\uC744 \uACE1\uC774 \uC5C6\uB2E4");
            return;
          }
          if (!confirm("\uC9C1\uC804 \uACE1\uC73C\uB85C \uB418\uB3CC\uB9B0\uB2E4. \uC9C0\uAE08 \uACE1\uC740 \uB2E4\uC2DC \uD55C \uCE78 \uB4A4\uB85C \uBC00\uB9B0\uB2E4. \uACC4\uC18D\uD560\uAE4C.")) return;
          stop();
          backupCurrent();
          project = previous;
          history.reset(project);
          selection = project.tracks[0] ? { type: "track", trackId: project.tracks[0].id } : null;
          playhead = 0;
          saveSoon();
          renderAll();
          void refreshAssets();
          status(`${project.name || "\uC9C1\uC804 \uACE1"} \uB418\uCC3E\uC74C`);
        } else if (act === "delete-clip") {
          deleteSelection();
        }
      });
      let fieldInput = null;
      let fieldText = "";
      let fieldHistory = new ProjectHistory("", String);
      const isTextField = (element) => element instanceof HTMLInputElement && (element.type === "text" || element.type === "number") && root.contains(element);
      function restoreField(direction) {
        const input = document.activeElement;
        if (!isTextField(input) || input !== fieldInput) return;
        if (input.value !== fieldText) {
          fieldText = input.value;
          fieldHistory.reset(fieldText);
        }
        const result = direction === "undo" ? fieldHistory.undo(fieldText) : fieldHistory.redo(fieldText);
        if (!result.changed) return;
        input.select();
        document.execCommand(result.value ? "insertText" : "delete", false, result.value);
      }
      root.addEventListener("focusout", () => {
        if (document.activeElement !== fieldInput) fieldInput = null;
      });
      root.addEventListener("focusin", (event) => {
        const input = event.target;
        if (!isTextField(input) || input === fieldInput) return;
        fieldInput = input;
        fieldText = input.value;
        fieldHistory = new ProjectHistory(fieldText, String);
      });
      root.addEventListener("input", (event) => {
        if (event.target !== fieldInput || !fieldInput) return;
        fieldText = fieldInput.value;
        fieldHistory.record(fieldText, "typing");
      }, true);
      root.addEventListener("beforeinput", (event) => {
        if (event.inputType !== "historyUndo" && event.inputType !== "historyRedo") return;
        event.preventDefault();
        restoreField(event.inputType === "historyUndo" ? "undo" : "redo");
      }, true);
      root.addEventListener("input", (event) => {
        const input = event.target;
        if (!input.dataset.noteIns) return;
        const target = noteTargets();
        if (!target || target.notes.length < 2) return;
        event.stopImmediatePropagation();
        const anchor = target.notes[0], key = input.dataset.noteIns, value = Number(input.value);
        if (key === "velocity") for (const note of target.notes) note.velocity = Math.max(0.05, Math.min(1, value));
        else {
          const origin = key === "pitch" ? anchor.pitch : key === "beat" ? anchor.beat : anchor.duration;
          const delta = value - origin;
          for (const note of target.notes) {
            if (key === "pitch") note.pitch = Math.max(0, Math.min(127, note.pitch + delta));
            else if (key === "beat") note.beat = Math.max(0, Math.min(target.clip.duration - note.duration, note.beat + delta));
            else note.duration = Math.max(project.snap, Math.min(target.clip.duration - note.beat, note.duration + delta));
          }
        }
        saveSoon(`multi-note:${key}`);
        renderTracks();
        if (event.type === "change") renderAll();
      }, true);
      root.addEventListener("input", (event) => {
        const row = event.target.closest("[data-track-row]");
        if (row) paintedRows.delete(row.dataset.trackRow || "");
      }, true);
      root.addEventListener("input", (event) => {
        const input = event.target;
        if (input.dataset.bind === "project-name") project.name = input.value;
        else if (input.dataset.bind === "bpm") project.bpm = Math.max(30, Math.min(300, Number(input.value) || 120));
        else if (input.dataset.bind === "meter") project.beatsPerBar = Number(input.value);
        else if (input.dataset.bind === "snap") project.snap = Number(input.value);
        else if (input.dataset.bind === "swing") {
          project.swing = Math.max(0, Math.min(0.6, Number(input.value) || 0));
          engine.updateProject(project);
        } else if (input.dataset.projectIns) {
          const key = input.dataset.projectIns;
          if (key === "scaleRoot" || key === "scaleId") {
            const scale = { root: project.scale?.root ?? 0, id: project.scale?.id ?? "off" };
            if (key === "scaleRoot") scale.root = Number(input.value) || 0;
            else scale.id = input.value;
            project.scale = scale;
            saveSoon("scale");
            renderEditor();
            renderSide();
            status(scale.id === "off" ? "\uC74C\uACC4 \uD45C\uC2DC \uB054" : `${PITCH_NAMES[scale.root]} ${SCALES.find((item) => item.id === scale.id)?.name}`);
            return;
          }
          const value = Math.max(0, Number(input.value));
          if (key === "loopStart") project.loopStart = Math.min(value, project.loopEnd - project.snap);
          else project.loopEnd = Math.max(project.loopStart + project.snap, value);
        } else if (input.dataset.trackName) {
          const track = findTrack(project, input.dataset.trackName);
          if (track) track.name = input.value;
        } else if (input.dataset.trackVolume) {
          const track = findTrack(project, input.dataset.trackVolume);
          if (track) track.volume = Number(input.value);
        } else if (input.dataset.mix) {
          const track = findTrack(project, input.dataset.track || "");
          if (track) track[input.dataset.mix] = Number(input.value);
        } else if (input.dataset.master) project.masterVolume = Number(input.value);
        else if (input.dataset.env) {
          const track = selectedTrack();
          if (track) track.envelope[input.dataset.env] = Number(input.value);
          engine.updateProject(project);
        } else if (input.dataset.fm) {
          const track = selectedTrack();
          if (track) {
            track.fm[input.dataset.fm] = Number(input.value);
            track.presetId = "";
          }
        } else if (input.dataset.filter) {
          const track = selectedTrack();
          if (track) track.filter[input.dataset.filter] = Number(input.value);
          engine.updateProject(project);
        } else if (input.dataset.detune) {
          const track = selectedTrack();
          if (track) track.detune = Number(input.value);
          engine.updateProject(project);
        } else if (input.dataset.ins) {
          const track = selectedTrack();
          if (track) {
            const key = input.dataset.ins;
            if (key === "track-name") track.name = input.value;
            else if (key === "color") track.color = input.value;
            else if (key === "preset") {
              const chosen = findPreset(input.value);
              if (chosen) {
                applyPreset(track, chosen);
                track.presetId = chosen.id;
                status(`${chosen.name} \uC18C\uB9AC\uB85C \uBC14\uAFC8`);
              } else track.presetId = "";
            } else if (key === "instrument") {
              track.instrument = input.value;
              track.presetId = "";
            } else if (key === "sampleAssetId") {
              if (input.value) track.sampleAssetId = input.value;
              else delete track.sampleAssetId;
            } else track[key] = Number(input.value);
          }
        } else if (input.dataset.clipIns) {
          const clip = selectedClip();
          if (clip) {
            const key = input.dataset.clipIns;
            if (key === "name") clip.name = input.value;
            else clip[key] = Math.max(key === "start" || key === "fadeIn" || key === "fadeOut" ? 0 : 0.0625, Number(input.value));
          }
        } else if (input.dataset.noteIns && selection?.type === "note") {
          const noteId = selection.noteId;
          const clip = selectedClip();
          const note = clip?.notes.find((item) => item.id === noteId);
          if (note) {
            const key = input.dataset.noteIns;
            const value = Number(input.value);
            if (key === "pitch") note.pitch = Math.max(0, Math.min(127, value));
            else if (key === "beat") note.beat = Math.max(0, Math.min((clip?.duration || 1) - note.duration, value));
            else if (key === "duration") note.duration = Math.max(project.snap, Math.min((clip?.duration || 1) - note.beat, value));
            else note.velocity = Math.max(0.05, Math.min(1, value));
          }
        } else return;
        const historyKey = `input:${input.dataset.bind || input.dataset.projectIns || input.dataset.trackName || input.dataset.trackVolume || input.dataset.mix || input.dataset.master || input.dataset.ins || input.dataset.clipIns || input.dataset.noteIns || "field"}`;
        saveSoon(historyKey);
        if (event.type === "change") renderAll();
      });
      root.addEventListener("change", (event) => {
        const input = event.target;
        if (input.dataset.bind || input.dataset.projectIns || input.dataset.ins || input.dataset.clipIns || input.dataset.noteIns || input.dataset.mix || input.dataset.master || input.dataset.trackName) renderAll();
      });
      const audioInput = $("[data-file=audio]");
      audioInput.onchange = () => {
        if (audioInput.files) void importAudio(Array.from(audioInput.files));
        audioInput.value = "";
      };
      const midiInput = $("[data-file=midi]");
      midiInput.onchange = () => {
        const file = midiInput.files?.[0];
        if (file) void importMidiFile(file);
        midiInput.value = "";
      };
      root.addEventListener("change", (event) => {
        const select = event.target.closest("[data-overlap-mode]");
        if (select) {
          overlapMode = select.value;
          renderEditor();
          status(`\uACB9\uCE5C \uC74C: ${select.selectedOptions[0]?.textContent || select.value}`);
        }
      });
      function paintVelocity() {
        const clip = selectedClip();
        if (!clip) return;
        for (const note of clip.notes) {
          const bar = root.querySelector(`.hu-vel[data-vel="${note.id}"]`);
          if (bar) {
            bar.style.height = `${Math.max(3, Math.round(note.velocity * 50))}px`;
            bar.title = `velocity ${Math.round(note.velocity * 127)}`;
          }
          const element = root.querySelector(`.hu-note[data-note="${note.id}"]`);
          if (element) {
            element.style.height = `${Math.round(7 + note.velocity * 7)}px`;
            element.style.opacity = `${0.5 + note.velocity * 0.5}`;
          }
        }
      }
      root.addEventListener("change", (event) => {
        const field2 = event.target.closest("[data-export]");
        if (!field2) return;
        const key = field2.dataset.export;
        if (key === "range") exportOptions.range = field2.value;
        else if (key === "sampleRate") exportOptions.sampleRate = Number(field2.value);
        else if (key === "mono") exportOptions.mono = field2.value === "1";
        else if (key === "normalize") exportOptions.normalize = field2.checked;
        else if (key === "format") {
          exportOptions.format = field2.value;
          openExport();
          return;
        } else if (key === "stems") exportOptions.stems = field2.checked;
        else if (key === "loopPoints") {
          exportOptions.loopPoints = field2.checked;
          openExport();
          return;
        } else if (key === "sections") {
          exportOptions.sections = field2.checked;
          openExport();
          return;
        }
      });
      root.addEventListener("input", (event) => {
        const input = event.target;
        if (!("noteVelocity" in input.dataset)) return;
        const target = noteTargets();
        if (!target) return;
        setNoteVelocity(target.notes, Number(input.value));
        saveSoon("note-velocity");
        paintVelocity();
      });
      root.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        const bar = event.target.closest(".hu-vel");
        const lane = event.target.closest("[data-velocity]");
        if (!bar || !lane) return;
        const clip = selectedClip();
        const note = clip?.notes.find((item) => item.id === bar.dataset.vel);
        if (!clip || !note) return;
        const rect = lane.getBoundingClientRect();
        const original = note.velocity;
        const set = (clientY) => {
          note.velocity = Math.max(0.05, Math.min(1, (rect.bottom - clientY) / Math.max(1, rect.height)));
          paintVelocity();
        };
        set(event.clientY);
        gestures.begin({
          capture: bar,
          pointerId: event.pointerId,
          move: (moveEvent) => set(moveEvent.clientY),
          commit: () => {
            void engine.preview(selectedTrack() || project.tracks[0], note.pitch, note.velocity);
            saveSoon("note-velocity");
            renderEditor();
          },
          cancel: () => {
            note.velocity = original;
            renderEditor();
          }
        });
      });
      const projectInput = $("[data-file=project]");
      projectInput.onchange = () => {
        const file = projectInput.files?.[0];
        if (!file) {
          projectInput.value = "";
          return;
        }
        if (!confirm(`${file.name} \uC744 \uC5F0\uB2E4. \uC9C0\uAE08 \uACE1\uC740 \uD55C \uCE78 \uB4A4\uB85C \uBC00\uB9B0\uB2E4. \uACC4\uC18D\uD560\uAE4C.`)) {
          projectInput.value = "";
          return;
        }
        void file.text().then(importPortable).then(async (next) => {
          stop();
          backupCurrent();
          project = next;
          history.reset(project);
          await refreshAssets();
          selection = project.tracks[0] ? { type: "track", trackId: project.tracks[0].id } : null;
          playhead = 0;
          saveSoon();
          renderAll();
          status(`${file.name} \uC5F4\uC5C8\uB2E4`);
        }).catch((error) => status(`\uC5F4\uAE30 \uC2E4\uD328: ${error.message}`));
        projectInput.value = "";
      };
      const scroll = $("[data-role=scroll]");
      let scrollPaint;
      scroll.addEventListener("scroll", () => {
        if (scrollPaint !== void 0) return;
        scrollPaint = requestAnimationFrame(() => {
          scrollPaint = void 0;
          const view = viewBeats();
          if (view.from >= paintedRange.from && view.to <= paintedRange.to) return;
          renderTracks();
        });
      });
      scroll.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        hideContextMenu();
        const target = event.target;
        const clipEl = target.closest(".hu-clip");
        const lane = target.closest(".hu-lane");
        if (!clipEl && !lane) return;
        if (clipEl && editTool === "slice") {
          const trackId2 = clipEl.dataset.track || "", clipId2 = clipEl.dataset.clip || "";
          const track2 = findTrack(project, trackId2), clip = findClip(project, trackId2, clipId2);
          if (!track2 || !clip || !lane) return;
          if (clip.locked) {
            status(`${clip.name} \uC7A0\uAE40. \uC790\uB97C \uC218 \uC5C6\uB2E4`);
            return;
          }
          const at = snapBeat((event.clientX - lane.getBoundingClientRect().left) / pxPerBeat, project.snap);
          const right = splitClip(clip, at);
          if (right) {
            track2.clips.push(right);
            selection = { type: "clip", trackId: trackId2, clipId: right.id };
            saveSoon();
            renderAll();
            status(`Split at ${beatText(at)}`);
          } else status("Click inside the clip to split");
          return;
        }
        if (!clipEl && lane) {
          const mode = markMode(event);
          if (editTool !== "select" && mode === "replace") {
            selection = { type: "track", trackId: lane.dataset.lane || "" };
            playhead = snapBeat((event.clientX - lane.getBoundingClientRect().left) / pxPerBeat, project.snap);
            updatePlayhead();
            renderSide();
            return;
          }
          const band = $("[data-role=band]");
          const startX2 = event.clientX, startY2 = event.clientY;
          const before = marks.list();
          let boxed = false;
          const paint = (moveEvent) => {
            const rect = dragRect(startX2, startY2, moveEvent.clientX, moveEvent.clientY);
            boxed = isBoxDrag(rect);
            band.hidden = !boxed;
            if (!boxed) return;
            const surface = scroll.getBoundingClientRect();
            band.style.left = `${rect.left - surface.left + scroll.scrollLeft}px`;
            band.style.top = `${rect.top - surface.top + scroll.scrollTop}px`;
            band.style.width = `${rect.right - rect.left}px`;
            band.style.height = `${rect.bottom - rect.top}px`;
            const hit = [];
            root.querySelectorAll(".hu-clip").forEach((element) => {
              const box = element.getBoundingClientRect();
              if (rectOverlaps(rect, { left: box.left, top: box.top, right: box.right, bottom: box.bottom })) hit.push({ trackId: element.dataset.track || "", clipId: element.dataset.clip || "" });
            });
            marks.replace(mode === "replace" ? hit : [...before, ...hit]);
            const keys = new Set(marks.list().map((ref) => `${ref.trackId} ${ref.clipId}`));
            root.querySelectorAll(".hu-clip").forEach((element) => element.classList.toggle("is-selected", keys.has(`${element.dataset.track} ${element.dataset.clip}`)));
          };
          const finish = (committed) => {
            band.hidden = true;
            if (!boxed) {
              marks.replace(before);
              if (committed) {
                selection = { type: "track", trackId: lane.dataset.lane || "" };
                playhead = snapBeat((startX2 - lane.getBoundingClientRect().left) / pxPerBeat, project.snap);
                updatePlayhead();
                renderSide();
              }
              return;
            }
            if (!committed) {
              marks.replace(before);
              renderTracks();
              return;
            }
            const chosen = marks.list();
            selection = chosen.length ? { type: "clip", trackId: chosen[0].trackId, clipId: chosen[0].clipId } : { type: "track", trackId: lane.dataset.lane || "" };
            renderTracks();
            renderSide();
            renderEditor();
            status(chosen.length ? `${chosen.length} clip${chosen.length > 1 ? "s" : ""} selected` : "Selection cleared");
          };
          gestures.begin({ move: paint, commit: () => finish(true), cancel: () => finish(false) });
          return;
        }
        if (!clipEl) return;
        const trackId = clipEl.dataset.track || "", clipId = clipEl.dataset.clip || "";
        const track = findTrack(project, trackId);
        const source = findClip(project, trackId, clipId);
        if (!source || !track) return;
        const isResize = Boolean(target.closest("[data-resize]"));
        const isClone = event.altKey && !isResize;
        if (source.locked && !isClone) {
          marks.replace([{ trackId, clipId }]);
          selection = { type: "clip", trackId, clipId };
          renderTracks();
          renderSide();
          status(`${source.name} \uC7A0\uAE40. \uC6B0\uD074\uB9AD \uBA54\uB274\uC5D0\uC11C \uD480\uC5B4\uB77C`);
          return;
        }
        reconcileMarks();
        if (!isClone) marks.apply({ trackId, clipId }, markMode(event));
        const elementFor = (refTrackId, refClipId) => root.querySelector(`.hu-clip[data-track="${refTrackId}"][data-clip="${refClipId}"]`);
        const clones = [];
        let movers;
        let anchor;
        if (isClone) {
          const sources = marks.has({ trackId, clipId }) ? markedClips() : [{ track, clip: source }];
          movers = sources.map((item) => {
            const copy = cloneClip(item.clip, item.clip.start);
            item.track.clips.push(copy);
            clones.push({ track: item.track, clip: copy });
            return { track: item.track, clip: copy, el: elementFor(item.track.id, item.clip.id), start: copy.start, duration: copy.duration };
          });
          marks.replace(clones.map((item) => ({ trackId: item.track.id, clipId: item.clip.id })));
          anchor = movers.find((item) => item.track.id === trackId) || movers[0];
          selection = { type: "clip", trackId: anchor.track.id, clipId: anchor.clip.id };
          status(clones.length > 1 ? `Alt-drag, cloned ${clones.length} clips` : "Alt-drag, clone clip");
        } else {
          selection = { type: "clip", trackId, clipId };
          const chosen = isResize ? [{ track, clip: source }] : markedClips().filter((item) => !item.clip.locked);
          movers = chosen.map((item) => ({ track: item.track, clip: item.clip, el: elementFor(item.track.id, item.clip.id), start: item.clip.start, duration: item.clip.duration }));
          anchor = movers.find((item) => item.clip.id === clipId) || movers[0];
        }
        if (!movers.length) return;
        const markedKeys = new Set(marks.list().map((ref) => `${ref.trackId} ${ref.clipId}`));
        root.querySelectorAll(".hu-clip").forEach((element) => element.classList.toggle("is-selected", markedKeys.has(`${element.dataset.track} ${element.dataset.clip}`)));
        renderSide();
        renderEditor();
        if (marks.size > 1 && !isClone) status(`${marks.size} clips selected`);
        const startX = event.clientX, startY = event.clientY;
        let moved = false;
        const discardClone = () => {
          for (const item of clones) item.track.clips = item.track.clips.filter((entry) => entry.id !== item.clip.id);
          if (clones.length) {
            marks.replace([{ trackId, clipId }]);
            selection = { type: "clip", trackId, clipId: source.id };
          }
        };
        let trackShift = 0;
        const laneIndex = (id) => project.tracks.findIndex((item) => item.id === id);
        const highlightTarget = () => {
          root.querySelectorAll(".hu-lane").forEach((element) => element.classList.remove("is-drop"));
          if (!trackShift) return;
          for (const item of movers) {
            const next = project.tracks[laneIndex(item.track.id) + trackShift];
            if (next) root.querySelector(`.hu-lane[data-lane="${next.id}"]`)?.classList.add("is-drop");
          }
        };
        const move = (moveEvent) => {
          const delta = (moveEvent.clientX - startX) / pxPerBeat;
          if (Math.abs(moveEvent.clientX - startX) > 2 || Math.abs(moveEvent.clientY - startY) > 2) moved = true;
          if (isResize) anchor.clip.duration = Math.max(project.snap, snapBeat(anchor.duration + delta, project.snap));
          else {
            const step = snapBeat(anchor.start + delta, project.snap) - anchor.start;
            for (const item of movers) item.clip.start = Math.max(0, item.start + step);
            const under = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY)?.closest(".hu-lane");
            const wanted = under ? laneIndex(under.dataset.lane || "") - laneIndex(anchor.track.id) : 0;
            const ok = wanted !== 0 && movers.every((item) => {
              const next = project.tracks[laneIndex(item.track.id) + wanted];
              return Boolean(next) && next.kind === item.clip.kind;
            });
            const nextShift = ok ? wanted : 0;
            if (nextShift !== trackShift) {
              trackShift = nextShift;
              highlightTarget();
            }
          }
          for (const item of movers) {
            if (!item.el) continue;
            item.el.style.left = `${item.clip.start * pxPerBeat}px`;
            item.el.style.width = `${item.clip.duration * pxPerBeat}px`;
          }
        };
        const applyTrackShift = () => {
          if (!trackShift) return;
          const moves = movers.map((item) => ({ item, target: project.tracks[laneIndex(item.track.id) + trackShift] }));
          if (moves.some((entry) => !entry.target || entry.target.kind !== entry.item.clip.kind)) return;
          for (const entry of moves) {
            entry.item.track.clips = entry.item.track.clips.filter((clip) => clip.id !== entry.item.clip.id);
            entry.item.clip.trackId = entry.target.id;
            entry.target.clips.push(entry.item.clip);
            entry.item.track = entry.target;
          }
          marks.replace(movers.map((item) => ({ trackId: item.track.id, clipId: item.clip.id })));
          selection = { type: "clip", trackId: anchor.track.id, clipId: anchor.clip.id };
          status(movers.length > 1 ? `Moved ${movers.length} clips to another track` : "Moved clip to another track");
        };
        const up = () => {
          root.querySelectorAll(".hu-lane").forEach((element) => element.classList.remove("is-drop"));
          if (!moved) {
            discardClone();
            renderAll();
            return;
          }
          const crossed = trackShift !== 0;
          applyTrackShift();
          saveSoon();
          renderAll();
          if (!crossed && movers.length > 1) status(`Moved ${movers.length} clips`);
        };
        const cancel = () => {
          for (const item of movers) {
            item.clip.start = item.start;
            item.clip.duration = item.duration;
          }
          trackShift = 0;
          root.querySelectorAll(".hu-lane").forEach((element) => element.classList.remove("is-drop"));
          discardClone();
          renderAll();
        };
        if (!gestures.begin({ capture: clipEl, pointerId: event.pointerId, move, commit: up, cancel })) {
          discardClone();
          return;
        }
      });
      $("[data-role=ruler]").addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        const ruler = event.currentTarget;
        const target = event.target;
        if (target.closest(".hu-ruler-head")) return;
        event.preventDefault();
        hideContextMenu();
        const markerEl = target.closest("[data-marker]");
        if (markerEl) {
          const marker = project.markers.find((item) => item.id === markerEl.dataset.marker);
          if (!marker) return;
          const origin = marker.beat;
          let dragged = false;
          const rulerRect = () => ruler.getBoundingClientRect();
          gestures.begin({
            move: (moveEvent) => {
              dragged = true;
              marker.beat = snapBeat((moveEvent.clientX - rulerRect().left - 172) / pxPerBeat, project.snap);
              renderRuler();
            },
            commit: () => {
              if (!dragged) {
                playhead = marker.beat;
                updatePlayhead();
                status(`${marker.name}, ${beatText(marker.beat)}`);
                return;
              }
              project.markers = sortMarkers(project.markers);
              saveSoon("marker");
              renderRuler();
              status(`${marker.name} \u2192 ${beatText(marker.beat)}`);
            },
            cancel: () => {
              marker.beat = origin;
              renderRuler();
            }
          });
          return;
        }
        const beatAt = (clientX) => snapBeat((clientX - ruler.getBoundingClientRect().left - 172) / pxPerBeat, project.snap);
        const edge = target.closest("[data-loop-edge]")?.dataset.loopEdge;
        const inside = Boolean(target.closest("[data-loop]")) && !edge;
        const originStart = project.loopStart, originEnd = project.loopEnd;
        const anchorBeat = beatAt(event.clientX);
        let moved = false;
        const move = (moveEvent) => {
          const beat = beatAt(moveEvent.clientX);
          if (Math.abs(moveEvent.clientX - event.clientX) > 2) moved = true;
          if (edge === "start") project.loopStart = Math.max(0, Math.min(beat, project.loopEnd - project.snap));
          else if (edge === "end") project.loopEnd = Math.max(project.loopStart + project.snap, beat);
          else if (inside) {
            const shift = beat - anchorBeat;
            project.loopStart = Math.max(0, originStart + shift);
            project.loopEnd = project.loopStart + (originEnd - originStart);
          } else if (moved) {
            project.loopStart = Math.min(anchorBeat, beat);
            project.loopEnd = Math.max(anchorBeat + project.snap, Math.max(anchorBeat, beat));
          } else return;
          renderRuler();
          renderSide();
        };
        const up = () => {
          if (!moved && !edge && !inside) {
            playhead = anchorBeat;
            updatePlayhead();
            status(`Playhead ${beatText(playhead)}`);
            return;
          }
          if (!moved) {
            renderRuler();
            return;
          }
          project.loop = true;
          saveSoon("loop-range");
          renderRuler();
          renderSide();
          status(`Loop ${beatText(project.loopStart)} \u2192 ${beatText(project.loopEnd)}`);
        };
        const abort = () => {
          project.loopStart = originStart;
          project.loopEnd = originEnd;
          renderRuler();
          renderSide();
        };
        gestures.begin({ move, commit: up, cancel: abort });
      });
      $("[data-role=ruler]").addEventListener("dblclick", (event) => {
        const target = event.target;
        if (target.closest(".hu-ruler-head")) return;
        event.preventDefault();
        const ruler = $("[data-role=ruler]");
        const markerEl = target.closest("[data-marker]");
        if (markerEl) {
          const marker = project.markers.find((item) => item.id === markerEl.dataset.marker);
          if (!marker) return;
          const next = prompt("\uAD6C\uAC04 \uC774\uB984", marker.name);
          if (next === null) return;
          marker.name = next.trim() || marker.name;
          saveSoon("marker");
          renderRuler();
          status(`\uC774\uB984 \u2192 ${marker.name}`);
          return;
        }
        const beat = snapBeat((event.clientX - ruler.getBoundingClientRect().left - 172) / pxPerBeat, project.snap);
        const name = prompt("\uAD6C\uAC04 \uC774\uB984", `Section ${project.markers.length + 1}`);
        if (name === null) return;
        project.markers = putMarker(project.markers, beat, name.trim() || `Section ${project.markers.length + 1}`);
        saveSoon("marker");
        renderRuler();
        status(`\uAD6C\uAC04 \uCD94\uAC00, ${beatText(beat)}`);
      });
      scroll.addEventListener("click", (event) => {
        if (event.button !== 0 || editTool !== "draw") return;
        const target = event.target;
        if (target.closest(".hu-clip")) return;
        const lane = target.closest(".hu-lane");
        if (!lane || lane.dataset.kind !== "midi") return;
        const track = findTrack(project, lane.dataset.lane || "");
        if (track) createMidiClip(track, (event.clientX - lane.getBoundingClientRect().left) / pxPerBeat);
      });
      scroll.addEventListener("dblclick", (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        const target = event.target;
        const clipElement = target.closest(".hu-clip");
        if (clipElement) {
          const trackId = clipElement.dataset.track || "", clipId = clipElement.dataset.clip || "";
          const clip = findClip(project, trackId, clipId);
          if (clip) {
            selection = { type: "clip", trackId, clipId };
            renderTracks();
            renderSide();
            setEditorExpanded(true);
          }
          return;
        }
        const lane = target.closest(".hu-lane");
        if (!lane || lane.dataset.kind !== "midi") return;
        const track = findTrack(project, lane.dataset.lane || "");
        if (track) createMidiClip(track, (event.clientX - lane.getBoundingClientRect().left) / pxPerBeat, true);
      });
      root.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        const cell = event.target.closest("[data-grid-pitch]");
        if (!cell || cell.getAttribute("aria-pressed") !== "true") return;
        const clip = selectedClip();
        const track = selectedTrack();
        if (!clip || !track) return;
        const note = stepNoteAt(clip.notes, Number(cell.dataset.gridPitch), Number(cell.dataset.gridBeat), project.snap);
        if (!note) return;
        const startY = event.clientY;
        const startVelocity = note.velocity;
        let moved = false;
        gestures.begin({
          capture: cell,
          pointerId: event.pointerId,
          move: (moveEvent) => {
            const delta = (startY - moveEvent.clientY) / 120;
            if (Math.abs(startY - moveEvent.clientY) > 3) moved = true;
            note.velocity = Math.max(0.05, Math.min(1, startVelocity + delta));
            cell.style.setProperty("--hu-grid-level", String(Math.max(0.15, note.velocity).toFixed(2)));
          },
          commit: () => {
            if (!moved) return;
            gridDragged = true;
            saveSoon("grid-velocity");
            renderEditor();
            status(`\uC138\uAE30 ${Math.round(note.velocity * 127)}`);
          },
          cancel: () => {
            note.velocity = startVelocity;
            renderEditor();
          }
        });
      });
      root.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        const handle = event.target.closest("[data-track-resize]");
        if (!handle) return;
        const track = findTrack(project, handle.dataset.trackResize || "");
        if (!track) return;
        event.preventDefault();
        const startY = event.clientY;
        const origin = track.height;
        const row = handle.closest(".hu-track-row");
        gestures.begin({
          capture: handle,
          pointerId: event.pointerId,
          move: (moveEvent) => {
            track.height = clampTrackHeight(origin + (moveEvent.clientY - startY));
            if (row) row.style.setProperty("--hu-row", `${track.height}px`);
          },
          commit: () => {
            saveSoon("track-height");
            renderTracks();
            status(`${track.name} \uC904 \uB192\uC774 ${track.height}px`);
          },
          cancel: () => {
            track.height = origin;
            if (row) row.style.setProperty("--hu-row", `${origin}px`);
          }
        });
      });
      root.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        const grip = event.target.closest("[data-track-grip]");
        if (!grip) return;
        const fromIndex = project.tracks.findIndex((track) => track.id === grip.dataset.trackGrip);
        if (fromIndex < 0) return;
        event.preventDefault();
        const rows = [...root.querySelectorAll(".hu-track-row")];
        const dragged = rows[fromIndex];
        dragged?.classList.add("is-dragging");
        let target = fromIndex;
        const clearMarks = () => rows.forEach((row) => row.classList.remove("is-drop-before", "is-drop-after"));
        const move = (moveEvent) => {
          let next = fromIndex;
          for (let index = 0; index < rows.length; index++) {
            const box = rows[index].getBoundingClientRect();
            if (moveEvent.clientY >= box.top && moveEvent.clientY <= box.bottom) {
              next = moveEvent.clientY < box.top + box.height / 2 ? index : index + (index > fromIndex ? 0 : 1);
              break;
            }
            if (moveEvent.clientY < box.top) {
              next = index;
              break;
            }
            next = rows.length - 1;
          }
          target = Math.max(0, Math.min(project.tracks.length - 1, next));
          clearMarks();
          const marker = rows[Math.min(target, rows.length - 1)];
          if (marker && target !== fromIndex) marker.classList.add(target < fromIndex ? "is-drop-before" : "is-drop-after");
        };
        const finish = (commit) => {
          clearMarks();
          dragged?.classList.remove("is-dragging");
          if (!commit || target === fromIndex) {
            renderTracks();
            return;
          }
          const name = project.tracks[fromIndex].name;
          project.tracks = moveTrack(project.tracks, fromIndex, target);
          engine.updateProject(project);
          saveSoon("track-order");
          renderTracks();
          renderSide();
          status(`${name} \u2192 ${target + 1}\uBC88\uC9F8`);
        };
        gestures.begin({ move, commit: () => finish(true), cancel: () => finish(false) });
      });
      root.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        const target = event.target;
        const lane = target.closest("[data-auto]");
        if (!lane) return;
        const track = findTrack(project, lane.dataset.auto || "");
        if (!track) return;
        const param = lane.dataset.autoKind || "volume";
        event.preventDefault();
        const rect = lane.getBoundingClientRect();
        const valueAt = (clientY) => automationValue((clientY - rect.top) / Math.max(1, rect.height), param);
        const beatAt = (clientX) => snapBeat((clientX - rect.left) / pxPerBeat, project.snap);
        const dot = target.closest("[data-auto-point]");
        let point = track.automation[param].find((item) => item.id === dot?.dataset.autoPoint);
        if (!point) {
          track.automation[param] = putAutomationPoint(track.automation[param], beatAt(event.clientX), valueAt(event.clientY), param);
          point = track.automation[param].find((item) => Math.abs(item.beat - beatAt(event.clientX)) <= 0.05);
          renderTracks();
          if (!point) {
            saveSoon("automation");
            return;
          }
        }
        const held = point;
        const originBeat = held.beat, originValue = held.value;
        const move = (moveEvent) => {
          held.beat = beatAt(moveEvent.clientX);
          held.value = valueAt(moveEvent.clientY);
          track.automation[param] = [...track.automation[param]].sort((a, b) => a.beat - b.beat);
          renderTracks();
        };
        gestures.begin({
          move,
          commit: () => {
            saveSoon("automation");
            engine.updateProject(project);
            status(`${AUTOMATION_NAMES[param]} ${automationText(held.value, param)} @ ${beatText(held.beat)}`);
          },
          cancel: () => {
            held.beat = originBeat;
            held.value = originValue;
            renderTracks();
          }
        });
      });
      root.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        const target = event.target;
        const piano = target.closest("[data-piano]");
        if (!piano || target.closest(".hu-note,.hu-key,.hu-piano-ruler")) return;
        const mode = markMode(event);
        if (editTool !== "select" && mode === "replace") return;
        const clip = selectedClip();
        if (!clip) return;
        const band = piano.querySelector("[data-role=piano-band]");
        if (!band) return;
        const startX = event.clientX, startY = event.clientY;
        reconcileNotes();
        const before = noteSel.list();
        let boxed = false;
        const paint = (moveEvent) => {
          const rect = dragRect(startX, startY, moveEvent.clientX, moveEvent.clientY);
          boxed = isBoxDrag(rect);
          band.hidden = !boxed;
          if (!boxed) return;
          const surface = piano.firstElementChild.getBoundingClientRect();
          band.style.left = `${rect.left - surface.left}px`;
          band.style.top = `${rect.top - surface.top}px`;
          band.style.width = `${rect.right - rect.left}px`;
          band.style.height = `${rect.bottom - rect.top}px`;
          const hit = [];
          piano.querySelectorAll(".hu-note").forEach((element) => {
            const box = element.getBoundingClientRect();
            if (rectOverlaps(rect, { left: box.left, top: box.top, right: box.right, bottom: box.bottom })) hit.push({ clipId: clip.id, noteId: element.dataset.note || "" });
          });
          noteSel.replace(mode === "replace" ? hit : [...before, ...hit]);
          const keys = new Set(noteSel.list().map((ref) => ref.noteId));
          piano.querySelectorAll(".hu-note").forEach((element) => element.classList.toggle("is-selected", keys.has(element.dataset.note || "")));
        };
        const finish = (committed) => {
          band.hidden = true;
          if (!boxed) return;
          if (!committed) {
            noteSel.replace(before);
            renderEditor();
            return;
          }
          const chosen = noteSel.list();
          const track = selectedTrack();
          if (chosen.length && track) selection = { type: "note", trackId: track.id, clipId: clip.id, noteId: chosen[0].noteId };
          renderEditor();
          renderSide();
          status(chosen.length ? `${chosen.length} note${chosen.length > 1 ? "s" : ""} selected` : "Selection cleared");
        };
        gestures.begin({ move: paint, commit: () => finish(true), cancel: () => finish(false) });
      });
      root.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        const target = event.target;
        const noteEl = target.closest(".hu-note");
        const clip = selectedClip();
        const track = selectedTrack();
        if (!noteEl || !clip || !track) return;
        let note = clip.notes.find((item) => item.id === noteEl.dataset.note);
        if (!note) return;
        const cycleKey = `${note.pitch}:${note.beat.toFixed(4)}`;
        const stacked = clip.notes.filter((item) => item.pitch === note.pitch && Math.abs(item.beat - note.beat) < 1e-4);
        if (stacked.length > 1 && overlapCycle.key === cycleKey && Date.now() - overlapCycle.at < 900) {
          overlapCycle.index = (overlapCycle.index + 1) % stacked.length;
          note = stacked[overlapCycle.index];
          status(`\uACB9\uCE5C \uC74C ${overlapCycle.index + 1}/${stacked.length}`);
        } else overlapCycle = { key: cycleKey, index: Math.max(0, stacked.findIndex((item) => item.id === note.id)), at: Date.now() };
        overlapCycle.at = Date.now();
        void engine.preview(track, note.pitch, note.velocity);
        const isResize = Boolean(target.closest("[data-note-resize]"));
        reconcileNotes();
        noteSel.apply({ clipId: clip.id, noteId: note.id }, markMode(event));
        selection = { type: "note", trackId: track.id, clipId: clip.id, noteId: note.id };
        const group = (isResize ? [{ clip, note }] : markedNotes()).map((item) => ({ note: item.note, el: root.querySelector(`.hu-note[data-note="${item.note.id}"]`), beat: item.note.beat, pitch: item.note.pitch, duration: item.note.duration }));
        if (!group.length) return;
        const anchor = group.find((item) => item.note.id === note.id) || group[0];
        const keys = new Set(noteSel.list().map((ref) => ref.noteId));
        root.querySelectorAll(".hu-note").forEach((element) => element.classList.toggle("is-selected", keys.has(element.dataset.note || "")));
        renderSide();
        if (group.length > 1 && !isResize) status(`${group.length} notes selected`);
        const startX = event.clientX, startY = event.clientY;
        const feedback = document.createElement("div");
        feedback.className = "hu-drag-feedback";
        feedback.hidden = true;
        root.append(feedback);
        const move = (moveEvent) => {
          if (isResize) {
            const raw = anchor.duration + (moveEvent.clientX - startX) / pianoPxPerBeat;
            anchor.note.duration = Math.max(moveEvent.altKey ? 0.01 : project.snap, Math.min(clip.duration - anchor.note.beat, moveEvent.altKey ? raw : snapBeat(raw, project.snap)));
          } else {
            const raw = Math.max(0, anchor.beat + (moveEvent.clientX - startX) / pianoPxPerBeat);
            const step = (moveEvent.altKey ? raw : snapBeat(raw, project.snap)) - anchor.beat;
            const rows = Math.round((moveEvent.clientY - startY) / editorRowHeight);
            for (const item of group) {
              item.note.beat = Math.max(0, Math.min(clip.duration - item.note.duration, item.beat + step));
              item.note.pitch = Math.max(PIANO_GEOMETRY.low, Math.min(PIANO_GEOMETRY.high, item.pitch - rows));
            }
          }
          for (const item of group) {
            if (!item.el) continue;
            item.el.style.left = `${PIANO_GEOMETRY.keyWidth + item.note.beat * pianoPxPerBeat}px`;
            item.el.style.top = `${PIANO_GEOMETRY.rulerHeight + (PIANO_GEOMETRY.high - item.note.pitch) * editorRowHeight + 2}px`;
            item.el.style.width = `${item.note.duration * pianoPxPerBeat}px`;
          }
          feedback.hidden = false;
          feedback.style.left = `${moveEvent.clientX + 14}px`;
          feedback.style.top = `${moveEvent.clientY + 14}px`;
          feedback.textContent = isResize ? `\uAE38\uC774 ${anchor.duration.toFixed(2)} \u2192 ${anchor.note.duration.toFixed(2)}\uBC15` : `${noteName(anchor.pitch)} \u2192 ${noteName(anchor.note.pitch)}, ${anchor.note.beat - anchor.beat >= 0 ? "+" : ""}${(anchor.note.beat - anchor.beat).toFixed(2)}\uBC15`;
        };
        gestures.begin({
          capture: noteEl,
          pointerId: event.pointerId,
          move,
          commit: () => {
            feedback.remove();
            lastNoteDuration = anchor.note.duration;
            void engine.preview(track, anchor.note.pitch, anchor.note.velocity);
            saveSoon();
            renderEditor();
            renderTracks();
          },
          cancel: () => {
            feedback.remove();
            for (const item of group) {
              item.note.beat = item.beat;
              item.note.pitch = item.pitch;
              item.note.duration = item.duration;
            }
            renderEditor();
            renderTracks();
          }
        });
      });
      root.addEventListener("contextmenu", (event) => {
        const target = event.target;
        const markerEl = target.closest("[data-marker]");
        if (markerEl) {
          event.preventDefault();
          const gone = project.markers.find((item) => item.id === markerEl.dataset.marker);
          project.markers = project.markers.filter((item) => item.id !== markerEl.dataset.marker);
          saveSoon("marker");
          renderRuler();
          status(gone ? `${gone.name} \uC9C0\uC6C0` : "\uAD6C\uAC04 \uC9C0\uC6C0");
          return;
        }
        const dot = target.closest("[data-auto-point]");
        if (dot) {
          event.preventDefault();
          const track = findTrack(project, dot.dataset.track || "");
          const kind = dot.closest("[data-auto]")?.dataset.autoKind || "volume";
          if (track) {
            track.automation[kind] = track.automation[kind].filter((point) => point.id !== dot.dataset.autoPoint);
            saveSoon("automation");
            engine.updateProject(project);
            renderTracks();
            status("\uC790\uB3D9\uD654 \uC810 \uC0AD\uC81C");
          }
          return;
        }
        const clipEl = target.closest(".hu-clip");
        const noteEl = target.closest(".hu-note");
        const lane = target.closest(".hu-lane");
        if (!clipEl && !noteEl && !lane) return;
        event.preventDefault();
        event.stopPropagation();
        if (noteEl) {
          const clip = selectedClip();
          const track = selectedTrack();
          const note = clip?.notes.find((item) => item.id === noteEl.dataset.note);
          if (clip && track && note) {
            clip.notes = clip.notes.filter((item) => item.id !== note.id);
            selection = { type: "clip", trackId: track.id, clipId: clip.id };
            saveSoon();
            renderEditor();
            renderTracks();
            renderSide();
            status("Right-click, deleted MIDI note");
          }
        } else if (clipEl) {
          const trackId = clipEl.dataset.track || "", clipId = clipEl.dataset.clip || "";
          selection = { type: "clip", trackId, clipId };
          renderSide();
          renderEditor();
          showContextMenu(event.clientX, event.clientY, [["open-editor", "\uD3B8\uC9D1\uAE30 \uC5F4\uAE30"], ["rename", "\uC774\uB984 \uBC14\uAFB8\uAE30"], ["mute", "\uC18C\uB9AC \uB044\uAE30/\uCF1C\uAE30"], ["lock", "\uC7A0\uAE08/\uD480\uAE30"], ["color", "\uC0C9 \uBC14\uAFB8\uAE30"], ["copy", "\uD074\uB9BD \uBCF5\uC0AC"], ["cut", "\uD074\uB9BD \uC798\uB77C\uB0B4\uAE30"], ["duplicate", "\uD074\uB9BD \uBCF5\uC81C"], ["split", "\uC7AC\uC0DD \uD5E4\uB4DC\uC5D0\uC11C \uBD84\uD560"], ["delete", "\uD074\uB9BD \uC0AD\uC81C"]]);
        } else if (lane) {
          selection = { type: "track", trackId: lane.dataset.lane || "" };
          renderSide();
          showContextMenu(event.clientX, event.clientY, [["open-editor", "\uD074\uB9BD\uC744 \uB354\uBE14\uD074\uB9AD\uD574 \uD3B8\uC9D1"]]);
        }
      });
      function deleteSelection() {
        const chosen = selection;
        if (!chosen) return;
        const track = findTrack(project, chosen.trackId);
        if (!track) return;
        if (chosen.type === "note") {
          const doomed = markedNotes();
          const clip = findClip(project, chosen.trackId, chosen.clipId);
          if (clip && doomed.length) {
            const ids = new Set(doomed.map((item) => item.note.id));
            clip.notes = clip.notes.filter((note) => !ids.has(note.id));
            noteSel.clear();
            if (doomed.length > 1) status(`Deleted ${doomed.length} notes`);
          }
          selection = { type: "clip", trackId: chosen.trackId, clipId: chosen.clipId };
          saveSoon();
          renderAll();
          return;
        } else if (chosen.type === "clip") {
          const all = markedClips();
          const doomed = all.filter((item) => !item.clip.locked);
          const kept = all.length - doomed.length;
          for (const item of doomed) item.track.clips = item.track.clips.filter((clip) => clip.id !== item.clip.id);
          marks.clear();
          if (kept) status(doomed.length ? `${doomed.length}\uAC1C \uC0AD\uC81C, \uC7A0\uAE34 ${kept}\uAC1C\uB294 \uB0A8\uAE40` : `\uC7A0\uACA8 \uC788\uC5B4 \uC548 \uC9C0\uC6B4\uB2E4 (${kept}\uAC1C)`);
          else if (doomed.length > 1) status(`Deleted ${doomed.length} clips`);
        }
        selection = { type: "track", trackId: track.id };
        saveSoon();
        renderAll();
      }
      const keydown = (event) => {
        if (!root.isConnected) return;
        if (event.key === "Escape") {
          event.preventDefault();
          if (gestures.cancel()) return;
          hideContextMenu();
          if ($("[data-role=help]").innerHTML) {
            closeHelp();
            return;
          }
          if ($("[data-role=export]").innerHTML) {
            closeExport();
            return;
          }
          if (editorExpanded) {
            setEditorExpanded(false);
            return;
          }
          $("[data-role=backdrop]").classList.remove("is-open");
          return;
        }
        const command = event.ctrlKey || event.metaKey;
        const tag = event.target.tagName;
        const inField = tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA";
        const undoKey = !command ? null : event.key.toLowerCase() === "z" ? event.shiftKey ? "redo" : "undo" : event.key.toLowerCase() === "y" ? "redo" : null;
        if (undoKey && (!inField || root.contains(event.target))) {
          event.preventDefault();
          if (isTextField(event.target)) restoreField(undoKey);
          else restoreHistory(undoKey);
          return;
        }
        if (inField) return;
        if (event.key === "?" || event.shiftKey && event.key === "/") {
          event.preventDefault();
          if ($("[data-role=help]").innerHTML) closeHelp();
          else openHelp();
          return;
        }
        if (editorExpanded && selection?.type === "note") {
          const target = noteTargets();
          const clip = selectedClip();
          const track = selectedTrack();
          if (target && clip && track) {
            const notes = target.notes;
            if (command && event.key.toLowerCase() === "a") {
              event.preventDefault();
              noteSel.replace(clip.notes.map((note) => ({ clipId: clip.id, noteId: note.id })));
              selection = { type: "note", trackId: track.id, clipId: clip.id, noteId: clip.notes[0]?.id || selection.noteId };
              renderEditor();
              renderSide();
              status(`${clip.notes.length}\uAC1C \uC74C \uC804\uCCB4 \uC120\uD0DD`);
              return;
            }
            if (event.key === "Enter") {
              event.preventDefault();
              void engine.preview(track, notes[0].pitch, notes[0].velocity);
              return;
            }
            if (event.key === "Home" || event.key === "End") {
              event.preventDefault();
              const anchor = event.key === "Home" ? 0 : Math.max(0, clip.duration - Math.max(...notes.map((note) => note.duration)));
              const origin = Math.min(...notes.map((note) => note.beat));
              for (const note of notes) note.beat = Math.max(0, Math.min(clip.duration - note.duration, note.beat - origin + anchor));
              saveSoon("note-key");
              renderEditor();
              renderTracks();
              return;
            }
            if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
              event.preventDefault();
              const fine = event.altKey ? 0.01 : project.snap;
              if (event.shiftKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) for (const note of notes) note.duration = Math.max(fine, Math.min(clip.duration - note.beat, note.duration + (event.key === "ArrowRight" ? fine : -fine)));
              else if (event.key === "ArrowLeft" || event.key === "ArrowRight") for (const note of notes) note.beat = Math.max(0, Math.min(clip.duration - note.duration, note.beat + (event.key === "ArrowRight" ? fine : -fine)));
              else transposeNotes(notes, event.key === "ArrowUp" ? 1 : -1, PIANO_GEOMETRY.low, PIANO_GEOMETRY.high);
              saveSoon("note-key");
              renderEditor();
              renderTracks();
              renderSide();
              return;
            }
          }
        }
        if (stepMode && !command && !event.altKey) {
          const clip = selectedClip();
          const track = selectedTrack();
          if (clip && track && clip.kind === "midi") {
            if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
              event.preventDefault();
              stepBeat = Math.max(0, Math.min(clip.duration, stepBeat + (event.key === "ArrowRight" ? project.snap : -project.snap)));
              status(`\uC790\uB9AC ${beatText(clip.start + stepBeat)}`);
              return;
            }
            if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault();
              stepOctave = Math.max(0, Math.min(8, stepOctave + (event.key === "ArrowUp" ? 1 : -1)));
              status(`\uC625\uD0C0\uBE0C ${stepOctave}`);
              return;
            }
            if (event.key === "Backspace") {
              event.preventDefault();
              const last = stepAdded.pop();
              if (last) {
                const gone = clip.notes.find((note) => note.id === last);
                if (gone) stepBeat = gone.beat;
                clip.notes = clip.notes.filter((note) => note.id !== last);
                saveSoon("step");
                renderEditor();
                renderTracks();
                status(`\uB418\uB3CC\uB9BC, \uC790\uB9AC ${beatText(clip.start + stepBeat)}`);
              } else {
                stepBeat = Math.max(0, stepBeat - project.snap);
                status(`\uC790\uB9AC ${beatText(clip.start + stepBeat)}`);
              }
              return;
            }
            const pitch = keyToPitch(event.key, stepOctave, PIANO_GEOMETRY.low, PIANO_GEOMETRY.high);
            if (pitch !== null) {
              event.preventDefault();
              if (stepBeat >= clip.duration) {
                status("\uD074\uB9BD \uB05D\uC774\uB2E4. \uAE38\uC774\uB97C \uB298\uB824\uB77C");
                return;
              }
              const note = { id: studioId("note"), beat: stepBeat, duration: Math.min(project.snap, clip.duration - stepBeat), pitch, velocity: 0.8 };
              clip.notes.push(note);
              stepAdded.push(note.id);
              noteSel.replace([{ clipId: clip.id, noteId: note.id }]);
              selection = { type: "note", trackId: track.id, clipId: clip.id, noteId: note.id };
              void engine.preview(track, pitch);
              stepBeat = Math.min(clip.duration, stepBeat + project.snap);
              saveSoon("step");
              renderEditor();
              renderTracks();
              renderSide();
              return;
            }
          }
        }
        if (!command && event.key.toLowerCase() === "m" && selection?.type === "clip") {
          event.preventDefault();
          const chosen = markedClips();
          const focus = selectedClip() || chosen[0]?.clip;
          if (chosen.length && focus) {
            const next = !focus.mute;
            for (const item of chosen) item.clip.mute = next;
            engine.updateProject(project);
            saveSoon("clip-mute");
            renderAll();
            status(next ? `${chosen.length}\uAC1C \uC18C\uB9AC \uB054` : `${chosen.length}\uAC1C \uC18C\uB9AC \uCF2C`);
          }
          return;
        }
        if (!command && ["p", "e", "c"].includes(event.key.toLowerCase())) {
          editTool = event.key.toLowerCase() === "p" ? "draw" : event.key.toLowerCase() === "e" ? "select" : "slice";
          renderAll();
          status(`${editTool.toUpperCase()} tool`);
          return;
        }
        if (command && event.key.toLowerCase() === "c") {
          event.preventDefault();
          copySelection();
          return;
        }
        if (command && event.key.toLowerCase() === "x") {
          event.preventDefault();
          cutSelection();
          return;
        }
        if (command && event.key.toLowerCase() === "v") {
          event.preventDefault();
          pasteClipboard();
          return;
        }
        if (event.altKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
          event.preventDefault();
          const marker = stepMarker(project.markers, playhead, event.key === "ArrowRight" ? 1 : -1);
          if (!marker) {
            status(event.key === "ArrowRight" ? "\uB4A4\uC5D0 \uAD6C\uAC04\uC774 \uC5C6\uB2E4" : "\uC55E\uC5D0 \uAD6C\uAC04\uC774 \uC5C6\uB2E4");
            return;
          }
          playhead = marker.beat;
          updatePlayhead();
          status(`${marker.name}, ${beatText(marker.beat)}`);
          return;
        }
        if (event.code === "Space") {
          event.preventDefault();
          if (event.shiftKey) {
            engine.isPlaying() ? stop() : playSelection();
            return;
          }
          if (engine.isPlaying()) {
            stop();
            return;
          }
          if (playhead > 0) {
            playhead = 0;
            updatePlayhead();
            status("\uCC98\uC74C\uC73C\uB85C");
            return;
          }
          play();
        } else if (event.key === "Delete" || event.key === "Backspace") {
          event.preventDefault();
          deleteSelection();
        } else if (command && event.key.toLowerCase() === "b") {
          event.preventDefault();
          root.querySelector("[data-act=duplicate]")?.click();
        }
      };
      document.addEventListener("keydown", keydown);
      $("[data-role=backdrop]").addEventListener("click", () => {
        if ($("[data-role=help]").innerHTML) {
          closeHelp();
          return;
        }
        if ($("[data-role=export]").innerHTML) {
          closeExport();
          return;
        }
        setEditorExpanded(false);
      });
      Toolbox.onHandoff?.("heung", (file) => {
        if (file.type.startsWith("audio/")) void importAudio([file]);
        else if (file.type === "application/json") void file.text().then(importPortable).then((next) => {
          backupCurrent();
          project = next;
          history.reset(project);
          return refreshAssets();
        }).then(() => {
          saveSoon();
          renderAll();
        });
      });
      Toolbox.onDispose?.(() => {
        stop();
        engine.dispose();
        if (countInTimer !== void 0) clearInterval(countInTimer);
        document.removeEventListener("keydown", keydown);
        if (saveTimer !== void 0) {
          clearTimeout(saveTimer);
          try {
            saveProject(project);
          } catch (_) {
          }
        }
        clearTimeout(saveNoteTimer);
        if (recording) recording.stop();
      });
      const openedAt = savedAt();
      const openedMessage = openedAt ? `\uC774\uC804 \uC791\uC5C5 \uBCF5\uAD6C, \uB9C8\uC9C0\uB9C9 \uC800\uC7A5 ${new Date(openedAt).toLocaleString()}` : "\uC0D8\uD50C\uB85C \uC2DC\uC791, \uC790\uB3D9 \uC800\uC7A5 \uCF1C\uC9D0";
      engine.onPreviewError = (message) => status(`\uBBF8\uB9AC\uB4E3\uAE30 \uC2E4\uD328: ${message}`);
      const GUIDE_KEY = "karmolab_heung_guide_v1";
      try {
        if (!localStorage.getItem(GUIDE_KEY) && localStorage.getItem("karmolab_karmo_studio_guide_v1")) {
          localStorage.setItem(GUIDE_KEY, "1");
          localStorage.removeItem("karmolab_karmo_studio_guide_v1");
        }
      } catch (_) {
      }
      try {
        if (!localStorage.getItem(GUIDE_KEY)) $("[data-role=guide]").hidden = false;
      } catch (_) {
      }
      renderAll();
      void refreshAssets().then(() => {
        renderAll();
        status(openedMessage);
      });
      Mdd.linePreset("tool_run", { mood: "idle", msg: "\uD765. \uD3B8\uACE1\uBD80\uD130 WAV\uAE4C\uC9C0 \uD55C \uD504\uB85C\uC81D\uD2B8\uC5D0\uC11C." });
    }
  })();
})();
