// Shows what the detector heard: one sentence and one way on; how it was recognised opens on request.
export function showIdentification({ metres, ganas, digits, element, sounds, current, select, locate, status, output }, result, text) {
  const byId = new Map(metres.map(m => [m.id, m]));
  const confidence = { high: 'बलियो', medium: 'मध्यम', low: 'कम' };
  const names = new Map(Object.entries(ganas).map(([name, pattern]) => [pattern, name]));
  const signs = p => p.replaceAll('L', '।').replaceAll('G', 'ऽ');
  const button = (label, press, className) => {
    const node = element('button', label, className); node.type = 'button'; node.addEventListener('click', press); return node;
  };
  const write = metre => button(`${metre.name}मा लेख्ने`, () => select(metre));
  function evidence(c) {
    const m = byId.get(c.metre), card = element('div', undefined, 'ch-identification'), sample = c.examples[0];
    card.dataset.metre = c.metre;
    const heading = element('p'); heading.append(element('b', m.name), ` (आधार ${confidence[c.confidence]})`);
    // A song fits as it is spoken, so its spoken lines count too.
    const facts = [digits(c.exact + (c.sung ? c.readings : 0)) + ' / ' + digits(c.total) +
      (c.sung ? ' हरफ यस चालमा मिले' : c.structural ? ' मा गणना वा चाल मिल्यो' : ' मा तौल मिल्यो')];
    if (c.stride > 1) facts.push(digits(c.stride) + ' हरफ जोडेर एक पाउ');
    if (c.close) facts.push(digits(c.close) + ' नजिक');
    if (c.readings) facts.push(c.sung ? 'तीमध्ये ' + digits(c.readings) + ' बोल्दाको उच्चारणमा' : digits(c.readings) + ' वैकल्पिक उच्चारणमा');
    if (sample.division) facts.push('नमुना ' + sample.division.replace(/[0-9]+/g, digits) + (m.kind === 'folk' ? ' अक्षर' : ' मात्रा'));
    if (c.wrapped) facts.push(digits(c.wrapped) + ' जोडी हरफ जोडेर');
    if (sample.final) facts.push('नमुनामा पदान्त छुट');
    card.append(heading, element('p', facts.join(', ') + '।'));
    if (c.structural) card.append(element('p', 'गणना मात्रै निर्णायक हुँदैन; लय पढेर जाँच्नुहोस्।', 'ch-quiet'));
    if (c.reading) card.append(element('p', '“' + c.reading.word + '” को अन्तिम अ नबोली पढ्दा मिल्छ। मस्यौदाको उच्चारण फेरिएको छैन।', 'ch-quiet'));
    const example = button(text.slice(sample.start, sample.end).trim().replace(/\s+/g, ' '), () => locate(sample.start, sample.end), 'ch-locate');
    example.title = 'पाठमा हेर्नुहोस्';
    card.append(example);
    if (!sample.pair && m.kind === 'varnika' && sample.target) {
      const groups = sample.pattern.match(/.{1,3}/g);
      card.append(element('p', groups.map(signs).join(' ') + ' (' + groups.map(g => names.get(g) || signs(g)).join(', ') + ')', 'ch-quiet'));
    }
    if (c.deviation) {
      const d = c.deviation, what = d.delta > 0 ? 'अक्षर बढी' : d.delta < 0 ? 'अक्षर कम' : 'तौल फरक';
      card.append(button(digits(d.edit) + ' औँ स्थानमा ' + what, () => locate(d.start, d.end), 'ch-locate'));
    }
    if (m !== current()) card.append(write(m));
    return card;
  }
  const { candidates, stanzas, mixed, uncertain } = result, top = candidates[0], best = top && byId.get(top.metre);
  status.textContent = mixed ? 'मिश्रित छन्द सुनिन्छ: खण्डअनुसार लय फेरिन्छ।'
    : !top ? 'कुनै एउटा छन्दको पर्याप्त आधार भेटिएन। स्वतन्त्र लेखन यस्तै हुन्छ; छन्दमै हो भने थप पाउ लेखेर हेर्नुहोस्।'
      : top.confidence === 'high' ? `${best.name}को लय सुनिन्छ।`
        : top.confidence === 'medium' || sounds(top) ? `${best.name}जस्तो सुनिन्छ।` : `${best.name} हुन सक्छ, तर पक्का छैन।`;
  if (uncertain) status.textContent += ` ${digits(uncertain)} हरफ अस्पष्ट छन्।`;
  output.replaceChildren();
  if (!top) return;
  if (!mixed && best !== current()) output.append(write(best));
  const details = element('details'); details.append(element('summary', 'कसरी चिनियो?')); details.open = mixed;
  if (stanzas.length > 1) {
    const sections = element('div', undefined, 'ch-stanza-list'), list = element('div'), one = element('div');
    for (const s of stanzas) {
      const first = s.candidates[0];
      list.append(button(`खण्ड ${digits(s.index + 1)}: ${first ? `${byId.get(first.metre).name} (${confidence[first.confidence]})` : 'अनिश्चित'}`, () => {
        one.replaceChildren(first ? evidence(first) : element('p', 'यस खण्डको लय अनिश्चित छ।'));
        locate(...s.range);
      }));
    }
    sections.append(list, one); details.append(sections);
  }
  details.append(evidence(top));
  if (candidates.length > 1) {
    const others = element('details');
    others.append(element('summary', 'अन्य सम्भावना: ' + candidates.slice(1).map(c => byId.get(c.metre).name).join(', ')), ...candidates.slice(1).map(evidence));
    details.append(others);
  }
  output.append(details);
}
