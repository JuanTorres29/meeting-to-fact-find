// What the page works out by itself: formats, gaps, arithmetic and rules. No model here, so it follows every correction at once.
(function (root) {
  const BANDS = [60, 75, 80, 85, 90, 95];
  const STAGES = ["Enquiry", "Fact-find", "Research", "Recommendation", "Application", "Completion", "Follow-up"];
  const MONTHS = "January February March April May June July August September October November December".split(" ");

  const pounds = n => "£" + Math.round(n).toLocaleString("en-GB");
  const percent = n => (Math.abs(n - Math.round(n)) < 0.05 ? Math.round(n) : n.toFixed(1)) + "%";
  const day = s => {
    const [y, m, d] = s.split("-");
    return (d ? +d + " " : "") + MONTHS[m - 1] + " " + y;
  };
  const list = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
  const first = (s, up) => (up ? s[0].toUpperCase() : s[0].toLowerCase()) + s.slice(1);
  // The value on its own, and the value inside a sentence.
  const show = (field, value) => value === null || value === undefined ? "" : field.type === "money" ? pounds(value) : field.type === "date" ? day(value) : first(String(value), true);
  const small = s => s.replace(/^(an?|about|around|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/i, w => w.toLowerCase()).replace(/^my\b/i, "their");
  const inline = (field, value) => field.type === "text" ? small(String(value)) : field.type === "choice" ? first(value, false) : show(field, value);

  // A case: {kind, held, applicants: [{name, speaking}], facts: {"price": {...}, "Daniel.salary": {...}}}
  const get = (c, id) => c.facts[id] ? c.facts[id].value : undefined;

  function sections(forms, template, c) {
    const has = id => c.facts[id] !== undefined;
    const row = (key, who, labels) => {
      const field = forms.fields[key], id = who ? who + "." + key : key, own = k => (who ? who + "." + k : k);
      if (field.only && field.only !== c.kind) return null;
      if (!has(id)) {
        if (field.optional) return null;
        if (field.work && !String(get(c, own("work_status")) || "Employed").startsWith(field.work)) return null;
        if (field.needs && (!has(own(field.needs)) || get(c, own(field.needs)) === "No")) return null;
        if (field.or && has(own(field.or))) return null;
      }
      return { id, key, who, field, label: (labels && labels[key]) || field.label };
    };
    const out = [];
    for (const s of template.sections) {
      if (s.only && s.only !== c.kind) continue;
      for (const who of s.person ? c.applicants.map(p => p.name) : [""]) {
        const rows = s.keys.map(k => row(k, who, s.labels)).filter(Boolean);
        if (rows.length) out.push({ title: s.title.replace("{name}", who), who, rows });
      }
    }
    return out;
  }

  // What is still missing: what they did not know and what never came up.
  function gaps(all, c) {
    const rows = all.flatMap(s => s.rows).map(r => ({ ...r, question: r.field.ask.replace("{name}", r.who) }));
    return { never: rows.filter(r => !c.facts[r.id]), unsure: rows.filter(r => c.facts[r.id] && c.facts[r.id].unknown) };
  }

  // The same gaps, as an adviser would ask for them in an email: the personal ones go together.
  function asks(g, c) {
    const rows = [...g.unsure, ...g.never], names = c.applicants.map(p => p.name), out = rows.filter(r => !r.who).map(r => r.question);
    const of = n => rows.filter(r => r.who === n), all = k => names.length > 1 && names.every(n => of(n).some(r => r.key === k));
    const line = (start, mine) => { if (mine.length) out.push(`${start}: ${list(mine.map(r => r.field.short))}.`); };
    line("For each of you", of(names[0]).filter(r => all(r.key)));
    for (const n of names) line(names.length > 1 ? `Only for ${n}` : "About you", of(n).filter(r => !all(r.key)));
    return out;
  }

  function figures(c) {
    const v = id => get(c, id), names = c.applicants.map(p => p.name), f = {};
    f.worth = c.kind === "purchase" ? v("price") : v("value");
    f.loan = c.kind === "purchase" ? (v("price") && v("deposit_total") ? v("price") - v("deposit_total") : undefined)
      : (v("balance") ? v("balance") + (v("extra_borrowing") || 0) : undefined);
    if (f.loan && f.worth) f.ltv = f.loan / f.worth * 100;
    const pay = names.map(n => v(n + ".salary") || v(n + ".profit_last"));
    if (pay.every(Boolean)) f.income = pay.reduce((a, b) => a + b, 0);
    if (f.loan && f.income) f.multiple = f.loan / f.income;
    const ages = names.map(n => v(n + ".age"));
    f.term = v("term_years") || (v("finish_age") && ages[0] ? v("finish_age") - ages[0] : undefined);
    f.ends = f.term && ages.every(Boolean) ? names.map((n, i) => ({ name: n, age: ages[i] + f.term })) : [];
    f.monthly = [["childcare", "childcare"], ["car_finance", "car finance"], ["loan", "a personal loan"]].filter(([k]) => v(k));
    f.out = f.monthly.reduce((t, [k]) => t + v(k), 0);
    return f;
  }

  // Points for the adviser to research, each with the answers behind it and, when it helps, a question for the lender.
  // They say what to check, never what a lender accepts or what to choose.
  function research(c) {
    const out = [], v = id => get(c, id), f = figures(c), speaker = (c.applicants.find(p => p.speaking) || c.applicants[0]).name;
    const add = (key, title, text, uses, lender) => out.push({ key, title, text, lender, uses: uses.filter(u => c.facts[u]) });
    if (f.ltv) {
      const base = c.kind === "purchase" ? ["price", "deposit_total"] : ["value", "balance", "extra_borrowing"], shown = percent(f.ltv);
      const band = BANDS.find(b => f.ltv <= b + 1e-9), close = band && band - f.ltv < 0.5, floor = band && pounds(Math.ceil(f.loan / band * 100 - 1e-6));
      const whose = c.kind === "purchase" ? "" : ` The ${pounds(f.worth)} is ${speaker}'s own estimate.`;
      if (close) add("ltv", `${shown} loan to value, at the edge of a band`, `The loan would be ${pounds(f.loan)}. If the home is valued below ${floor}, it goes over ${band}%.${whose}`, base,
        `What changes if the valuation comes in below ${floor}? The loan is ${pounds(f.loan)}, which is ${shown} of ${c.kind === "purchase" ? "the price" : "the client's own estimate"}.`);
      else add("ltv", `${shown} loan to value`, `A loan of ${pounds(f.loan)} on a home of ${pounds(f.worth)}.${whose}`, base);
    }
    const parts = ["deposit_savings", "deposit_gift"].map(v);
    if (v("deposit_total") && parts.every(Boolean) && parts[0] + parts[1] !== v("deposit_total")) add("deposit", "The deposit doesn't add up",
      `${pounds(parts[0])} of savings and a gift of ${pounds(parts[1])} make ${pounds(parts[0] + parts[1])}, not ${pounds(v("deposit_total"))}.`, ["deposit_total", "deposit_savings", "deposit_gift"]);
    if (v("offer_accepted") !== "Yes" && v("price") && c.facts.offer_accepted) add("offer", "The offer isn't accepted yet", `The figures use ${pounds(v("price"))}. Check them again when the seller answers.`, ["offer_accepted", "price"]);
    for (const p of c.applicants.filter(p => p.name !== speaker)) add("absent:" + p.name, `${p.name} wasn't in the meeting`, `${speaker} answered for both. Confirm ${p.name}'s answers with ${p.name}.`,
      Object.keys(c.facts).filter(id => id.startsWith(p.name + ".")));
    for (const { name } of c.applicants) {
      const id = k => name + "." + k, w = k => v(id(k));
      if (w("probation_until")) {
        const by = v("move_by"), late = by && w("probation_until") >= by.slice(0, 7);
        add("probation:" + name, `${name} is on probation until ${day(w("probation_until"))}`, "Check how each lender treats a job that has just started." +
          (late ? ` The probation ends after ${day(by)}, the date they need to move by, so they can't wait for it.` : ""), [id("probation_until"), id("time_in_work"), "move_by"],
          `Do you accept an applicant who is on probation until ${day(w("probation_until"))}?${by ? ` They need to complete by ${day(by)}.` : ""}`);
      }
      if (w("overtime") && w("salary")) {
        const year = w("overtime") * 12;
        add("overtime:" + name, `Overtime is ${Math.round(year / (year + w("salary")) * 100)}% of ${name}'s pay`, `${pounds(w("overtime"))} a month on top of ${pounds(w("salary"))} a year. Check how much of it each lender counts.`,
          [id("overtime"), id("salary")], `How much of regular overtime do you count? It is about ${pounds(w("overtime"))} a month on a basic salary of ${pounds(w("salary"))}.`);
      }
      if (w("profit_last") && w("profit_before")) {
        const change = Math.round((w("profit_last") / w("profit_before") - 1) * 100);
        add("profit:" + name, `${name}'s profit ${change < 0 ? "fell" : "rose"} ${Math.abs(change)}% in a year`,
          `${pounds(w("profit_before"))}, then ${pounds(w("profit_last"))}: ${pounds((w("profit_last") + w("profit_before")) / 2)} on average. Check which figure each lender uses.`, [id("profit_last"), id("profit_before")],
          `Which income do you use for a self-employed client, the last year or an average? The last two net profits are ${pounds(w("profit_before"))} and ${pounds(w("profit_last"))}.`);
      }
      if (c.facts[id("missed")] && c.facts[id("missed")].unknown) add("credit:" + name, `${name}'s credit history isn't known yet`, `Get ${name}'s credit report before researching lenders.`, [id("missed"), id("missed_detail")]);
      if (w("missed") === "Yes") {
        const words = w("missed_detail") ? `“${c.facts[id("missed_detail")].quote.replace(/[.,;]$/, "")}”` : "";
        add("credit:" + name, `${name} has a payment problem on record`, `${words ? `In the client's words: ${words}. ` : ""}Check what each lender accepts.`, [id("missed"), id("missed_detail")],
          `Do you accept this on a credit record?${words ? ` In the client's words: ${words}.` : ""}`);
      }
    }
    if (v("deposit_gift")) {
      const back = v("gift_repayable") === "Yes", part = `${pounds(v("deposit_gift"))}${v("deposit_total") ? ` of the ${pounds(v("deposit_total"))}` : ""}`;
      add("gift", back ? "Part of the deposit has to be repaid" : "Part of the deposit is a gift", back ? `${part} is lent, not given. Check which lenders accept it and how they count the repayments.` : `${part}. Check what each lender asks for from whoever gives it.`,
        ["deposit_gift", "gift_from", "gift_repayable"], back ? `Do you accept a deposit if ${pounds(v("deposit_gift"))} of it has to be repaid?` : `What do you need from the people who give ${pounds(v("deposit_gift"))} of the deposit?`);
    }
    if (f.ends.some(e => e.age > 65)) add("age", `${list(f.ends.map(e => `${e.name} would be ${e.age}`))} at the end`,
      `That is with a term of ${f.term} years. ${f.ends.every(e => v(e.name + ".retire_age")) ? "Compare it with the age they plan to retire." : "The form doesn't have the age they plan to retire."} Check each lender's maximum age.`,
      ["term_years", "finish_age", ...c.applicants.map(p => p.name + ".age")], `What is your maximum age at the end of the term? With ${f.term} years, they would be ${list(f.ends.map(e => String(e.age)))}.`);
    if (f.monthly.length > 1) add("outgoings", `${pounds(f.out)} a month already goes out`,
      `${list(f.monthly.map(([k, label]) => `${pounds(v(k))} for ${label}`))}.${c.applicants.some(p => v(p.name + ".student_loan") === "Yes") ? " There is also a student loan, with no figure yet." : ""}`,
      [...f.monthly.map(([k]) => k), ...c.applicants.map(p => p.name + ".student_loan")], v("childcare") ? `How do you count ${pounds(v("childcare"))} a month of childcare?` : undefined);
    if (v("tenure") === "Leasehold") add("lease", "The property is leasehold", "Check the years left, the ground rent and the service charge against each lender's rules.", ["tenure"], "What is the shortest lease you accept?");
    if (c.facts.exit_charge && c.facts.exit_charge.unknown) add("exit", "The early repayment charge isn't known", `${v("deal_ends") ? `The current rate ends in ${day(v("deal_ends"))}. ` : ""}The offer letter has the figure.`, ["exit_charge", "deal_ends"]);
    if (v("extra_borrowing")) add("extra", `${pounds(v("extra_borrowing"))} more than the current balance`, `${v("extra_purpose") ? `Reason given: ${v("extra_purpose")}. ` : ""}Check that each lender accepts it.`, ["extra_borrowing", "extra_purpose"],
      `Do you accept ${pounds(v("extra_borrowing"))} of additional borrowing${v("extra_purpose") ? `? The reason is: ${v("extra_purpose")}.` : "?"}`);
    return out;
  }

  // A date some months earlier, to remember a rate before it ends.
  function before(date, months) {
    const [y, m, d = 1] = date.split("-").map(Number), last = new Date(Date.UTC(y, m - months, 0)).getUTCDate(), t = new Date(Date.UTC(y, m - 1 - months, Math.min(d, last)));
    return t.toISOString().slice(0, 10);
  }

  // The documents have a fixed wording and the form puts the facts in, so a sentence only appears when its answers are there. Where there is a
  // list, the first sentence that can be completed is used. "(offer_accepted=Yes)" is a condition, "*" is each applicant and "[one|many]"
  // depends on how many there are. What comes from the adviser's choice is always shown, even while it is empty.
  function compose(doc, c, worked) {
    const names = c.applicants.map(p => p.name), single = names.length === 1, known = id => !!c.facts[id] && !c.facts[id].unknown;
    const call = n => !doc.anonymous ? n : single ? "my client" : `the ${n === names[0] ? "first" : "second"} applicant`;
    const own = { clients: list(names), speaker: c.speaker, adviser: c.adviser, date: day(c.held) };
    const put = (s, n) => s.replace(/\[([^|\]]*)\|([^\]]*)\]/g, (_, one, many) => single ? one : many)
      .replace(/(?<!\{)\{(\w+)\}(?!\})/g, (_, k) => k === "name" ? call(n) : k === "Name" ? first(call(n), true) : own[k]);
    const ready = id => id === "=loan" || id === "=ltv" ? !!worked[id] : id[0] === "=" || known(id);
    const holds = ([id, want]) => want === "?" ? !!c.facts[id] && !!c.facts[id].unknown : known(id) && (get(c, id) === want || get(c, id) === get(c, want));
    const sentence = (options, n) => {
      for (const s of [].concat(options)) {
        const [, when, text] = /^(?:\(([^)]+)\) )?(.*)$/.exec(s.replaceAll("*", n)), tests = when ? when.split(", ").map(t => t.split("=")) : [];
        if (!tests.every(holds) || ![...text.matchAll(/\{\{([^}]+)\}\}/g)].every(m => ready(m[1]))) continue;
        const an = (all, id) => known(id) && /^[aeiou](?!ne\b)/i.test(get(c, id)) ? "an " : all;
        return { text: put(text, n).replace(/\ba (?=\{\{([^}]+)\}\})/g, an), uses: tests.map(t => t[0]) };
      }
    };
    return doc.parts.filter(p => !p.only || p.only === c.kind).flatMap((p, i) => (p.person ? names : [""]).map(n => {
      const said = (p.say || []).flatMap(o => (p.person ? [n] : JSON.stringify(o).includes("*") ? names : [""]).map(x => sentence(o, x))).filter(Boolean);
      return { key: i + n, h: p.h && put(p.h, n), list: p.list, needs: p.needs, p: p.say ? said.map(s => s.text).join(" ") : p.p && put(p.p, n), uses: said.flatMap(s => s.uses) };
    })).filter(p => p.list || p.p);
  }

  // The one thing to do now. "n" counts what is left at this stage; "go" is the tab where it is done, or "next" to move the case on.
  function step(stage, n) {
    const many = (k, one, more) => k === 1 ? one : more.replace("#", k), on = (text, go) => ({ text, go });
    if (stage === 1 && n.open) return on(many(n.open, "Confirm one answer", "Confirm # answers"), "form");
    if (stage === 1 && n.gaps && !n.email) return on(`Approve the email that asks for the ${many(n.gaps, "missing answer", "# missing answers")}`, "drafts:1");
    if (stage === 2 && n.points) return on(many(n.points, "Write what you found on one point", "Write what you found on # points"), "research");
    if ((stage === 2 || stage === 3) && !n.choice) return on("Record the mortgage you chose", "research");
    if (stage === 3 && !n.letter) return on("Approve the recommendation letter", "drafts:3");
    if (stage === 4 && n.papers) return on(many(n.papers, "Collect one thing from the client", "Collect # things from the client"), "tasks");
    if (stage === 5 && !n.message) return on(n.choice ? "Approve the completion message" : "Record the mortgage you chose", n.choice ? "drafts:4" : "research");
    if (stage === 6) return on(n.renewal ? `Contact the client by ${day(n.renewal)}` : "Record when the chosen rate ends", n.renewal ? "tasks" : "research");
    return on(`Move to ${STAGES[stage + 1].toLowerCase()}`, "next");
  }

  const api = { STAGES, pounds, percent, day, list, show, inline, get, sections, gaps, asks, figures, research, before, compose, step };
  if (typeof module !== "undefined") module.exports = api; else root.logic = api;
})(typeof self !== "undefined" ? self : this);
