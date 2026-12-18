// Evaluation: run the classifier + KB retrieval + draft checklist on the
// labelled synthetic test set and print real numbers. `node tests/eval.js`
const T = require("../logic.js");
const set = require("./test_set.json");

let correct = 0, kbTotal = 0, kbCorrect = 0, checklistFull = 0;
const perCat = {}, confusion = [];
let urgentTotal = 0, urgentCaught = 0, falseUrgent = 0, confSum = 0, confCorrectSum = 0;
const t0 = Date.now();

set.forEach((item, i) => {
  const r = T.triage({ id: "E-" + i, customer: "Test (synthetic)", text: item.text, synthetic: true });
  perCat[item.label] = perCat[item.label] || { n: 0, ok: 0 };
  perCat[item.label].n++;
  confSum += r.confidence;
  if (r.category === item.label) { correct++; perCat[item.label].ok++; confCorrectSum += r.confidence; }
  else confusion.push({ text: item.text, expected: item.label, got: r.category, confidence: r.confidence });
  if (item.label === "urgent") { urgentTotal++; if (r.category === "urgent" && r.status === "escalated") urgentCaught++; }
  if (item.label !== "urgent" && r.category === "urgent") falseUrgent++;
  if (item.kb) { kbTotal++; if (r.kb.id === item.kb) kbCorrect++; }
  if (r.checklist.passed === r.checklist.total) checklistFull++;
  if (r.status === "sent") throw new Error("AUTO-SEND BUG: ticket sent without human approval");
});
const ms = Date.now() - t0;

console.log("=== Support Ticket Triage — evaluation on labelled synthetic test set ===");
console.log(`Test tickets: ${set.length} (10 per category, synthetic, authored for this project)`);
console.log(`Classification accuracy: ${correct}/${set.length} = ${(100 * correct / set.length).toFixed(1)}%`);
Object.keys(perCat).sort().forEach(c =>
  console.log(`  ${c}: ${perCat[c].ok}/${perCat[c].n}`));
console.log(`Urgent recall (escalated immediately): ${urgentCaught}/${urgentTotal}`);
console.log(`False urgent escalations: ${falseUrgent}`);
console.log(`KB retrieval top-1 (where expected article labelled): ${kbCorrect}/${kbTotal} = ${(100 * kbCorrect / kbTotal).toFixed(1)}%`);
console.log(`Drafts passing full quality checklist: ${checklistFull}/${set.length}`);
console.log(`Mean confidence: ${(100 * confSum / set.length).toFixed(1)}% (correct ones: ${(100 * confCorrectSum / Math.max(correct,1)).toFixed(1)}%)`);
console.log(`Auto-sent without human approval: 0 (checked in code)`);
console.log(`Time: ${ms} ms for ${set.length} tickets (${(ms / set.length).toFixed(2)} ms/ticket, classify+retrieve+draft+checklist)`);
if (confusion.length) {
  console.log("Misclassified:");
  confusion.forEach(c => console.log(`  expected=${c.expected} got=${c.got} conf=${c.confidence} :: ${c.text}`));
}

// Hard paraphrase set: same intents, deliberately different words from the
// rule vocabulary. This is where a keyword classifier is expected to fail —
// the guardrail question is whether it flags low confidence instead of
// confidently sending a wrong reply.
const hard = require("./hard_set.json");
let hOk = 0, hMiss = 0, hMissFlagged = 0, hUrgent = 0, hUrgentCaught = 0;
hard.forEach((item, i) => {
  const r = T.triage({ id: "H-" + i, customer: "Test (synthetic)", text: item.text, synthetic: true });
  if (r.category === item.label) hOk++;
  else { hMiss++; if (r.lowConfidence) hMissFlagged++; }
  if (item.label === "urgent") { hUrgent++; if (r.category === "urgent") hUrgentCaught++; }
  if (r.status === "sent") throw new Error("AUTO-SEND BUG on hard set");
});
console.log("\n=== Hard paraphrase set (synthetic, words deliberately unlike the rules) ===");
console.log(`Classification accuracy: ${hOk}/${hard.length} = ${(100 * hOk / hard.length).toFixed(1)}%`);
console.log(`Misses flagged low-confidence for human review: ${hMissFlagged}/${hMiss}`);
console.log(`Urgent paraphrases caught: ${hUrgentCaught}/${hUrgent} (known limit — see README)`);
console.log(`Auto-sent without human approval: 0`);
