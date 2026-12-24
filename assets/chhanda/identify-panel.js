// Identification is opt-in and independent of the selected writing template.
export function attachDetector({metres, ganas, digits, element, select, locate, workerURL}) {
  const panel = document.getElementById('identify-panel');
  const output = document.getElementById('identify-results');
  const status = document.getElementById('identify-status');
  const byId = new Map(metres.map(m => [m.id, m]));
  const confidence = {high:'बलियो', medium:'मध्यम', low:'कम'};
  let worker, timer, previous, running = false;
  const names = new Map(Object.entries(ganas).map(([name, pattern]) => [pattern, name]));
  const weights = p => p.replaceAll('L', 'ल').replaceAll('G', 'ग');
  function showCandidate(c, text) {
    const m = byId.get(c.metre);
    const card = element('div', undefined, 'ch-identification');
    card.dataset.metre = c.metre;
    const heading = element('div', undefined, 'ch-section-top');
    heading.append(element('strong', m.name), element('span', 'आधार ' + confidence[c.confidence], 'ch-caption'));
    // A song fits as it is spoken, so its spoken lines count too.
    const evidence = [digits(c.exact + (c.sung ? c.readings : 0)) + ' / ' + digits(c.total) +
      (c.sung ? ' हरफ यस चालमा मिले' : c.structural ? ' मा गणना वा चाल मिल्यो' : ' मा तौल मिल्यो')];
    if (c.stride > 1) evidence.push(digits(c.stride) + ' हरफ जोडेर एक पाउ');
    if (c.close) evidence.push(digits(c.close) + ' नजिक');
    if (c.readings) evidence.push(c.sung ? 'तीमध्ये ' + digits(c.readings) + ' बोल्दाको उच्चारणमा' : digits(c.readings) + ' वैकल्पिक उच्चारणमा');
    const sample = c.examples[0];
    if (sample.division) evidence.push('नमुना · ' + sample.division.replace(/[0-9]+/g, digits)
      + (m.kind === 'folk' ? ' अक्षर' : ' मात्रा'));
    if (c.wrapped) evidence.push(digits(c.wrapped) + ' जोडी हरफ जोडेर');
    if (sample.final) evidence.push('नमुनामा पदान्त छुट');
    card.append(heading, element('p', evidence.join(' · ')), element('p', m.structure, 'ch-caption'));
    if (m.pauses.length) card.append(element('p', 'यति अभ्यास · ' + m.pauses.map(digits).join(', ') + ' अक्षरपछि', 'ch-caption'));
    if (c.structural) card.append(element('p', 'भित्री लय र उच्चारण पढेर जाँच्नुहोस्। गणना मात्रै निर्णायक हुँदैन।', 'ch-caption'));
    if (c.reading) card.append(element('p', 'सम्भावित पाठ · “' + c.reading.word + '” को अन्तिम अ नबोली। मस्यौदाको उच्चारण फेरिएको छैन।', 'ch-caption'));
    const use = element('button', 'यो छन्दमा जाँच्नुहोस्');
    use.type = 'button';
    use.addEventListener('click', () => select(m.id));
    const example = element('button', text.slice(sample.start,sample.end).trim().replace(/\s+/g, ' '), 'ch-locate');
    example.type = 'button';
    example.title = 'पाठमा हेर्नुहोस्';
    example.addEventListener('click', () => locate(sample.start, sample.end));
    card.append(example);
    if (!sample.pair && m.kind === 'varnika' && sample.target) {
      const groups = sample.pattern.match(/.{1,3}/g);
      const actual = groups.map(g => names.get(g) || weights(g)).join(' · ');
      card.append(element('p', 'पाठको गण · ' + actual + ' · ' + groups.map(weights).join(' '), 'ch-caption'));
    }
    if (c.deviation) {
      const d = c.deviation;
      const message = d.delta > 0 ? 'अक्षर बढी' : d.delta < 0 ? 'अक्षर कम' : 'तौल फरक';
      const detail = element('button', 'सम्भावित विचलन · ' + digits(d.edit) + ' औँ स्थानमा ' + message, 'ch-locate');
      detail.type = 'button';
      detail.addEventListener('click', () => locate(d.start, d.end));
      card.append(detail);
    }
    if (c.stride > 1 || c.wrapped || (m.id === 'arya' && sample.units === 2)) card.append(element('p', 'सम्पादकमा छुट्टाछुट्टै हरफको जाँच हुन्छ।', 'ch-caption'));
    card.append(use);
    return card;
  }
  function display(result, text) {
    const {candidates, stanzas, mixed, uncertain} = result;
    status.textContent = mixed ? 'मिश्रित छन्दको सम्भावना छ। खण्डअनुसार हेर्नुहोस्।'
      : candidates.length ? 'सम्भावित छन्द' : 'छन्द ठम्याउन पर्याप्त आधार पुगेन। थप पाउ वा उच्चारण जाँच्नुहोस्।';
    if (uncertain) status.textContent += ' ' + digits(uncertain) + ' हरफ अस्पष्ट छन्।';
    output.replaceChildren();
    if (stanzas.length > 1) {
      const sections = element('details', undefined, 'ch-stanza-list');
      sections.open = mixed;
      sections.append(element('summary', 'खण्डअनुसार हेर्नुहोस् · ' + digits(stanzas.length)));
      const list = element('div'), detail = element('section');
      for (const s of stanzas) {
        const top = s.candidates[0];
        const button = element('button', digits(s.index + 1) + ' · ' +
          (top ? byId.get(top.metre).name + ' (' + confidence[top.confidence] + ')' : 'अनिश्चित'));
        button.type = 'button';
        button.addEventListener('click', () => {
          detail.replaceChildren(element('p', 'खण्ड ' + digits(s.index + 1), 'ch-caption'));
          if (top) detail.append(showCandidate(top, text));
          else detail.append(element('p', 'यस खण्डको लय अनिश्चित छ।'));
          locate(...s.range);
        });
        list.append(button);
      }
      sections.append(list, detail);
      output.append(sections);
    }
    if (!candidates.length) return;
    if (mixed) output.append(element('p', 'समग्र पाठमा धेरै भेटिएको ढाँचा', 'ch-caption'));
    output.append(showCandidate(candidates[0], text));
    if (candidates.length > 1) {
      const alternatives = element('details');
      alternatives.append(element('summary','अन्य सम्भावना · ' +
        candidates.slice(1).map(c => byId.get(c.metre).name).join(', ')));
      for (const c of candidates.slice(1)) alternatives.append(showCandidate(c, text));
      output.append(alternatives);
    }
    output.append(element('p', 'आधारले ढाँचा र दोहोरिएको लय जनाउँछ। छन्द छान्दा मूल हरफ र उच्चारण जस्ताको तस्तै रहन्छन्।', 'ch-caption'));
  }
  function stop() {
    clearTimeout(timer);
    worker?.terminate();
    worker = null;
    running = false;
    previous = null;
  }
  function failure() {
    stop();
    status.textContent = 'छन्द पहिचान खुल्न सकेन। बन्द गरेर फेरि खोल्नुहोस्।';
  }
  function update({text, overrides, finalFlexible}) {
    if (!panel.open) return;
    const key = JSON.stringify([text, overrides, finalFlexible]);
    if (key === previous) return;
    if (running) stop();
    clearTimeout(timer);
    previous = key;
    output.replaceChildren();
    if (!text.trim()) {
      status.textContent = 'माथि कविता लेख्नुहोस् वा टाँस्नुहोस्। पूरा श्लोकबाट लय चिन्न सजिलो हुन्छ।';
      return;
    }
    status.textContent = 'छन्द खोजिँदैछ…';
    timer = setTimeout(() => {
      try {
        const fresh = !worker;
        worker ||= new Worker(workerURL, {type:'module'});
        const active = worker;
        running = true;
        active.onerror = event => {
          event.preventDefault();
          if (active === worker) failure();
        };
        active.onmessage = ({data}) => {
          if (worker !== active || key !== previous) return;
          running = false;
          if (data.failed) failure();
          else display(data, text);
        };
        active.postMessage({text, options:{overrides, finalFlexible}, metres:fresh ? metres : undefined});
      } catch { failure(); }
    }, 120);
  }
  panel.addEventListener('toggle', () => { if (!panel.open) stop(); });
  return update;
}
