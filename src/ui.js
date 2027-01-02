(function () {
  'use strict';
  const E = window.AFC;
  const $ = s => document.querySelector(s);
  const el = (tag, attrs, text) => {
    const n = document.createElement(tag);
    for (const k in attrs || {}) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  };
  const TIER_VARS = ['var(--t0)', 'var(--t1)', 'var(--t2)', 'var(--t3)', 'var(--t4)'];
  const BLANK = { id: 'own', name: 'Your own feature', blurb: 'Answer the questions for a feature you are weighing up.', shape: 'language',
    answers: Object.fromEntries(E.QUESTIONS.map(q => [q.id, 3])) };

  const state = { scen: null, twist: 0, shape: 'language', answers: {}, weights: { ...E.WEIGHT_PRESETS.balanced } };

  // Scenario picker
  const pick = $('#afc-scen');
  E.SCENARIOS.concat([BLANK]).forEach((s, i) => {
    const o = el('option', { value: s.id }, (i < E.SCENARIOS.length ? (i + 1) + '. ' : '') + s.name);
    pick.appendChild(o);
  });

  // Shape radios
  E.SHAPES.forEach(s => {
    const l = el('label');
    const r = el('input', { type: 'radio', name: 'afc-shape', value: s.id });
    r.addEventListener('change', () => { state.shape = s.id; render(); });
    l.append(r, el('span', null, s.label));
    $('#afc-shapes').appendChild(l);
  });

  // Questions, grouped by dimension
  E.DIMS.forEach((d, i) => {
    const det = el('details', { 'data-dim': d.id });
    if (i === 0) det.open = true;
    const sum = el('summary', null, d.label);
    sum.appendChild(el('em', { id: 'afc-sum-' + d.id }));
    det.appendChild(sum);
    E.QUESTIONS.filter(q => q.dim === d.id).forEach(q => {
      const lab = el('label', { class: 'afc-q' }, q.q);
      const sel = el('select', { id: 'afc-' + q.id });
      q.opts.forEach((t, k) => sel.appendChild(el('option', { value: String(k + 1) }, t)));
      sel.addEventListener('change', () => { state.answers[q.id] = Number(sel.value); render(); });
      lab.appendChild(sel);
      det.appendChild(lab);
    });
    $('#afc-qs').appendChild(det);
  });

  // Weights
  E.DIMS.forEach(d => {
    const row = el('label', { class: 'afc-wr' });
    const r = el('input', { type: 'range', min: '0', max: '60', step: '5', id: 'afc-w-' + d.id, 'aria-label': d.label + ' weight' });
    r.addEventListener('input', () => { state.weights[d.id] = Number(r.value); render(); });
    row.append(el('span', null, d.label), r, el('b', { id: 'afc-wv-' + d.id }));
    $('#afc-weights').appendChild(row);
  });
  document.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click', () => {
    state.weights = { ...E.WEIGHT_PRESETS[b.dataset.preset] };
    render();
  }));

  function scenario(id) { return E.SCENARIOS.find(s => s.id === id) || BLANK; }

  function load(id) {
    const s = scenario(id);
    state.scen = s; state.twist = 0;
    state.shape = s.shape;
    state.answers = { ...s.answers };
    if (s.twist) applyTwist(0, false);
    $('#afc-blurb').textContent = s.blurb;
    $('.afc-w').open = s.id === 'reply-drafts';
    const tw = $('#afc-twist');
    tw.hidden = !s.twist;
    const box = $('#afc-twist-opts');
    box.innerHTML = '';
    if (s.twist) {
      $('#afc-twist-label').textContent = s.twist.label;
      s.twist.options.forEach((o, i) => {
        const b = el('button', { type: 'button' }, o.label);
        b.addEventListener('click', () => applyTwist(i, true));
        box.appendChild(b);
      });
    }
    render();
  }

  function applyTwist(i, rerender) {
    const o = state.scen.twist.options[i];
    state.twist = i;
    if (o.shape) state.shape = o.shape;
    Object.assign(state.answers, o.answers || {});
    if (rerender) render();
  }

  function render() {
    // Inputs
    document.querySelectorAll('input[name="afc-shape"]').forEach(r => { r.checked = r.value === state.shape; });
    E.QUESTIONS.forEach(q => { $('#afc-' + q.id).value = String(state.answers[q.id]); });
    E.DIMS.forEach(d => { $('#afc-w-' + d.id).value = state.weights[d.id]; });
    const tw = state.weights; const total = E.DIMS.reduce((s, d) => s + tw[d.id], 0) || 1;
    E.DIMS.forEach(d => { $('#afc-wv-' + d.id).textContent = Math.round(100 * tw[d.id] / total) + '%'; });
    document.querySelectorAll('[data-preset]').forEach(b => {
      const p = E.WEIGHT_PRESETS[b.dataset.preset];
      b.setAttribute('aria-pressed', String(E.DIMS.every(d => p[d.id] === tw[d.id])));
    });
    document.querySelectorAll('#afc-twist-opts button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === state.twist)));

    // Result
    const input = { shape: state.shape, answers: state.answers, weights: normWeights() };
    const r = E.evaluate(input);
    const box = $('#afc');
    box.style.setProperty('--tc', TIER_VARS[r.tier]);
    $('#afc-tier').textContent = r.tierName;
    $('#afc-status').textContent = r.ready
      ? 'Fits the task · weighted score ' + r.score.toFixed(2) + ' / 5'
      : 'Not yet: ' + r.targetName + ' · weighted score ' + r.score.toFixed(2) + ' / 5';

    const rd = r.readiness;
    $('#afc-ready').dataset.status = rd.status;
    $('#afc-ready-label').textContent = rd.label;
    $('#afc-ready-why').replaceChildren(...rd.reasons.map(t => el('li', null, t)));
    $('#afc-ready-safe').replaceChildren(...rd.safeguards.map(g => el('li', null, g.text + ' (' + g.note + ')')));
    $('#afc-ready-note').textContent = rd.until + ' ' + rd.note;

    const lad = $('#afc-ladder'); lad.innerHTML = '';
    E.TIERS.forEach((t, i) => {
      const li = el('li', null, t);
      if (i === r.tier) { li.className = 'now'; li.setAttribute('aria-current', 'true'); }
      else if (i === r.target) li.className = 'target';
      lad.appendChild(li);
    });

    const dims = $('#afc-dims'); dims.innerHTML = '';
    E.DIMS.forEach(d => {
      const v = r.avgs[d.id];
      const row = el('div', { class: 'afc-dim' });
      const bar = el('div', { class: 'afc-bar', role: 'img', 'aria-label': d.label + ' ' + v.toFixed(1) + ' out of 5' });
      const fill = el('i'); fill.style.width = (v / 5 * 100) + '%'; bar.appendChild(fill);
      row.append(el('span', null, d.label), bar, el('b', null, v.toFixed(1)));
      dims.appendChild(row);
      $('#afc-sum-' + d.id).textContent = v.toFixed(1) + ' / 5';
    });

    const bl = $('#afc-blockers'); bl.innerHTML = '';
    if (r.blockers.length) r.blockers.forEach(b => bl.appendChild(el('li', null, b)));
    else bl.appendChild(el('li', null, 'None. Every gate for this tier passes.'));

    const wi = $('#afc-whatif'); wi.innerHTML = '';
    r.ups.forEach(u => wi.appendChild(el('li', null, u.text)));
    if (!r.ups.length && !r.ready) wi.appendChild(el('li', null, 'No single change is enough. Several answers have to improve together.'));
    r.downs.forEach(d => wi.appendChild(el('li', { class: 'down' }, d.text)));
    if (!wi.children.length) wi.appendChild(el('li', null, 'The verdict holds against any single change.'));
    $('#afc-msg').textContent = '';
    state.last = { input, r };
  }

  function normWeights() {
    const t = E.DIMS.reduce((s, d) => s + state.weights[d.id], 0) || 1;
    return Object.fromEntries(E.DIMS.map(d => [d.id, Math.round(100 * state.weights[d.id] / t)]));
  }

  pick.addEventListener('change', () => load(pick.value));
  $('#afc-copy').addEventListener('click', () => {
    const name = state.scen.name + (state.scen.twist ? ' (' + state.scen.twist.options[state.twist].label.toLowerCase() + ')' : '');
    const text = E.memo(name, state.last.input, state.last.r);
    const done = () => ($('#afc-msg').textContent = 'Copied as Markdown.');
    const fail = () => ($('#afc-msg').textContent = 'Your browser blocked the copy.');
    try { navigator.clipboard.writeText(text).then(done, fail); } catch (e) { fail(); }
  });

  load(E.SCENARIOS[0].id);
})();
