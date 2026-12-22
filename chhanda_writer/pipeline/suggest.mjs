#!/usr/bin/env node
// Offline review aid. Candidate scores never write or certify metadata.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as scanner from '../../assets/chhanda/engine.js';
import { createMetres } from '../../assets/chhanda/metres.js';
import { createIdentifier } from '../../assets/chhanda/identify.js';
import { assessmentIsCurrent } from './review-state.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
let corpus = root, output, onlyUnreviewed = false, onlyUnassessed = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--output' && args[i + 1]) output = args[++i];
  else if (args[i] === '--corpus' && args[i + 1]) corpus = path.resolve(args[++i]);
  else if (args[i] === '--unreviewed') onlyUnreviewed = true;
  else if (args[i] === '--unassessed') onlyUnassessed = true;
  else throw new Error('Usage: suggest.mjs [--corpus ROOT] [--unreviewed] [--unassessed] [--output FILE]');
}
const poetic = new Set(['kavita', 'balkavita', 'git', 'bhajan', 'gazal', 'mahakavya', 'khandakavya']);
const catalogue = JSON.parse(fs.readFileSync(path.join(root, 'assets/chhanda/catalogue.json'), 'utf8')).metres;
const identify = createIdentifier(scanner, createMetres(catalogue));
const directory = path.join(corpus, 'archives/authors');
const works = [];
const sourceDigests = new Map();
for (const author of fs.readdirSync(directory).sort()) {
  const authorDir = path.join(directory, author);
  if (!fs.statSync(authorDir).isDirectory()) continue;
  for (const slug of fs.readdirSync(authorDir).sort()) {
    const work = path.join(authorDir, slug), filename = path.join(work, 'metadata.json');
    if (!fs.existsSync(filename)) continue;
    const metadata = JSON.parse(fs.readFileSync(filename, 'utf8'));
    if (!poetic.has(metadata.genre?.[0])) continue;
    const text = fs.readFileSync(path.join(work, 'text.txt'), 'utf8');
    const digest = crypto.createHash('sha256').update(text).digest('hex');
    const assessed = assessmentIsCurrent(work, metadata, digest, sourceDigests);
    const reviewed = metadata.prosody?.status === 'reviewed' && assessed;
    if (onlyUnreviewed && reviewed) continue;
    if (onlyUnassessed && assessed) continue;
    const result = identify(text);
    const candidates = result.candidates.map(c => ({
      metre: c.metre, confidence: c.confidence, structural: c.structural, lines_per_unit: c.stride,
      matching_units: c.exact, examined_units: c.total, near_units: c.close, reading_units: c.readings,
      wrapped_pairs: c.wrapped, division: c.examples[0].division,
      reading: c.reading, examples: c.examples.map(h => text.slice(h.start, h.end).trim()),
    }));
    works.push({ work: path.relative(corpus, work).split(path.sep).join('/'), title: metadata.title,
      text_sha256: digest, assessed, reviewed, candidates, mixed: result.mixed,
      stanzas: result.stanzas.map(({index, range, candidates}) => ({index, range,
        suggestions: candidates.map(({metre, confidence}) => ({metre, confidence}))})),
      uncertain_padas: result.uncertain, unexamined_parts: result.skipped });
  }
}
const report = { version: 2, purpose: 'Candidate review queue; a missing match is not a free-verse classification.', works };
const json = JSON.stringify(report, null, 2) + '\n';
if (output) { fs.writeFileSync(output, json); console.log(`Prepared ${works.length} assessments; metadata was not changed.`); }
else process.stdout.write(json);
