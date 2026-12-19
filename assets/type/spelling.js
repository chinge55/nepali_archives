// An eleven-letter window predicts one fragment for each Roman keystroke.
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
  function project(x) {
    result.set(bias);
    for (let j = 0; j < input; j++) if (x[j] > 0) add(j, x[j]);
    return result;
  }
  return {bias, result, add, project};
}

export function createSpeller({version, labels, layers}) {
  if (version !== 1 || !Array.isArray(layers) || layers.length !== 3 ||
      !Array.isArray(labels) || labels.length !== 98 || labels[0] !== '' ||
      !labels.every(t => typeof t === 'string' && /^[ऀ-ॿ]{0,4}$/u.test(t))) throw Error('Invalid label set');
  const first = layer(layers[0], 11 * 27, 160, 11);
  const hidden = layer(layers[1], 160, 112);
  const output = layer(layers[2], 112, labels.length);

  function logits(raw, index) {
    // The first input is one-hot, with 0 marking either word boundary.
    first.result.set(first.bias);
    for (let offset = 0; offset < 11; offset++) {
      const j = index + offset - 5;
      const ch = j < 0 || j >= raw.length ? 0 : raw.charCodeAt(j) - 96;
      first.add(offset * 27 + ch, 1);
    }
    return output.project(hidden.project(first.result));
  }

  // Avoid predicting twice when Space follows the last keystroke.
  // Keep one entry in memory only. The engine applies context separately.
  let lastWord, lastBeam;
  return raw => {
    if (typeof raw !== 'string' || !/^[a-z]{3,24}$/.test(raw)) return [];
    if (raw === lastWord) return lastBeam;
    let beam = [{d: '', cost: 0}];
    for (let i = 0; i < raw.length; i++) {
      const scores = logits(raw, i);
      let max = -Infinity;
      for (let k = 0; k < scores.length; k++) max = Math.max(max, scores[k]);
      const next = [];
      let mass = 0;
      for (let k = 0; k < scores.length; k++) {
        const cost = max - scores[k];
        if (cost > 7) continue;
        mass += Math.exp(-cost);
        const part = labels[k];
        for (const b of beam) {
          if (/^[ा-्]/u.test(part) && !/[क-ह]$/u.test(b.d)) continue;
          if (/^[ँंः]/u.test(part) && (!b.d || /[ँंः्]$/u.test(b.d))) continue;
          next.push({d: b.d + part, cost: b.cost + cost});
        }
      }
      next.sort((a, b) => a.cost - b.cost);
      const seen = new Set();
      beam = [];
      for (const x of next) {
        if (seen.has(x.d)) continue;
        seen.add(x.d);
        x.cost += Math.log(mass);
        beam.push(x);
        if (beam.length === 6) break;
      }
    }
    lastWord = raw;
    lastBeam = beam.filter(b => b.d);
    return lastBeam;
  };
}
