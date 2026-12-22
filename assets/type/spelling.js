// Encode each Roman position locally, then decode fragments across the word.
// A fragment may be empty (the h in kh), a matra, or a consonant with a
// leading halant. The training script folds normalization into these layers.
function layer(data, input, size, kernel = 1) {
  const {bias, scale, weights, width} = data;
  const bytes = atob(weights);
  if (width !== kernel || bytes.length !== input * size ||
      bias.length !== size || scale.length !== size || !bias.every(Number.isFinite) ||
      !scale.every(n => Number.isFinite(n) && n > 0)) throw Error('Bad layer dimensions');
  const matrix = new Float32Array(bytes.length);
  for (let i = 0; i < size; i++) {
    for (let j = 0; j < input; j++) {
      const value = bytes.charCodeAt(i * input + j);
      matrix[j * size + i] = (value < 128 ? value : value - 256) * scale[i];
    }
  }
  // Input-major layout skips multiplication for inactive features.
  const result = new Float32Array(size);
  function add(j, value) {
    const offset = j * size;
    for (let i = 0; i < size; i++) result[i] += value * matrix[offset + i];
  }
  function project(x, signed = false) {
    result.set(bias);
    for (let j = 0; j < input; j++) if (signed || x[j] > 0) add(j, x[j]);
    return result;
  }
  return {bias, result, add, project, matrix};
}

// One attention head. Each frame holds the query, key and value for
// one Roman letter. No padding positions enter the browser's softmax.
function createDecoder({layers, relative, previous}) {
  if (layers.length !== 4 || relative.length !== 47 ||
      !relative.every(Number.isFinite)) throw Error('Bad attention weights');
  const memory = layer(layers[0], 160, 64);
  const local = layer(layers[1], 160, 96);
  const context = layer(layers[2], 32, 96);
  const emit = layer(layers[3], 96, 98);
  const embeddings = layer(previous, 96, 99).matrix;
  const values = new Float32Array(32);
  const weights = new Float32Array(24);
  const state = new Float32Array(96);

  function attend(frames, index) {
    const query = frames[index].memory;
    let max = -Infinity;
    for (let j = 0; j < frames.length; j++) {
      const key = frames[j].memory;
      let score = 0;
      for (let k = 0; k < 16; k++) score += query[k] * key[16 + k];
      weights[j] = score / 4 + relative[j - index + 23];
      max = Math.max(max, weights[j]);
    }
    values.fill(0);
    let total = 0;
    for (let j = 0; j < frames.length; j++) {
      const w = Math.exp(weights[j] - max);
      total += w;
      const v = frames[j].memory;
      for (let k = 0; k < 32; k++) values[k] += w * v[32 + k];
    }
    for (let k = 0; k < 32; k++) values[k] /= total;
    const combined = context.project(values, true);
    for (let k = 0; k < 96; k++) combined[k] += frames[index].local[k];
    return combined;
  }

  function encode(x) {
    return {memory: memory.project(x).slice(), local: local.project(x).slice()};
  }

  // Each beam path conditions its next emission on the previous fragment.
  // The residual corrects the local logits without retraining the encoder.
  function decode(frame, combined, prev) {
    for (let k = 0; k < 96; k++) state[k] = combined[k] + embeddings[k * 99 + prev];
    const scores = emit.project(state);
    for (let k = 0; k < scores.length; k++) scores[k] += frame.scores[k];
    return scores;
  }
  return {encode, attend, decode};
}

export function createSpeller({version, labels, layers, decoder}, {attention = true} = {}) {
  if (version !== 1 || !Array.isArray(layers) || layers.length !== 3 ||
      !Array.isArray(labels) || labels.length !== 98 || labels[0] !== '' ||
      !labels.every(t => typeof t === 'string' && /^[ऀ-ॿ]{0,4}$/u.test(t))) throw Error('Invalid label set');
  const first = layer(layers[0], 11 * 27, 160, 11);
  const hidden = layer(layers[1], 160, 112);
  const output = layer(layers[2], 112, labels.length);

  const model = attention && decoder ? createDecoder(decoder) : null;

  function encode(raw, index) {
    // The first input is one-hot, with 0 marking either word boundary.
    first.result.set(first.bias);
    for (let offset = 0; offset < 11; offset++) {
      const j = index + offset - 5;
      const ch = j < 0 || j >= raw.length ? 0 : raw.charCodeAt(j) - 96;
      first.add(offset * 27 + ch, 1);
    }
    const frame = model ? model.encode(first.result) : {};
    frame.scores = output.project(hidden.project(first.result)).slice();
    return frame;
  }

  function emissions(scores) {
    let max = -Infinity;
    for (let k = 0; k < scores.length; k++) max = Math.max(max, scores[k]);
    const options = [];
    let mass = 0;
    for (let k = 0; k < scores.length; k++) {
      const cost = max - scores[k];
      if (cost > 7) continue;
      mass += Math.exp(-cost);
      options.push({k, cost});
    }
    // Normalize separately for each previous label before comparing paths.
    const logMass = Math.log(mass);
    for (const option of options) option.cost += logMass;
    return options;
  }

  // Avoid predicting twice when Space follows the last keystroke.
  // Keep one entry in memory only. The engine applies context separately.
  let lastWord, lastBeam, lastFrames;
  return raw => {
    if (typeof raw !== 'string' || !/^[a-z]{3,24}$/.test(raw)) return [];
    if (raw === lastWord) return lastBeam;
    // Appending letters cannot change local encodings more than five
    // positions to the left. Recompute attention over the entire new word.
    const reuse = lastWord && raw.startsWith(lastWord) ? Math.max(0, lastWord.length - 5) : 0;
    const frames = Array.from(raw, (_, i) => i < reuse ? lastFrames[i] : encode(raw, i));
    let beam = [{d: '', cost: 0, prev: labels.length}];
    for (let i = 0; i < raw.length; i++) {
      const frame = frames[i];
      const combined = model?.attend(frames, i);
      const next = [];
      const cache = new Map();
      for (const b of beam) {
        const prev = model ? b.prev : 0;
        if (!cache.has(prev)) {
          const scores = model ? model.decode(frame, combined, prev) : frame.scores;
          cache.set(prev, emissions(scores));
        }
        for (const {k, cost} of cache.get(prev)) {
          const part = labels[k];
          if (/^[ा-्]/u.test(part) && !/[क-ह]$/u.test(b.d)) continue;
          if (/^[ँंः]/u.test(part) && (!b.d || /[ँंः्]$/u.test(b.d))) continue;
          next.push({d: b.d + part, cost: b.cost + cost, prev: k});
        }
      }
      next.sort((a, b) => a.cost - b.cost);
      const seen = new Set();
      beam = [];
      for (const x of next) {
        // Two paths can spell the same prefix but have different previous
        // fragments. Merge those paths only after the last decoding step.
        const key = model && i + 1 < raw.length ? x.prev + ':' + x.d : x.d;
        if (seen.has(key)) continue;
        seen.add(key);
        beam.push(x);
        if (beam.length === 6) break;
      }
    }
    lastWord = raw;
    lastFrames = frames;
    lastBeam = beam.filter(b => b.d).map(({d, cost}) => ({d, cost}));
    return lastBeam;
  };
}
