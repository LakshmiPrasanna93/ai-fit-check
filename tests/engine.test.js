// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/engine.js');

const B = E.WEIGHT_PRESETS.balanced;
const scen = id => E.SCENARIOS.find(s => s.id === id);
const run = (s, opt, weights = B) => E.evaluate({
  shape: (opt && opt.shape) || s.shape,
  answers: { ...s.answers, ...((opt && opt.answers) || {}) },
  weights,
});
const all = v => Object.fromEntries(E.QUESTIONS.map(q => [q.id, v]));

test('each scenario lands on its intended tier', () => {
  assert.equal(run(scen('status-bot')).tierName, 'No AI');
  assert.equal(run(scen('auto-suspend')).tierName, 'Rules');
  assert.equal(run(scen('churn')).tierName, 'Classic ML');
  assert.equal(run(scen('reply-drafts')).tierName, 'GenAI assist');
  assert.equal(run(scen('scheduler')).tierName, 'Agent');
  const p = run(scen('provisioning'));
  assert.equal(p.targetName, 'Agent'); assert.equal(p.ready, false); assert.equal(p.tierName, 'GenAI assist');
});

test('gate 1: a lookup-shaped feature is No AI even with perfect scores', () => {
  assert.equal(E.evaluate({ shape: 'lookup', answers: all(5), weights: B }).tierName, 'No AI');
});

test('gate 1: no lift over a non-AI fix means No AI', () => {
  const a = { ...all(5), v_lift: 1 };
  assert.equal(E.evaluate({ shape: 'language', answers: a, weights: B }).tierName, 'No AI');
});

test('gate 1: value fit below 2 means No AI', () => {
  const a = { ...all(5), v_pain: 1, v_lift: 2, v_freq: 1 };
  assert.equal(E.evaluate({ shape: 'workflow', answers: a, weights: B }).tierName, 'No AI');
});

test('gate 2: costly wrong answer with no review is capped at Rules', () => {
  const a = { ...all(5), r_cost: 2, r_review: 2 };
  const r = E.evaluate({ shape: 'workflow', answers: a, weights: B });
  assert.equal(r.tierName, 'Rules');
  assert.match(r.blockers[0], /capped at Rules/);
});

test('gate 3: no golden set blocks GenAI and Agent', () => {
  const a = { ...all(5), d_golden: 2 };
  assert.equal(E.evaluate({ shape: 'language', answers: a, weights: B }).tierName, 'Rules');
  assert.equal(E.evaluate({ shape: 'workflow', answers: a, weights: B }).tierName, 'Rules');
});

test('gate 4: Agent needs risk and ops of at least 4, else it falls back to GenAI assist', () => {
  const ok = E.evaluate({ shape: 'workflow', answers: all(4), weights: B });
  assert.equal(ok.tierName, 'Agent');
  const a = { ...all(4), r_reverse: 3 }; // risk average 3.67
  const r = E.evaluate({ shape: 'workflow', answers: a, weights: B });
  assert.equal(r.tierName, 'GenAI assist');
  assert.ok(r.blockers.some(b => /risk score of 4/.test(b)));
});

test('GenAI assist needs a person in the loop', () => {
  const a = { ...all(4), r_review: 2, r_cost: 4 };
  assert.equal(E.evaluate({ shape: 'language', answers: a, weights: B }).tierName, 'Rules');
});

test('weights matter: cost-first weights drop reply drafts from GenAI assist to Rules', () => {
  assert.equal(run(scen('reply-drafts'), null, E.WEIGHT_PRESETS.cost).tierName, 'Rules');
});

test('twist: the copilot moves from GenAI assist to Not yet: Agent when it applies changes', () => {
  const s = scen('copilot');
  const suggest = run(s, s.twist.options[0]);
  const apply = run(s, s.twist.options[1]);
  assert.equal(suggest.tierName, 'GenAI assist'); assert.equal(suggest.ready, true);
  assert.equal(apply.targetName, 'Agent'); assert.equal(apply.ready, false); assert.equal(apply.tierName, 'Rules');
});

