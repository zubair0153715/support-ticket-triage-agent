// Flow tests: submit -> classify -> draft -> human approve/edit/reject/escalate.
// `node tests/test_logic.js`
const T = require("../logic.js");
let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name); }
}

// 1. Seeded set size + synthetic labelling
check("24 seeded synthetic tickets", T.SEED_TICKETS.length === 24 && T.SEED_TICKETS.every(t => t.synthetic));

// 2. Billing ticket: classified, KB cited, held for approval, NOT sent
let t = T.triage({ id: "X1", customer: "Test (synthetic)", text: "I was charged twice, I need a refund.", synthetic: true });
check("billing classified", t.category === "billing");
check("draft cites KB-01", t.draft.includes("[KB-01]"));
check("held for human approval (no auto-send)", t.status === "awaiting-approval");

// 3. Approve -> sent
T.approve(t);
check("approve moves to sent", t.status === "sent" && t.history.some(h => h.includes("Approved by human")));

// 4. Edit then approve keeps human text
let t2 = T.triage({ id: "X2", customer: "Test (synthetic)", text: "How do I export my data to CSV?", synthetic: true });
check("how-to classified", t2.category === "how-to");
T.approve(t2, "Hi Test,\n\nEdited by a human.\n\nBest regards,\nSupport Team");
check("edited draft is what gets sent", t2.status === "sent" && t2.draft.includes("Edited by a human"));

// 5. Reject discards draft, never sent
let t3 = T.triage({ id: "X3", customer: "Test (synthetic)", text: "The app keeps crashing with a blank screen.", synthetic: true });
check("technical classified", t3.category === "technical");
T.reject(t3);
check("reject -> rejected, not sent", t3.status === "rejected");

// 6. Urgent escalates immediately, draft held, priority P1
let t4 = T.triage({ id: "X4", customer: "Test (synthetic)", text: "URGENT: production is down, all users cannot work.", synthetic: true });
check("urgent classified + escalated immediately", t4.category === "urgent" && t4.status === "escalated" && t4.priority === "P1");
check("urgent draft states escalation", /escalated as priority P1/.test(t4.draft));
check("urgent still needs human approval to send", t4.status !== "sent");

// 7. Human can escalate a normal ticket
let t5 = T.triage({ id: "X5", customer: "Test (synthetic)", text: "I cannot log in, locked out of my account.", synthetic: true });
check("account classified", t5.category === "account");
T.escalate(t5);
check("human escalation works", t5.status === "escalated" && t5.priority === "P1");

// 8. Unknown ticket: low confidence, asks for detail, no invented answer claim
let t6 = T.triage({ id: "X6", customer: "Test (synthetic)", text: "Something feels off with the thing from yesterday.", synthetic: true });
check("unknown ticket is low confidence", t6.lowConfidence === true);
check("low-confidence draft asks for detail", /more detail/.test(t6.draft));

// 9. Confidence + scores are exposed for the dashboard
const cls = T.classify("My invoice is wrong and I was overcharged.");
check("scores for all 5 categories", Object.keys(cls.scores).length === 5);
check("confidence between 0 and 1", cls.confidence > 0 && cls.confidence <= 1);

// 10. Checklist runs and forbids unapproved promises
check("checklist has 7 checks", t.checklist.total === 7);
check("no draft promises a refund", T.SEED_TICKETS.every(s =>
  !/guarantee|we will refund/i.test(T.triage(s).draft)));

// 11. Every seeded ticket triages without auto-send
check("no seeded ticket auto-sends", T.SEED_TICKETS.every(s => T.triage(s).status !== "sent"));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
