# AI Fit Check

A small browser tool for deciding whether a feature should be AI at all, and if so, what kind.

You answer twelve plain-language questions about a feature: how much it matters, what data exists, what a wrong answer costs, and whether the economics work. AI Fit Check recommends the lowest tier that does the job (No AI, Rules, Classic ML, GenAI assist or Agent). It also names what's blocking a higher tier and the single change that would unlock it.

A second, separate verdict says whether the feature may act without a person. Picking the right technology is not the same as approving it for release.

[Try it on my portfolio](https://lakshmiprasanna93.github.io/ai-fit-check/) · [Read the decision log](docs/DECISIONS.md)

This is a prototype. The scenarios are synthetic and describe no real company.

## Why I built it

Most AI feature requests arrive with the answer already chosen. The question I keep asking in reviews runs the other way: what's the simplest thing that solves this problem, and what would have to be true before we hand it more autonomy?

The answer is often "not AI yet." Sometimes a better page solves it, sometimes a rule, sometimes a classic model with a clear label to predict. When AI is the right call, there's usually a step between "it suggests" and "it acts" that teams skip. I wanted a repeatable way to make that call and to show the reasoning, not just the verdict.

## My role

| | |
|---|---|
| **My contribution** | I chose the problem and the product direction, and decided what shipped. |
| **Development** | AI-assisted, under my direction. |
| **AI in the product** | **None.** It scores your answers with rules and weights, and never calls a model. |
| **Evidence and docs** | 19 tests and a decision log, on made-up scenarios. No PRD and no user testing yet. |

## How it decides

1. **What the feature has to do sets the ceiling.**
   - A lookup → No AI
   - A threshold decision → Rules
   - A prediction → Classic ML
   - Reading or writing language → GenAI assist
   - Multi-step actions across systems → Agent
2. **Twelve questions across four dimensions:** value fit, data and evals, risk, and cost and ops. Each answer scores 1–5. The dimension weights can be changed, with balanced, cost-first and risk-first presets.
3. **Four hard gates override the score:**
   - No real lift over a non-AI fix → **No AI**
   - A costly wrong answer that nobody reviews → **capped at Rules**
   - No golden set → **GenAI and Agent blocked**
   - Agent needs **risk ≥ 4 and ops ≥ 4**
4. **Minimum weighted score per tier:** Classic ML 3.0, GenAI assist 3.3, Agent 3.6. If a tier is blocked, the verdict steps down a fixed path, for example Agent → GenAI assist → Rules.
5. **What would change the verdict.** The engine tries every single-answer change and reports the ones that raise the tier and the ones that would lower it.

### The readiness verdict

The recommended technology says what to build. **Autonomous execution** says whether it may act without a person. A fixed rule can lock out the wrong customer just as a model can, so this verdict ignores the recommended tier, the type of task and the weights.

| Autonomous execution | When | Required safeguard |
|---|---|---|
| **Not approved** | A wrong answer costs high or severe, or it costs moderate and is hard to undo | Human review before every action |
| **Limited pilot only** | Moderate cost, hard to undo, no golden set, or weak monitoring | Whichever is missing: sampled human review, a tested error rate, monitoring with a named owner |
| **Eligible for release review** | None of the above | Monitoring and an off switch, confirmed in that review |

Adding human review meets the safeguard. It doesn't turn "Not approved" into approval to run alone. For the suspicious-login scenario, the result reads:

> **Recommended technology:** Rules
> **Autonomous execution:** Not approved
> **Required safeguard:** Human review before every action
>
> Architecture suitability does not constitute production release approval.

The thresholds are illustrative. A real team would set its own.

The reasoning behind each rule is in [the decision log](docs/DECISIONS.md).

## The eight scenarios

| Scenario | Technology | Autonomous execution | Why this technology |
|---|---|---|---|
| Order and ticket status chatbot | No AI | Eligible for release review | The answer can be looked up; a status page does it |
| Auto-suspend accounts on suspicious login | Rules (target: Classic ML) | Not approved | Severe cost if wrong and nobody reviews it |
| Churn-risk scoring | Classic ML | Eligible for release review | Clean history, a clear label, and a person acts on it |
| Draft replies for support agents | GenAI assist | Limited pilot only | Agents edit before sending; drops to Rules under cost-first weights |
| Internal meeting-scheduling agent | Agent | Eligible for release review | Low risk, easy to undo, strong ops |
| Autonomous user provisioning | GenAI assist (target: Agent) | Not approved | Access mistakes are severe and hard to undo |
| Admin-settings copilot *(twist)* | GenAI assist ↔ Rules | Limited pilot only ↔ Not approved | Same feature; letting it apply changes unreviewed drops the tier |
| Support ticket routing *(twist)* | Rules → Classic ML | Limited pilot only → Eligible for release review | Adding a labelled set unlocks the model |

## Running it

Open `index.html` in a browser. It's a single file with nothing to install, and nothing you enter leaves the page.

To run the tests (Node 18 or later):

```bash
node --test tests/engine.test.js
```

All 19 tests pass. They cover every gate, the fallback path, the minimum scores, weight sensitivity, both twist scenarios, the separation between the two verdicts, input clamping, and a check that every suggested change really flips the verdict when applied.

If you change anything in `src/`, rebuild the page with:

```bash
python3 build.py
```

## How the repo is laid out

```
index.html            the tool, built from src/
build.py              puts the page together
src/engine.js         questions, gates, scoring and scenarios, with no UI code
src/ui.js             questionnaire, verdict, what-if and memo copy
src/fitcheck.html     tool markup
src/fitcheck.css      tool styles
src/section.html      the page text around the tool
tests/engine.test.js  unit tests for the engine
docs/DECISIONS.md     decision log
```

## What I'd add next

- A side-by-side view that scores the same feature at two levels of autonomy
- Search over pairs of changes, for verdicts where no single change is enough
- A link from the verdict to a cost estimate in the [AI Run Calculator](https://github.com/LakshmiPrasanna93/ai-run-calculator)
- Shareable links for a set of answers
