# Decision log: AI Fit Check

The decisions behind the scorecard, what I chose instead, and what would make me change my mind.

Each entry covers the context, the options I considered, what I chose, what that costs, and when I'd reverse it.

---

## 1. A tier ladder, not a yes/no verdict

**Context.** "Should we use AI here?" is usually asked as a yes/no question. In practice a yes leads to a second, larger decision: what kind of AI, and with how much autonomy.

**Options.**
- Go / Not yet / No-go
- Tiers: No AI → Rules → Classic ML → GenAI assist → Agent
- Both

**Chose:** tiers. A yes/no verdict hides the most common good answer, which is "yes, but something simpler than you had in mind." The tiers also make "No AI" and "Rules" legitimate outcomes rather than failures.

**Trade-off.** Five outcomes take more explaining than three. The ladder graphic and the "not yet" target carry most of that.

**Would reverse if** reviewers in a real team only ever acted on the top two tiers. Then a go/no-go plus a short "approach" note would be enough.

---

## 2. The shape of the task sets the ceiling

**Context.** The scores say how ready a feature is. They don't say which kind of solution fits. A churn score and a reply drafter can have identical scores and still need completely different builds.

**Chose:** one unscored question, "what does the feature have to do?" It sets the highest tier that makes sense: a lookup → No AI, a threshold call → Rules, a prediction → Classic ML, language → GenAI assist, multi-step actions → Agent. The scores and gates can then only move the verdict down from there, along a fixed path. For example, a blocked agent falls back to an assistant and then to rules, never to Classic ML.

**Trade-off.** Some features mix shapes. You pick the dominant one, or score the parts separately.

---

## 3. Hard gates override the weighted score

**Context.** A weighted average lets strong answers hide a weak one. A feature with great value and data can average its way past "a wrong answer locks a customer out and nobody checks it."

**Chose:** four gates, checked before the score counts.

| Gate | Rule | Why |
|---|---|---|
| Value | Value fit below 2, or AI is no better than a non-AI fix → No AI | If a better page solves it, the rest doesn't matter |
| Risk | Wrong answer costs high or severe *and* nobody reviews it → capped at Rules | Some risks aren't for trading against value |
| Evals | No golden set → GenAI and Agent blocked; Classic ML also needs data and a clear label | If you can't measure quality, you can't ship it responsibly |
| Agent | Risk and ops each need 4 or more | Autonomy multiplies every weakness |

On top of the gates, each AI tier needs a minimum weighted score: 3.0 for Classic ML, 3.3 for GenAI assist and 3.6 for Agent. GenAI assist also needs a person in the loop, which is what makes it an assist.

**Trade-off.** Gates are blunt. A feature can sit just under a gate and get a verdict that feels harsh. The "what would change the verdict" list softens that by naming the one answer that would clear it.

**Would reverse if** the gates fired so often that teams stopped trusting the tool. The first fix would be to turn a gate into a heavy penalty rather than a hard stop.

---

## 4. Twelve questions, not thirty

**Options.** A long assessment (25–30 questions, as in many AI readiness frameworks) or a short one.

**Chose:** 12, three per dimension. The tool is meant for a 10-minute conversation in a planning review, not a week-long audit. Each question had to change a verdict in at least one scenario to stay in.

**Folded in rather than dropped:** compliance went into "cost of a wrong answer". Reversibility got its own question instead, because it's what separates a safe agent from an unsafe one.

**Trade-off.** Less nuance on data privacy and model choice. Both are better handled in the PRD once the tier is settled.

---

## 5. A guided questionnaire, not sliders

**Chose:** plain-language answers ("A frequent blocker", "One-click undo"), scored 1–5 behind the scenes. Sliders invite false precision ("is it a 3 or a 4?") and make people argue about numbers instead of facts. Scores are still shown per dimension, so nothing is hidden.

---

## 6. Every verdict names what would change it

**Context.** A "not yet" with no path forward ends the conversation. A "ready" with no warning invites complacency.

**Chose:** the engine tries every single-answer change and reports:
- up to three changes that would *raise* the tier, for example "Move *Golden set* to *About 50 examples* → Classic ML"
- up to two changes that would *lower* it, as risks to watch

If no single change is enough, it says so. That's also useful, because it shows the gap is structural (the provisioning agent is an example).

**Trade-off.** Only single changes are searched. Pairs would be more complete but harder to read. A test checks that every suggestion really flips the verdict.

---

## 7. Weights are adjustable, gates are not

**Chose:** four dimension weights with three presets: balanced, cost-first and risk-first. Weights reflect a team's context. A cash-constrained startup really should weight cost higher. Gates reflect lines that shouldn't move with context, so they aren't adjustable.

**Example.** With cost-first weights, support reply drafts fall from GenAI assist to Rules (templates and macros), because the unit economics are "unclear".

---

## 8. Synthetic B2B SaaS scenarios

**Chose:** eight invented scenarios, one per tier, plus two twists:
- **Admin-settings copilot:** the same feature is a GenAI assist while it suggests changes, and drops to Rules with Agent as a "not yet" target once it applies them unreviewed. Autonomy is a product decision, not a technical one.
- **Ticket routing:** Rules today because nothing is labelled. Adding a labelled set unlocks Classic ML. This shows "not yet" as a plan, not a no.

Only one of the eight lands on Agent, on purpose.

**Trade-off.** Synthetic scenarios are cleaner than real ones. The "Your own feature" option is there for messy real cases.

---

## 9. Technology and readiness are separate verdicts

**Context.** The risk gate caps a costly, unreviewed decision at Rules. On its own that reads as if rules were safe to run. They aren't: a fixed rule that suspends accounts on suspicious logins can lock out the wrong customer, and it does so every time the pattern matches.

**Options.**
- Add a warning line to the Rules verdict
- Lower the tier further, to No AI
- Give a second verdict on whether the feature may act without a person

**Chose:** a second verdict, with three outcomes: not approved, limited pilot only, or eligible for release review. It reads the answers on cost of a wrong answer, reversibility, golden set and monitoring. It never reads the tier, the type of task or the weights, and a test checks that.

None of the outcomes says "approved". The tool can say a feature is worth reviewing for release, but a person accountable for it has to decide.

**Human review is the safeguard, not a way around it.** Adding a reviewer can unlock a higher technology tier, and it meets the required safeguard. Autonomous execution stays "Not approved", because the reviewer is the reason it is safe.

**Trade-off.** Two verdicts take longer to read than one. The thresholds are also illustrative, not taken from a real risk policy.

**Would reverse if** teams already ran a formal release review that covered this. Then the tool should link to that review instead of repeating it.

---

## What I left out

- **Model and vendor choice.** That comes after the tier, and the [AI Run Calculator](https://github.com/LakshmiPrasanna93/ai-run-calculator) covers cost.
- **Saving and sharing.** The verdict memo copies as Markdown for a PRD or a review doc.
- **A live model.** The scoring is deterministic on purpose, so the same answers always give the same verdict.
