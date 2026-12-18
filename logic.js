// Support Ticket Triage Agent — core logic (browser + Node, no dependencies).
// Honest design: rule-based keyword classifier + keyword-overlap KB retrieval.
// No LLM is used. No draft is ever auto-sent; a human must approve.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Triage = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var CATEGORIES = ["billing", "technical", "urgent", "account", "how-to"];

  // Weighted keyword rules. Phrases score higher than single words.
  var RULES = {
    billing: [
      ["double charged", 4], ["charged twice", 4], ["card declined", 4],
      ["refund", 3], ["invoice", 3], ["overcharged", 3], ["billing", 3],
      ["payment failed", 3], ["receipt", 2], ["charged", 2], ["charge", 2],
      ["payment", 2], ["bill", 2], ["price", 1], ["cost", 1], ["plan upgrade", 2],
      ["subscription fee", 3], ["vat", 2], ["tax invoice", 3]
    ],
    technical: [
      ["error message", 3], ["blank screen", 3], ["not working", 3],
      ["fails to load", 3], ["keeps crashing", 4], ["crash", 3], ["crashes", 3],
      ["bug", 3], ["broken", 2], ["glitch", 3], ["freezes", 3], ["frozen", 2],
      ["sync", 2], ["upload fails", 3], ["download fails", 3], ["timeout", 3],
      ["500 error", 4], ["not loading", 3], ["stuck", 1], ["slow", 1],
      ["does not save", 3], ["won't save", 3], ["app closes", 3]
    ],
    urgent: [
      ["production is down", 5], ["system is down", 5], ["service is down", 5],
      ["data loss", 5], ["lost all our data", 5], ["security breach", 5],
      ["hacked", 4], ["outage", 4], ["entire team", 3], ["all users", 3],
      ["urgent", 3], ["emergency", 4], ["immediately", 2], ["asap", 3],
      ["right now", 2], ["critical", 3], ["cannot work", 3], ["can't work", 3],
      ["losing customers", 3], ["deadline today", 2]
    ],
    account: [
      ["password", 3], ["reset my password", 4], ["log in", 3], ["login", 3],
      ["sign in", 3], ["two-factor", 3], ["2fa", 3], ["locked out", 3],
      ["change my email", 3], ["delete my account", 4], ["close my account", 4],
      ["username", 2], ["profile", 1], ["permissions", 2], ["access denied", 2],
      ["account", 1], ["verify my identity", 3], ["deactivate", 3]
    ],
    "how-to": [
      ["how do i", 4], ["how to", 4], ["how can i", 4], ["where can i", 3],
      ["where do i", 3], ["steps to", 3], ["guide", 2], ["tutorial", 3],
      ["set up", 2], ["configure", 2], ["export", 2], ["invite my team", 3],
      ["add a teammate", 3], ["change notifications", 3], ["notification settings", 3],
      ["is it possible to", 2], ["can i change", 2]
    ]
  };

  // Critical phrases force the urgent route regardless of other scores.
  var CRITICAL = ["production is down", "system is down", "service is down",
    "data loss", "lost all our data", "security breach", "outage"];

  // Small knowledge base. Drafts may only use text from here, and must cite it.
  var KB = [
    { id: "KB-01", title: "Refunds and double charges", category: "billing",
      keywords: "refund double charged charged twice overcharged money back duplicate charge",
      body: "If you were charged twice for the same period, we can review both charges and refund the duplicate to the original payment method. Refunds usually appear within 5 to 10 business days, depending on your bank." },
    { id: "KB-02", title: "Invoices and receipts", category: "billing",
      keywords: "invoice receipt vat tax billing history download invoice",
      body: "You can download any invoice or receipt from Settings, then Billing, then Invoice history. Each invoice shows the amount, date, and tax details for your records." },
    { id: "KB-03", title: "Failed or declined payments", category: "billing",
      keywords: "payment failed card declined payment method update card billing retry",
      body: "When a payment fails, we retry it automatically over the next few days. You can also update your payment method in Settings, then Billing, and the next retry will use the new card." },
    { id: "KB-04", title: "App crashes and blank screens", category: "technical",
      keywords: "crash crashes blank screen app closes freezes frozen glitch error",
      body: "Please update the app to the latest version, then restart it. If the crash or blank screen continues, tell us your device model and app version so we can reproduce the problem." },
    { id: "KB-05", title: "Sync and upload problems", category: "technical",
      keywords: "sync upload fails not syncing stuck download timeout files",
      body: "Sync problems are often caused by a weak connection or a very large file. Please check your connection, keep the app open for a few minutes, and tell us the file size if the upload still fails." },
    { id: "KB-06", title: "Errors when saving or loading", category: "technical",
      keywords: "error message 500 error not loading fails to load does not save won't save broken",
      body: "If a page fails to load or your work does not save, please copy the exact error message and the time it happened. That helps us find the fault in our logs quickly." },
    { id: "KB-07", title: "Password reset and login help", category: "account",
      keywords: "password reset log in login sign in locked out forgot password",
      body: "You can reset your password from the sign-in page by choosing Forgot password. The reset link is valid for 60 minutes. If you are locked out after several attempts, wait 15 minutes and try again." },
    { id: "KB-08", title: "Two-factor authentication", category: "account",
      keywords: "two-factor 2fa authenticator code verify identity security code",
      body: "Two-factor authentication can be managed in Settings, then Security. If you lost your authenticator device, we must verify your identity before we can reset two-factor access." },
    { id: "KB-09", title: "Changing email, profile, or closing an account", category: "account",
      keywords: "change email profile username delete account close account deactivate permissions",
      body: "You can change your email and profile details in Settings, then Account. Closing an account is permanent and deletes your data after a 30-day grace period, so please export anything you need first." },
    { id: "KB-10", title: "Exporting your data", category: "how-to",
      keywords: "export download data csv report backup how to export",
      body: "To export your data, go to Settings, then Data, then Export. Choose CSV or JSON. Large exports are prepared in the background and we email you a download link when the file is ready." },
    { id: "KB-11", title: "Inviting teammates and setting permissions", category: "how-to",
      keywords: "invite team teammate add user permissions roles set up workspace",
      body: "Workspace admins can invite teammates from Settings, then Team, then Invite. Each invite lets you choose a role: Admin, Editor, or Viewer. The invited person gets an email to join." },
    { id: "KB-12", title: "Notification settings", category: "how-to",
      keywords: "notifications notification settings email alerts configure reminders",
      body: "You can control email and in-app notifications in Settings, then Notifications. Changes apply immediately to your account only, not to your whole team." },
    { id: "KB-13", title: "Outages, data loss, and security incidents", category: "urgent",
      keywords: "outage down data loss security breach hacked emergency critical all users",
      body: "For a service outage, suspected data loss, or a security incident, a senior support engineer takes over immediately. Please do not delete or change anything in the account until we confirm the next step with you." }
  ];

  // 24 seeded SYNTHETIC tickets. No real person, no real company.
  var SEED_TICKETS = [
    ["Ayesha (synthetic)", "I was charged twice this month and I need a refund for the duplicate charge."],
    ["Bilal (synthetic)", "Where can I download my invoice for last month? I need the VAT receipt."],
    ["Chen (synthetic)", "My card declined and the payment failed. How do I update my payment method?"],
    ["Dana (synthetic)", "The app keeps crashing when I open reports. It shows a blank screen."],
    ["Omar (synthetic)", "Upload fails every time for large files. Sync is stuck at 90 percent."],
    ["Priya (synthetic)", "I get a 500 error when I save. The page is not loading at all."],
    ["Sara (synthetic)", "I forgot my password and I am locked out. The reset email never arrived."],
    ["Tom (synthetic)", "I lost my phone and cannot get my two-factor code. I need 2FA reset."],
    ["Mina (synthetic)", "How do I change my email address on my account?"],
    ["Leo (synthetic)", "How to export all my data to CSV?"],
    ["Fatima (synthetic)", "How can I invite my team and set permissions for each person?"],
    ["Ivan (synthetic)", "Where do I change notification settings? I get too many email alerts."],
    ["Noor (synthetic)", "URGENT: production is down and all users cannot work. This is an emergency."],
    ["Kofi (synthetic)", "We have data loss. We lost all our data after the update. Critical."],
    ["Lena (synthetic)", "Possible security breach. Someone hacked our admin account. Act immediately."],
    ["Hassan (synthetic)", "My subscription fee went up. Can you explain the price change on my bill?"],
    ["Grace (synthetic)", "The app freezes and then closes. This bug started yesterday."],
    ["Yusuf (synthetic)", "Please delete my account and all my data."],
    ["Anna (synthetic)", "How do I set up a new workspace for my department?"],
    ["Ravi (synthetic)", "My payment was charged but my plan did not upgrade. I need help with billing."],
    ["Zoe (synthetic)", "I cannot log in. It says access denied even with the right password."],
    ["Ali (synthetic)", "The dashboard is slow and sometimes shows an error message when loading."],
    ["Marta (synthetic)", "Is it possible to export a monthly report automatically?"],
    ["Sam (synthetic)", "Service is down for the entire team right now. We are losing customers."]
  ].map(function (t, i) {
    return { id: "T-" + (1001 + i), customer: t[0], text: t[1], synthetic: true };
  });

  function normalize(s) { return " " + String(s || "").toLowerCase().replace(/\s+/g, " ") + " "; }

  function classify(text) {
    var t = normalize(text), scores = {}, hits = {};
    CATEGORIES.forEach(function (c) {
      scores[c] = 0; hits[c] = [];
      RULES[c].forEach(function (r) {
        if (t.indexOf(r[0]) !== -1) { scores[c] += r[1]; hits[c].push(r[0]); }
      });
    });
    var critical = CRITICAL.some(function (p) { return t.indexOf(p) !== -1; });
    var ranked = CATEGORIES.slice().sort(function (a, b) { return scores[b] - scores[a]; });
    var category = ranked[0];
    if (critical || scores.urgent >= 6) category = "urgent";
    if (scores[category] === 0) category = "how-to"; // safe fallback: ask, don't guess
    var top = scores[category];
    var second = Math.max.apply(null, CATEGORIES.filter(function (c) { return c !== category; })
      .map(function (c) { return scores[c]; }));
    // Confidence: share of evidence, damped when evidence is thin.
    var confidence = top === 0 ? 0.25
      : Math.round(100 * (top / (top + second + 1.5)) * Math.min(1, 0.55 + top / 10)) / 100;
    return {
      category: category, scores: scores, hits: hits, confidence: confidence,
      priority: category === "urgent" ? "P1" : (scores.urgent > 0 ? "P2" : "P3"),
      escalate: category === "urgent",
      lowConfidence: confidence < 0.45
    };
  }

  var STOP = { the:1, a:1, an:1, i:1, my:1, me:1, to:1, of:1, and:1, is:1, it:1, in:1,
    on:1, for:1, when:1, can:1, do:1, how:1, please:1, this:1, that:1, with:1, not:1 };
  function tokens(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/)
      .filter(function (w) { return w.length > 2 && !STOP[w]; });
  }

  // Keyword-overlap retrieval over the KB (simple TF-IDF style scoring).
  function retrieve(text, category) {
    var q = tokens(text), df = {};
    KB.forEach(function (a) {
      var seen = {};
      tokens(a.title + " " + a.keywords + " " + a.body).forEach(function (w) { seen[w] = 1; });
      Object.keys(seen).forEach(function (w) { df[w] = (df[w] || 0) + 1; });
    });
    var scored = KB.map(function (a) {
      var kw = tokens(a.keywords), title = tokens(a.title), body = tokens(a.body), s = 0;
      q.forEach(function (w) {
        var idf = Math.log(1 + KB.length / (1 + (df[w] || 0)));
        if (kw.indexOf(w) !== -1) s += 3 * idf;
        if (title.indexOf(w) !== -1) s += 2 * idf;
        if (body.indexOf(w) !== -1) s += 1 * idf;
      });
      if (a.category === category) s *= 1.35; // category prior, not a hard filter
      return { article: a, score: Math.round(s * 100) / 100 };
    }).sort(function (a, b) { return b.score - a.score; });
    return scored;
  }

  var OPENERS = {
    billing: "Thank you for writing in. I am sorry about the billing problem.",
    technical: "Thank you for reporting this. I am sorry the product is not working as it should.",
    urgent: "Thank you for alerting us. We are treating this as urgent and a senior support engineer is taking over now.",
    account: "Thank you for writing in. I can help with your account.",
    "how-to": "Thank you for writing in. Here is how to do that."
  };

  function draftReply(ticket, cls, kbHit) {
    var name = String(ticket.customer || "there").replace(/\s*\(synthetic\)/i, "");
    var lines = ["Hi " + name + ",", "", OPENERS[cls.category], ""];
    if (kbHit && kbHit.score > 0) {
      lines.push(kbHit.article.body);
      lines.push("");
      lines.push("Source: [" + kbHit.article.id + "] " + kbHit.article.title + ".");
    } else {
      lines.push("I do not have a confirmed answer for this yet, so I am passing your ticket to a specialist instead of guessing.");
    }
    lines.push("");
    if (cls.escalate) {
      lines.push("Your ticket has been escalated as priority P1. We will update you here as soon as the senior engineer confirms the next step.");
    } else if (cls.lowConfidence) {
      lines.push("To make sure I solve the right problem, could you add a little more detail? A screenshot or the exact message you see would help.");
    } else {
      lines.push("Please try this and reply here if it does not fix the problem. We will keep your ticket open until you confirm.");
    }
    lines.push("", "Best regards,", "Support Team");
    return lines.join("\n");
  }

  // Draft quality checklist — run on every draft, shown in the dashboard.
  function checkDraft(draft, cls, kbHit) {
    var words = draft.split(/\s+/).filter(Boolean).length;
    var checks = [
      { name: "Cites a knowledge-base article", pass: /\[(KB-\d+)\]/.test(draft) || (kbHit && kbHit.score === 0) },
      { name: "Has greeting and sign-off", pass: /^Hi /.test(draft) && /Support Team/.test(draft) },
      { name: "Length 40-180 words", pass: words >= 40 && words <= 180 },
      { name: "No unapproved promise (refund/guarantee)", pass: !/guarantee|we will refund|full refund is approved/i.test(draft) },
      { name: "Urgent tickets state escalation", pass: !cls.escalate || /escalated as priority P1/.test(draft) },
      { name: "Low confidence asks for detail", pass: !cls.lowConfidence || cls.escalate || /more detail/.test(draft) },
      { name: "No auto-send: human approval required", pass: true }
    ];
    return { checks: checks, passed: checks.filter(function (c) { return c.pass; }).length,
             total: checks.length, words: words };
  }

  // Full pipeline for one ticket. Status starts at "awaiting-approval"
  // (or "escalated" for urgent). It can NEVER reach "sent" here.
  function triage(ticket) {
    var cls = classify(ticket.text);
    var hits = retrieve(ticket.text, cls.category);
    var draft = draftReply(ticket, cls, hits[0]);
    return {
      id: ticket.id, customer: ticket.customer, text: ticket.text, synthetic: !!ticket.synthetic,
      category: cls.category, confidence: cls.confidence, priority: cls.priority,
      scores: cls.scores, hits: cls.hits, lowConfidence: cls.lowConfidence,
      kb: hits[0].article, kbScore: hits[0].score, kbAlternatives: hits.slice(1, 3),
      draft: draft, checklist: checkDraft(draft, cls, hits[0]),
      status: cls.escalate ? "escalated" : "awaiting-approval",
      history: [
        "Ticket received",
        "Classified as " + cls.category + " (" + Math.round(cls.confidence * 100) + "% confidence)",
        "Draft written from [" + hits[0].article.id + "] " + hits[0].article.title,
        cls.escalate ? "ESCALATED to senior support (P1) — draft held for senior approval"
                     : "Held for human approval — nothing sent"
      ]
    };
  }

  // Human actions. These are the ONLY ways a ticket changes state after triage.
  function approve(t, editedDraft) {
    if (t.status === "sent" || t.status === "rejected") return t;
    if (editedDraft && editedDraft.trim() && editedDraft !== t.draft) {
      t.draft = editedDraft; t.history.push("Draft edited by human reviewer");
    }
    t.status = "sent";
    t.history.push("Approved by human — reply sent (simulated in this demo)");
    return t;
  }
  function reject(t) {
    if (t.status === "sent") return t;
    t.status = "rejected";
    t.history.push("Rejected by human — draft discarded, ticket returned to queue");
    return t;
  }
  function escalate(t) {
    if (t.status === "sent") return t;
    t.status = "escalated"; t.priority = "P1";
    t.history.push("Escalated by human reviewer to senior support (P1)");
    return t;
  }

  return { CATEGORIES: CATEGORIES, KB: KB, SEED_TICKETS: SEED_TICKETS,
           classify: classify, retrieve: retrieve, draftReply: draftReply,
           checkDraft: checkDraft, triage: triage,
           approve: approve, reject: reject, escalate: escalate };
});