test('twist: a labelled set unlocks Classic ML for ticket routing, and the engine names that unlock', () => {
  const s = scen('routing');
  const before = run(s, s.twist.options[0]);
  assert.equal(before.tierName, 'Rules');
  assert.ok(before.ups.some(u => u.id === 'd_golden' && u.tier === 2));
  assert.equal(run(s, s.twist.options[1]).tierName, 'Classic ML');
});

test('what-if suggestions really change the verdict when applied', () => {
  for (const s of E.SCENARIOS) {
    const base = run(s);
    for (const u of base.ups) {
      const r = E.evaluate({ shape: s.shape, answers: { ...s.answers, [u.id]: u.to }, weights: B });
      assert.equal(r.tier, u.tier, s.id + ' ' + u.id);
    }
    for (const d of base.downs) {
      const r = E.evaluate({ shape: s.shape, answers: { ...s.answers, [d.id]: d.to }, weights: B });
      assert.ok(r.tier < base.tier, s.id + ' ' + d.id);
    }
  }
});

test('blank, out-of-range and non-numeric answers are clamped to 1–5', () => {
  const r = E.evaluate({ shape: 'nonsense', answers: { v_pain: 9, v_lift: 'x', o_team: -3 }, weights: {} });
  assert.ok(r.score >= 1 && r.score <= 5);
  assert.equal(E.dimAverages({ v_pain: 9, v_lift: 9, v_freq: 9 }).value, 5);
});

test('zero weights fall back to equal weights', () => {
  const avgs = { value: 1, data: 2, risk: 3, ops: 4 };
  assert.equal(E.weightedScore(avgs, { value: 0, data: 0, risk: 0, ops: 0 }), 2.5);
});

test('never more than three blockers, and the memo lists the verdict', () => {
  for (const s of E.SCENARIOS) {
    const r = run(s);
    assert.ok(r.blockers.length <= 3);
    assert.match(E.memo(s.name, { weights: B }, r), new RegExp('Recommended technology:\\*\\* ' + r.tierName));
  }
});

test('readiness: suspicious-login suspension gets Rules but is not approved to act alone', () => {
  const r = run(scen('auto-suspend'));
  assert.equal(r.tierName, 'Rules');
  assert.equal(r.readiness.label, 'Not approved');
  assert.equal(r.readiness.safeguards[0].text, 'Human review before every action');
  assert.equal(r.readiness.safeguards[0].met, false);
  const m = E.memo('x', { weights: B }, r);
  assert.match(m, /Autonomous execution:\*\* Not approved/);
  assert.match(m, /Architecture suitability does not constitute production release approval\./);
});

test('readiness: same answers give the same status for every technology and weighting', () => {
  for (const s of E.SCENARIOS) {
    const tiers = new Set(), seen = new Set();
    for (const shape of E.SHAPES) for (const w of Object.values(E.WEIGHT_PRESETS)) {
      const r = E.evaluate({ shape: shape.id, answers: s.answers, weights: w });
      tiers.add(r.tier); seen.add(JSON.stringify(r.readiness));
    }
    assert.ok(tiers.size > 1 || s.id === 'status-bot', s.id);
    assert.equal(seen.size, 1, s.id);
  }
});

test('readiness: adding review meets the safeguard but never approves autonomy', () => {
  const a = { ...scen('auto-suspend').answers, r_review: 5 };
  const r = E.evaluate({ shape: 'predict', answers: a, weights: B });
  assert.equal(r.tierName, 'Classic ML');
  assert.equal(r.readiness.status, 'blocked');
  assert.equal(r.readiness.safeguards[0].met, true);
});

test('readiness: high cost always blocks; moderate cost blocks only when hard to undo', () => {
  const st = x => E.readiness({ ...all(5), ...x }).status;
  assert.equal(st({ r_cost: 2 }), 'blocked');
  assert.equal(st({ r_cost: 3, r_reverse: 2 }), 'blocked');
  assert.equal(st({ r_cost: 3 }), 'pilot');
  assert.equal(st({ r_cost: 4, r_reverse: 2 }), 'pilot');
  assert.equal(st({ d_golden: 2 }), 'pilot');
  assert.equal(st({ o_team: 2 }), 'pilot');
  assert.equal(st({}), 'eligible');
});
