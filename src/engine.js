// AI Fit Check: scoring engine. No UI code, so it runs in the browser and in Node tests.
(function (root) {
  'use strict';

  const TIERS = ['No AI', 'Rules', 'Classic ML', 'GenAI assist', 'Agent'];
  const NO_AI = 0, RULES = 1, ML = 2, GENAI = 3, AGENT = 4;

  // Minimum weighted score (1–5) for each tier. Rules and No AI have none.
  const MIN_SCORE = { 2: 3.0, 3: 3.3, 4: 3.6 };

  // What the feature has to do decides the highest tier that makes sense.
  const SHAPES = [
    { id: 'lookup',   label: 'Return an answer that is fixed or can be looked up', tier: NO_AI },
    { id: 'decision', label: 'Make a yes/no call against clear thresholds',        tier: RULES },
    { id: 'predict',  label: 'Predict, score or classify from structured history', tier: ML },
    { id: 'language', label: 'Read or write language: summarise, draft, interpret', tier: GENAI },
    { id: 'workflow', label: 'Carry out multi-step actions across systems',       tier: AGENT },
  ];

  // If the target tier is blocked, step down along this path.
  const FALLBACK = {
    lookup: [NO_AI],
    decision: [RULES],
    predict: [ML, RULES],
    language: [GENAI, RULES],
    workflow: [AGENT, GENAI, RULES],
  };

  const DIMS = [
    { id: 'value', label: 'Value fit' },
    { id: 'data',  label: 'Data and evals' },
    { id: 'risk',  label: 'Risk' },
    { id: 'ops',   label: 'Cost and ops' },
  ];

  // 12 questions, 3 per dimension. Every answer scores 1–5, where 5 is always the
  // answer that makes AI easier to justify (so for risk, 5 = safest).
  const QUESTIONS = [
    { id: 'v_pain', dim: 'value', short: 'User pain', q: 'How painful is the problem today?',
      opts: ['Nice to have', 'Minor friction', 'A noticeable time sink', 'A frequent blocker', 'A top customer complaint'] },
    { id: 'v_lift', dim: 'value', short: 'Lift over a non-AI fix', q: 'How much better is AI than the best non-AI fix (better UX, a rule, a report)?',
      opts: ['No better', 'Slightly better', 'Meaningfully better', 'Much better', 'Only AI can do it'] },
    { id: 'v_freq', dim: 'value', short: 'How often it is used', q: 'How often will people use it?',
      opts: ['A few times a year', 'Monthly', 'Weekly', 'Daily', 'Many times a day'] },

    { id: 'd_data', dim: 'data', short: 'Data to build on', q: 'Is there data to build and ground it?',
      opts: ['None', 'Scattered and unlabelled', 'Exists but messy', 'Clean and accessible', 'Clean, labelled and historical'] },
    { id: 'd_golden', dim: 'data', short: 'Golden set', q: 'Can you build a golden set of known-good answers to test against?',
      opts: ['No', 'Only with great effort', 'About 50 examples', '200 or more examples', 'One already exists'] },
    { id: 'd_measure', dim: 'data', short: 'Measurable quality', q: 'How measurable is a "good" answer?',
      opts: ['Purely subjective', 'Needs expert judgement', 'A rubric works', 'Mostly objective', 'Exact match or a clear label'] },

    { id: 'r_cost', dim: 'risk', short: 'Cost of a wrong answer', q: 'What does a wrong answer cost (money, access, legal or compliance)?',
      opts: ['Severe', 'High', 'Moderate', 'Low', 'Trivial'] },
    { id: 'r_review', dim: 'risk', short: 'Human review', q: 'Does a person review the output before it takes effect?',
      opts: ['No, it acts directly', 'Rarely', 'Sometimes', 'Usually', 'Always, it is only a suggestion'] },
    { id: 'r_reverse', dim: 'risk', short: 'Reversibility', q: 'How easy is it to undo a wrong action?',
      opts: ['Irreversible', 'Costly to undo', 'Can be undone with effort', 'One-click undo', 'Nothing to undo'] },

    { id: 'o_econ', dim: 'ops', short: 'Unit economics', q: 'Does the running cost work at the expected volume?',
      opts: ['Clearly not', 'Unclear', 'Roughly break-even', 'Comfortably', 'Cost is negligible'] },
    { id: 'o_latency', dim: 'ops', short: 'Latency needs', q: 'How fast must it respond?',
      opts: ['Instantly (under 200 ms)', 'Under a second', 'A few seconds', 'Minutes are fine', 'Async or overnight'] },
    { id: 'o_team', dim: 'ops', short: 'Team and monitoring', q: 'Can the team monitor and maintain it?',
      opts: ['No AI skills or monitoring', 'Limited', 'Some', 'Solid', 'Mature evals and monitoring in place'] },
  ];

  const QMAP = Object.fromEntries(QUESTIONS.map(q => [q.id, q]));
  const WEIGHT_PRESETS = {
    balanced: { value: 25, data: 25, risk: 25, ops: 25 },
    cost:     { value: 15, data: 15, risk: 15, ops: 55 },
    risk:     { value: 15, data: 15, risk: 55, ops: 15 },
  };

  function clampScore(x) {
    const n = Math.round(Number(x));
    return Number.isFinite(n) ? Math.min(5, Math.max(1, n)) : 1;
  }

  function dimAverages(ans) {
    const out = {};
    for (const d of DIMS) {
      const qs = QUESTIONS.filter(q => q.dim === d.id);
      out[d.id] = qs.reduce((s, q) => s + clampScore(ans[q.id]), 0) / qs.length;
    }
    return out;
  }

  function weightedScore(avgs, weights) {
    let tw = 0, ts = 0;
    for (const d of DIMS) {
      const w = Math.max(0, Number(weights && weights[d.id]) || 0);
      tw += w; ts += w * avgs[d.id];
    }
    if (tw === 0) return DIMS.reduce((s, d) => s + avgs[d.id], 0) / DIMS.length;
    return ts / tw;
  }

  // Each check returns null when it passes, or a reason when it fails.
  function checkTier(tier, a, avgs, score) {
    const fails = [];
    if (tier === RULES || tier === NO_AI) return fails;
    if (tier === ML) {
      if (a.d_data < 3) fails.push({ gate: 'data', text: 'Classic ML needs usable historical data (data score is ' + a.d_data + '/5)' });
      if (a.d_golden < 3) fails.push({ gate: 'evals', text: 'No labelled examples to train and test on' });
      if (a.d_measure < 3) fails.push({ gate: 'evals', text: 'There is no clear label to predict' });
    }
    if (tier === GENAI || tier === AGENT) {
      if (a.d_golden < 3) fails.push({ gate: 'evals', text: 'No golden set, so quality cannot be measured before launch' });
    }
    if (tier === GENAI && a.r_review < 3) {
      fails.push({ gate: 'review', text: 'An assist needs a person in the loop, but nobody reviews the output' });
    }
    if (tier === AGENT) {
      if (avgs.risk < 4) fails.push({ gate: 'agent-risk', text: 'An agent needs a risk score of 4 or more (it is ' + avgs.risk.toFixed(1) + ')' });
      if (avgs.ops < 4) fails.push({ gate: 'agent-ops', text: 'An agent needs a cost and ops score of 4 or more (it is ' + avgs.ops.toFixed(1) + ')' });
    }
    if (MIN_SCORE[tier] && score < MIN_SCORE[tier]) {
      fails.push({ gate: 'score', text: TIERS[tier] + ' needs a weighted score of ' + MIN_SCORE[tier].toFixed(1) + ' (it is ' + score.toFixed(2) + ')' });
    }
    return fails;
  }

  function normalise(input) {
    const a = {};
    for (const q of QUESTIONS) a[q.id] = clampScore(input.answers ? input.answers[q.id] : undefined);
    const shape = SHAPES.find(s => s.id === input.shape) ? input.shape : 'language';
    return { a, shape, weights: input.weights || WEIGHT_PRESETS.balanced };
  }

  // Core decision, without the explanation.
  function decide(input) {
    const { a, shape, weights } = normalise(input);
    const avgs = dimAverages(a);
    const score = weightedScore(avgs, weights);
    const target = SHAPES.find(s => s.id === shape).tier;
    const gates = [];

    // Gate 1: no real value over a non-AI fix means no AI, whatever the shape.
    if (target === NO_AI) {
      gates.push({ gate: 'shape', text: 'The answer is fixed or can be looked up, so a better flow or page solves it' });
      return { tier: NO_AI, target, score, avgs, gates, shape };
    }
    if (avgs.value < 2 || a.v_lift === 1) {
      gates.push({ gate: 'value', text: a.v_lift === 1
        ? 'AI is no better than a non-AI fix'
        : 'Value fit is too low to justify AI (' + avgs.value.toFixed(1) + '/5)' });
      return { tier: NO_AI, target, score, avgs, gates, shape };
    }

    // Gate 2: a costly wrong answer that nobody reviews is capped at Rules.
    const riskCap = a.r_cost <= 2 && a.r_review <= 2;
    if (riskCap) gates.push({ gate: 'risk-cap', text: 'A wrong answer is costly and nobody reviews it, so it is capped at Rules' });

    let tier = RULES;
    for (const t of FALLBACK[shape]) {
      if (riskCap && t > RULES) continue;
      const fails = checkTier(t, a, avgs, score);
      if (fails.length === 0) { tier = t; break; }
      if (t > RULES) gates.push(...fails.map(f => ({ ...f, tier: t })));
    }
    return { tier, target, score, avgs, gates, shape };
  }

  // Single-answer changes that would move the verdict, in either direction.
  function whatIf(input, base) {
    const { a } = normalise(input);
    const ups = [], downs = [];
    for (const q of QUESTIONS) {
      const cur = a[q.id];
      for (let v = cur + 1; v <= 5; v++) {
        const r = decide({ ...input, answers: { ...a, [q.id]: v } });
        if (r.tier > base.tier) { ups.push({ id: q.id, from: cur, to: v, tier: r.tier, steps: v - cur }); break; }
      }
      for (let v = cur - 1; v >= 1; v--) {
        const r = decide({ ...input, answers: { ...a, [q.id]: v } });
        if (r.tier < base.tier) { downs.push({ id: q.id, from: cur, to: v, tier: r.tier, steps: cur - v }); break; }
      }
    }
    ups.sort((x, y) => y.tier - x.tier || x.steps - y.steps);
    downs.sort((x, y) => x.steps - y.steps || x.tier - y.tier);
    return { ups: ups.slice(0, 3), downs: downs.slice(0, 2) };
  }

  const RELEASE_NOTE = 'Architecture suitability does not constitute production release approval.';
  const READINESS = {
    blocked:  { label: 'Not approved', until: 'It can flag or recommend. A person takes the action.' },
    pilot:    { label: 'Limited pilot only', until: 'It can act on a small, monitored group once the safeguards are in place.' },
    eligible: { label: 'Eligible for release review', until: 'The release owner still has to sign it off.' },
  };

  // Second verdict: may this act without a person? It takes only the answers. The tier, task
  // shape and weights are left out on purpose, because a rule can do as much harm as a model.
  // Human review does not change the status either. It is the safeguard, not a reason to remove it.
  function readiness(answers) {
    const { a } = normalise({ answers });
    const opt = id => '"' + QMAP[id].opts[a[id] - 1] + '"';
    const reasons = [], safeguards = [];
    const severe = a.r_cost <= 2;
    const hardToUndo = a.r_reverse <= 2;
    const blocked = severe || (hardToUndo && a.r_cost === 3);

    if (a.r_cost <= 3) reasons.push('Cost of a wrong answer: ' + opt('r_cost'));
    if (hardToUndo) reasons.push('Reversibility: ' + opt('r_reverse'));
    if (a.d_golden <= 2) reasons.push('Golden set: ' + opt('d_golden') + ', so the error rate is unknown');
    if (a.o_team <= 2) reasons.push('Team and monitoring: ' + opt('o_team'));
    const status = blocked ? 'blocked' : reasons.length ? 'pilot' : 'eligible';

    if (blocked) {
      safeguards.push({ id: 'review', met: a.r_review === 5, text: 'Human review before every action',
        note: a.r_review === 5 ? 'in place, keep it' : 'missing, today\'s answer is ' + opt('r_review') });
    } else if (a.r_cost === 3 || hardToUndo) {
      safeguards.push({ id: 'review', met: a.r_review >= 3, text: 'Human review of a sample of actions',
        note: a.r_review >= 3 ? 'in place, keep it' : 'missing, today\'s answer is ' + opt('r_review') });
    }
    if (a.d_golden <= 2) safeguards.push({ id: 'evals', met: false, text: 'A tested error rate', note: 'missing, build a golden set first' });
    if (a.o_team <= 2) safeguards.push({ id: 'monitoring', met: false, text: 'Monitoring with a named owner', note: 'missing' });
    if (status === 'eligible') safeguards.push({ id: 'stop', met: null, text: 'Monitoring and an off switch', note: 'confirm in the release review' });
    if (!reasons.length) reasons.push('Mistakes are cheap, can be undone and can be measured');

    return { status, label: READINESS[status].label, until: READINESS[status].until, reasons, safeguards, note: RELEASE_NOTE };
  }

  function evaluate(input) {
    const { a } = normalise(input);
    const r = decide(input);
    const seen = new Set();
    const blockers = [];
    for (const g of r.gates) {
      if (seen.has(g.text)) continue;
      seen.add(g.text); blockers.push(g.text);
    }
    // Fill to three with the weakest answers.
    // For a No AI verdict only the value answers matter; the rest would be noise.
    const GATE_QS = { 'risk-cap': ['r_cost', 'r_review'], evals: ['d_golden', 'd_measure'], data: ['d_data'], review: ['r_review'], value: ['v_pain', 'v_lift', 'v_freq'] };
    const covered = new Set(r.gates.flatMap(g => GATE_QS[g.gate] || []));
    const weak = QUESTIONS.filter(q => (r.tier !== 0 || q.dim === 'value') && !covered.has(q.id))
      .map(q => ({ q, v: a[q.id] })).filter(x => x.v <= 2).sort((x, y) => x.v - y.v);
    for (const w of weak) {
      if (blockers.length >= 3) break;
      blockers.push('Weak answer on ' + w.q.short.charAt(0).toLowerCase() + w.q.short.slice(1) + ': "' + w.q.opts[w.v - 1] + '"');
    }
    const wi = whatIf(input, r);
    return {
      tier: r.tier,
      tierName: TIERS[r.tier],
      target: r.target,
      targetName: TIERS[r.target],
      ready: r.tier === r.target, // the technology fits; says nothing about release
      readiness: readiness(a),
      score: r.score,
      avgs: r.avgs,
      blockers: blockers.slice(0, 3),
      ups: wi.ups.map(u => ({ ...u, text: 'Move "' + QMAP[u.id].short + '" to "' + QMAP[u.id].opts[u.to - 1] + '" → ' + TIERS[u.tier] })),
      downs: wi.downs.map(d => ({ ...d, text: 'If "' + QMAP[d.id].short + '" drops to "' + QMAP[d.id].opts[d.to - 1] + '" → ' + TIERS[d.tier] })),
    };
  }

  function memo(name, input, res) {
    const L = [];
    L.push('# AI Fit Check: ' + (name || 'Untitled feature'));
    L.push('');
    L.push('**Recommended technology:** ' + res.tierName + (res.ready ? ' (fits the task)' : ' · **Target:** ' + res.targetName + ' (not yet)'));
    L.push('**Weighted score:** ' + res.score.toFixed(2) + ' / 5');
    L.push('');
    L.push('| Dimension | Score | Weight |');
    L.push('|---|---:|---:|');
    for (const d of DIMS) L.push('| ' + d.label + ' | ' + res.avgs[d.id].toFixed(1) + ' | ' + (input.weights ? input.weights[d.id] : 25) + '% |');
    L.push('');
    L.push('## Operational readiness');
    L.push('**Autonomous execution:** ' + res.readiness.label);
    L.push('');
    L.push('Why:');
    res.readiness.reasons.forEach(x => L.push('- ' + x));
    L.push('');
    L.push('Required safeguards:');
    res.readiness.safeguards.forEach(x => L.push('- ' + x.text + ' (' + x.note + ')'));
    L.push('');
    L.push(res.readiness.until + ' ' + res.readiness.note);
    L.push('');
    L.push('## Technology blockers');
    if (res.blockers.length) res.blockers.forEach(b => L.push('- ' + b)); else L.push('- None');
    L.push('');
    L.push('## What would change the technology');
    if (res.ups.length) res.ups.forEach(u => L.push('- ' + u.text));
    else if (!res.ready) L.push('- No single change is enough. Several answers have to improve together.');
    res.downs.forEach(d => L.push('- Risk: ' + d.text));
    if (!res.ups.length && !res.downs.length && res.ready) L.push('- The verdict is stable against any single change.');
    return L.join('\n');
  }

  const SCENARIOS = [
    { id: 'status-bot', name: 'Order and ticket status chatbot', expect: 'No AI',
      blurb: 'A chatbot that answers "where is my order / ticket?"',
      shape: 'lookup', answers: { v_pain: 3, v_lift: 1, v_freq: 4, d_data: 4, d_golden: 4, d_measure: 5, r_cost: 4, r_review: 3, r_reverse: 5, o_econ: 3, o_latency: 2, o_team: 3 } },
    { id: 'auto-suspend', name: 'Auto-suspend accounts on suspicious login', expect: 'Rules',
      blurb: 'A model that spots unusual logins and locks the account on its own.',
      shape: 'predict', answers: { v_pain: 4, v_lift: 3, v_freq: 3, d_data: 4, d_golden: 4, d_measure: 4, r_cost: 1, r_review: 1, r_reverse: 2, o_econ: 4, o_latency: 2, o_team: 3 } },
    { id: 'churn', name: 'Churn-risk scoring for customer success', expect: 'Classic ML',
      blurb: 'A weekly risk score per account, for customer success managers to act on.',
      shape: 'predict', answers: { v_pain: 4, v_lift: 4, v_freq: 3, d_data: 4, d_golden: 4, d_measure: 5, r_cost: 4, r_review: 5, r_reverse: 5, o_econ: 5, o_latency: 5, o_team: 3 } },
    { id: 'reply-drafts', name: 'Draft replies for support agents', expect: 'GenAI assist',
      blurb: 'Drafts a reply to each ticket; the agent edits and sends it. Try the cost-first weights.',
      shape: 'language', answers: { v_pain: 4, v_lift: 4, v_freq: 5, d_data: 4, d_golden: 3, d_measure: 3, r_cost: 3, r_review: 5, r_reverse: 4, o_econ: 2, o_latency: 3, o_team: 3 } },
    { id: 'scheduler', name: 'Internal meeting-scheduling agent', expect: 'Agent',
      blurb: 'Finds a slot across calendars and books internal meetings by itself.',
      shape: 'workflow', answers: { v_pain: 3, v_lift: 4, v_freq: 4, d_data: 4, d_golden: 3, d_measure: 4, r_cost: 5, r_review: 3, r_reverse: 5, o_econ: 4, o_latency: 4, o_team: 4 } },
    { id: 'provisioning', name: 'Autonomous user provisioning', expect: 'Not yet: Agent',
      blurb: 'Creates users and assigns roles and access from an HR feed, end to end.',
      shape: 'workflow', answers: { v_pain: 5, v_lift: 4, v_freq: 4, d_data: 4, d_golden: 3, d_measure: 4, r_cost: 1, r_review: 3, r_reverse: 2, o_econ: 4, o_latency: 4, o_team: 3 } },
    { id: 'copilot', name: 'Admin-settings copilot', expect: 'GenAI assist ↔ Not yet: Agent',
      blurb: 'Same feature, two levels of autonomy. Flip the toggle and watch the verdict move.',
      shape: 'language', answers: { v_pain: 3, v_lift: 4, v_freq: 3, d_data: 4, d_golden: 3, d_measure: 3, r_cost: 3, r_review: 5, r_reverse: 4, o_econ: 4, o_latency: 3, o_team: 3 },
      twist: { label: 'What does the copilot do?', options: [
        { label: 'Suggests changes', shape: 'language', answers: { r_cost: 3, r_review: 5, r_reverse: 4 } },
        { label: 'Applies changes itself', shape: 'workflow', answers: { r_cost: 2, r_review: 1, r_reverse: 2 } },
      ] } },
    { id: 'routing', name: 'Support ticket routing: the unlock path', expect: 'Rules → Classic ML',
      blurb: 'Routing starts as rules because nothing is labelled. Add a labelled set and see what unlocks.',
      shape: 'predict', answers: { v_pain: 4, v_lift: 4, v_freq: 5, d_data: 3, d_golden: 1, d_measure: 3, r_cost: 4, r_review: 3, r_reverse: 5, o_econ: 5, o_latency: 3, o_team: 3 },
      twist: { label: 'Labelled data', options: [
        { label: 'No labelled tickets', answers: { d_golden: 1, d_measure: 3 } },
        { label: '500 labelled tickets', answers: { d_golden: 4, d_measure: 4 } },
      ] } },
  ];

  const api = { TIERS, SHAPES, DIMS, QUESTIONS, WEIGHT_PRESETS, MIN_SCORE, SCENARIOS, evaluate, decide, readiness, memo, dimAverages, weightedScore };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AFC = api;
})(this);
