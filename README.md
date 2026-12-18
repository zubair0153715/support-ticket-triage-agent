# Support Ticket Triage Agent — Human Approval Dashboard

AI should draft. Humans should decide.

A support ticket arrives. The system classifies it, drafts a reply from a small knowledge base with a citation, and holds it. Nothing is sent until a human approves. Urgent tickets escalate immediately.

**Live demo:** https://zubair0153715.github.io/support-ticket-triage-agent/

> All tickets are synthetic and labelled. No real person is contacted. Sending is simulated in the demo.
> Honest build note: the classifier is **rule-based keyword scoring** and retrieval is **keyword overlap** over 13 KB articles. No LLM is used. I measured where that works and where it fails — both numbers are below.

## Architecture

```
Ticket (visitor submits a sample, or picks from 24 seeded synthetic tickets)
  -> 1. CLASSIFIER   weighted keyword rules, 5 categories:
                     billing / technical / urgent / account / how-to
                     + confidence score + full score breakdown shown
  -> 2. ESCALATION   urgent (critical phrases or high urgent score)
                     -> status "escalated", priority P1, senior support owns it,
                        draft still held for senior approval
  -> 3. RETRIEVAL    keyword-overlap (TF-IDF style) search over 13 KB articles,
                     category prior, top article + alternatives shown
  -> 4. DRAFTING     template reply built ONLY from the top KB article,
                     citation required, e.g. [KB-01] Refunds and double charges
  -> 5. GUARDRAIL    7-point draft quality checklist on every draft
  -> 6. HUMAN        approve / edit then approve / reject / escalate
                     approved -> status "sent", ticket history updated
                     There is no auto-send path in the code.
```

Low confidence (< 45%) changes the draft: it asks the customer for more detail instead of pretending to know, and the dashboard flags it for review.

## Draft quality checklist (runs on every draft)

1. Cites a knowledge-base article
2. Has greeting and sign-off
3. Length 40–180 words
4. No unapproved promise (no "guarantee", no "we will refund")
5. Urgent tickets state the escalation
6. Low-confidence drafts ask for more detail
7. No auto-send: human approval required

## Measured numbers (real, run 2026-12-18)

Reproduce: `node tests/eval.js` and `node tests/test_logic.js`

| Test | Result |
|---|---|
| Labelled synthetic set, 50 tickets (10 per category) | **50/50 = 100%** classified correctly |
| Per category | account 10/10, billing 10/10, how-to 10/10, technical 10/10, urgent 10/10 |
| Urgent recall (escalated immediately) | **10/10**, 0 false escalations |
| KB retrieval top-1 (40 tickets with expected article labelled) | **40/40 = 100%** |
| Drafts passing the full 7-point checklist | **50/50** |
| Mean classifier confidence | 77.4% |
| Hard paraphrase set, 25 tickets (same intents, deliberately different words) | **7/25 = 28%** — keyword rules fail here |
| Paraphrase misses flagged low-confidence for human review | **18/18** |
| Urgent paraphrases caught | **0/5** — known limit, see below |
| Auto-sent without human approval | **0** (asserted in the eval code) |
| Flow tests (submit → classify → draft → approve/edit/reject/escalate) | **21/21 pass** |
| Speed | ~1 ms per ticket (classify + retrieve + draft + checklist) |

## Honest limits

- The 100% number is on synthetic tickets written in normal support language, authored for this project. It is not a claim about real-world tickets.
- The 28% paraphrase number is the real limit of keyword rules: "Money was taken from my bank two times" contains no billing keyword, so the classifier misses it. The guardrail is that every miss was flagged low-confidence, held for a human, and the draft asked for detail instead of guessing.
- Urgent detection depends on urgent words being present. A calmly-worded emergency can be missed (0/5 on paraphrases). In production this needs an LLM classifier or a human scanning the queue, behind the same approval gate.
- The KB has 13 articles for a fictional product. Drafts can only say what the KB says — that is deliberate, it stops invented answers.
- Sending is simulated. Wiring to a real helpdesk/email is the n8n workflow's final node.

## What's in this repo

- `index.html` + `logic.js` — live demo. Full logic runs in the browser: submit a ticket, queue with status filters, classification score bars, KB citation, editable draft, approve/edit/reject/escalate, checklist, ticket history, stats.
- `logic.js` — core pipeline (classifier rules, KB, retrieval, drafting, checklist, human actions). Same file runs in Node for tests. No dependencies.
- `tests/test_set.json` — 50 labelled synthetic tickets. `tests/hard_set.json` — 25 paraphrase tickets.
- `tests/eval.js` — prints the measured numbers above. `tests/test_logic.js` — 21 flow tests.
- `workflow/n8n-workflow.json` — importable n8n version: webhook → classify → urgent branch/escalate → KB draft → human-approval Wait node → send + update ticket. Point the last node at your helpdesk.

## How to run

Demo: open the live link, or open `index.html` in a browser (no build, no server needed).

Tests (Node 18+):

```bash
node tests/test_logic.js   # 21 flow tests
node tests/eval.js         # accuracy, retrieval, checklist, paraphrase numbers
```

## Why human approval

Support automation fails in two ways: it sends a wrong answer fast, or it promises something the company never approved. This design removes both. The system does the repetitive work — classify, retrieve, draft, check. A human makes the one decision that matters: send, edit, or reject. That is also why the accuracy numbers can be honest: a miss becomes a flagged ticket for a human, not a wrong email to a customer.

Built by Zubair Ali — AI Automation Specialist, AI Agents for Healthcare (n8n, LangGraph, WhatsApp chatbots). 2nd-year Pharm-D, SMBBMU Larkana.
