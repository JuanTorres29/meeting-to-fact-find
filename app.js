// The screen. The rules and the arithmetic are in logic.js; what was read from each meeting is in data.json.
const $ = s => document.querySelector(s), L = logic, audio = $("#audio"), KEY = "meeting-to-fact-find";
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const clock = t => Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
const now = () => new Date().toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const tick = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5"/></svg>`;
const smooth = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
const CHOICE = [["lender", "Lender", ""], ["product", "Mortgage", "Five-year fixed rate"], ["until", "Rate ends", ""], ["reason", "Why this one, in your words", ""]];
const EMPTY = { "=lender": "lender", "=product": "mortgage", "=until": "date", "=renewal": "six months earlier", "=reason": "your reason" };

let data, S, iCase = 0, iTemplate = 0, tab = "form", iDoc = 0, editing = null, rate = 1;
let live = false, at = 0, reached = -1, seen = new Set(), taskCount = -1, stopAt = null;

const template = () => data.forms.templates[iTemplate];
const field = id => data.forms.fields[id.split(".").pop()];
const label = id => id.includes(".") ? id.split(".")[0] + "'s " + field(id).label.toLowerCase() : field(id).label;
const note = text => S.log.push([now(), text]);

/* Each case keeps its own state, in this browser */
const KEPT = ["facts", "tasks", "log", "approved", "edits", "findings", "choice", "stage"];
const start = c => ({ ...structuredClone(c), confirmed: new Set(), approved: {}, edits: {}, findings: {}, choice: null, stage: 1 });
function store() {
  const cases = data.states.map(s => ({ ...Object.fromEntries(KEPT.map(k => [k, s[k]])), confirmed: [...s.confirmed] }));
  try { localStorage.setItem(KEY, JSON.stringify({ made: data.made, cases })); } catch { /* the browser doesn't allow it: the page works the same */ }
}
function recall() {
  try {
    const old = JSON.parse(localStorage.getItem(KEY));
    if (old && old.made === data.made) old.cases.forEach((o, i) => Object.assign(data.states[i], o, { confirmed: new Set(o.confirmed) }));
  } catch { /* nothing saved */ }
}
function withdraw() {
  if (Object.keys(S.approved).length) note("Something changed, so the drafts need approval again");
  S.approved = {};
}

/* While the meeting plays, the page only knows what has been said so far */
function view() {
  const facts = {};
  for (const [id, f] of Object.entries(S.facts)) if (!live || f.typed || f.to <= at) facts[id] = f;
  return { kind: S.kind, held: S.held, applicants: S.applicants, speaker: S.speaker, adviser: S.adviser, facts };
}
const known = (c, id) => c.facts[id] && !c.facts[id].unknown;
const tasksNow = () => S.tasks.filter(t => !live || t.to === undefined || t.to <= at);

/* The list of cases */
function cases() {
  $(".cases").innerHTML = data.states.map((s, i) => {
    const rows = L.sections(data.forms, template(), s).flatMap(x => x.rows), done = rows.filter(r => known(s, r.id)).length;
    return `<button class="case" data-case="${i}" aria-current="${i === iCase}"><b>${esc(L.list(s.applicants.map(p => p.name)))}</b>
      <span>${esc(s.title)}, ${L.day(s.held).replace(/ (\w{3}).*/, " $1")}</span><span>${L.STAGES[s.stage]}, ${done} of ${rows.length} answered</span>
      <span class="steps" aria-hidden="true">${L.STAGES.map((_, k) => `<i class="${k <= s.stage ? "on" : ""}"></i>`).join("")}</span></button>`;
  }).join("");
}

/* The meeting */
function transcript() {
  const facts = Object.entries(S.facts).filter(([, f]) => f.first !== undefined);
  $(".talk").innerHTML = S.turns.map(t => {
    let html = "", open = "";
    for (let i = t.first; i <= t.last; i++) {
      const [text, , , sure] = S.words[i], ids = facts.filter(([, f]) => f.first <= i && i <= f.last).map(([id]) => id).join(" ");
      if (ids !== open) html += (open ? "</mark>" : "") + (i > t.first ? " " : "") + (ids ? `<mark data-ids="${esc(ids)}">` : "");
      else if (i > t.first) html += " ";
      open = ids;
      html += `<span${sure < .5 ? ' class="weak" title="The recording is not clear here"' : ""}>${esc(text)}</span>`;
    }
    return `<li class="turn ${t.who}"><h3>${esc(t.who === "adviser" ? S.adviser : S.speaker)}</h3><p>${html}${open ? "</mark>" : ""}</p></li>`;
  }).join("");
  spans = [...document.querySelectorAll(".talk span")];
  const end = S.words[S.words.length - 1][2] + .6;
  $("#seek").max = end; $("#end").textContent = clock(end);
  $(".track div").innerHTML = facts.map(([, f]) => `<i style="left:${f.from / end * 100}%;width:${Math.max((f.to - f.from) / end * 100, .5)}%"></i>`).join("");
}
let spans = [];
const moment = f => f && f.from !== undefined ? `<button class="when" data-play="${f.from},${f.to},${f.first},${f.last}" aria-label="Hear it, at ${clock(f.from)}">${clock(f.from)}</button>` : "";

/* The case: stage, next step, figures and tabs */
function counts(c) {
  const all = L.sections(data.forms, data.forms.templates[0], c), g = L.gaps(all, c), ok = name => !!S.approved[name];
  return { open: all.flatMap(s => s.rows).filter(r => known(c, r.id) && !S.confirmed.has(r.id)).length, gaps: g.never.length + g.unsure.length,
    points: L.research(c).filter(p => !S.findings[p.key]).length, papers: S.tasks.filter(t => t.who === "Client" && !t.done).length, choice: !!S.choice,
    renewal: S.choice && S.choice.until && L.before(S.choice.until, 6), email: ok(1), letter: ok(3), message: ok(4) };
}
function head(c) {
  const f = L.figures(c), next = L.step(S.stage, counts(c));
  $("#stage").value = S.stage;
  $("#step").textContent = next.text; $("#step").dataset.step = next.go; $("#step").hidden = live;
  $("#export").textContent = tab === "drafts" ? "Export to Word" : "Export to CSV";
  $(".work").dataset.tab = tab;
  $(".paper").textContent = `${L.list(S.applicants.map(p => p.name))}, meeting of ${L.day(S.held)} with ${S.adviser}`;
  const self = S.applicants.some(p => c.facts[p.name + ".profit_last"]);
  $(".sums").innerHTML = [["Loan", f.loan && L.pounds(f.loan)], ["Loan to value", f.ltv && L.percent(f.ltv)], [self ? "Income, last year" : "Basic income", f.income && L.pounds(f.income)],
    ["Loan to income", f.multiple && f.multiple.toFixed(1) + "×"], ["Term", f.term && f.term + " years"]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b || "–"}</dd></div>`).join("");
  const all = L.sections(data.forms, template(), c), g = L.gaps(all, c);
  $(".tabs").innerHTML = [["form", "Fact-find", all.flatMap(s => s.rows).filter(r => known(c, r.id)).length], ["ask", "To ask", (live ? 0 : g.never.length) + g.unsure.length],
    ["research", "To research", L.research(c).length], ["tasks", "Tasks", tasksNow().filter(t => !t.done).length], ["drafts", "Drafts", data.documents.length], ["log", "History", ""]]
    .map(([k, name, n]) => `<button role="tab" id="tab-${k}" data-tab="${k}" aria-selected="${k === tab}">${name} <b>${n}</b></button>`).join("");
}

/* One line of the form */
function editor(id) {
  const f = field(id), v = S.facts[id] && S.facts[id].value, options = f.options || (f.type === "yesno" ? ["Yes", "No"] : null);
  const input = options ? `<select>${["", ...options].map(o => `<option${o === v ? " selected" : ""}>${esc(o)}</option>`).join("")}</select>`
    : `<input value="${esc(v ?? "")}" ${f.type === "date" ? 'placeholder="2027-03-31"' : f.type === "text" ? "" : 'inputmode="decimal"'}>`;
  return `<form class="edit" data-edit="${id}">${input}<button>Save</button></form>`;
}
const doubtful = (c, id) => known(c, id) && !c.facts[id].typed && !S.confirmed.has(id) && (c.facts[id].notes.some(n => n.kind !== "rough") || c.facts[id].votes < 5);
function line(r, c, fresh) {
  const f = c.facts[r.id], ok = S.confirmed.has(r.id);
  let value = live ? "" : `<button class="val none" data-open="${r.id}" aria-label="Add ${esc(r.label)}">Not found</button>`, why = "";
  if (f && f.unknown) value = `<button class="val unsure" data-open="${r.id}">They don't know yet</button>`;
  else if (f) value = `<button class="val" data-open="${r.id}" aria-label="Change ${esc(r.label)}">${esc(L.show(r.field, f.value))}</button>`;
  if (editing === r.id) value = editor(r.id);
  if (f && f.changed) why = `<p class="why calm">Changed by ${esc(S.adviser)}. The recording says ${esc(f.changed)}</p>`;
  else if (f && f.typed) why = `<p class="why calm">Added by ${esc(S.adviser)}</p>`;
  else if (f && !ok) why = (f.notes || []).map(n => n.text).concat(f.votes < 5 ? [`Only ${f.votes} of 5 readings found it`] : []).map(t => `<p class="why">${esc(t)}</p>`).join("");
  return `<div class="line${fresh.has(r.id) ? " new" : ""}" id="row-${r.id}"><dt>${esc(r.label)}</dt><dd class="v">${value}${why}</dd>
    <dd class="act">${moment(f)}${known(c, r.id) ? `<button class="yes" data-yes="${r.id}" aria-pressed="${ok}" aria-label="Confirm ${esc(r.label)}">${tick}</button>` : ""}</dd></div>`;
}
const section = (title, inner, extra = "") => `<section class="sec"><header><h2>${title}</h2>${extra}</header>${inner}</section>`;
const adder = (kind, hint) => `<form class="edit wide" data-add="${kind}"><input required aria-label="${hint}" placeholder="${hint}"><button>Add</button></form>`;

const panels = {
  form(c, fresh) {
    const all = L.sections(data.forms, template(), c), look = live ? [] : all.flatMap(s => s.rows).filter(r => doubtful(c, r.id));
    return (look.length ? `<p class="look">${look.length === 1 ? "One answer needs" : look.length + " answers need"} a closer look. <button data-next="${look[0].id}">Show ${look.length === 1 ? "it" : "the first one"}</button></p>` : "")
      + `<div class="form">${all.map(s => {
        const absent = s.who && !S.applicants.find(p => p.name === s.who).speaking, open = s.rows.filter(r => known(c, r.id) && !S.confirmed.has(r.id));
        return section(esc(s.title), `<dl>${s.rows.map(r => line(r, c, fresh)).join("")}</dl>`,
          (absent ? `<p>Not in the meeting. ${esc(S.speaker)} answered.</p>` : "") + (open.length > 1 ? `<button class="quiet" data-all="${open.map(r => r.id).join(" ")}">Confirm these ${open.length}</button>` : ""));
      }).join("")}</div>`;
  },
  ask(c) {
    const all = L.sections(data.forms, template(), c), g = L.gaps(all, c), add = id => editing === id ? editor(id) : `<button class="quiet" data-open="${id}">Add the answer</button>`;
    const unsure = g.unsure.map(r => `<div class="item"><div><h3>${esc(r.question)}</h3><p><span class="said">${esc(c.facts[r.id].quote)}</span></p></div><div class="act">${add(r.id)}${moment(c.facts[r.id])}</div></div>`);
    const never = all.map(s => [s.title, g.never.filter(r => s.rows.some(x => x.id === r.id))]).flatMap(([title, rows]) =>
      rows.map((r, i) => `<div class="line"><dt>${i ? "" : esc(title)}</dt><dd class="v">${esc(r.question)}</dd><dd class="act">${add(r.id)}</dd></div>`));
    return (unsure.length ? section("They didn't know", unsure.join("")) : "") + (never.length && !live ? section("Not found in the meeting", `<dl>${never.join("")}</dl>`) : "")
      || `<p class="empty">${live ? "What they don't know appears here as they say it. What is missing appears when the meeting ends." : "Nothing is missing on this template."}</p>`;
  },
  research(c) {
    const points = L.research(c), k = S.choice;
    const list = points.map(p => {
      const heard = [...new Map(p.uses.map(u => [c.facts[u].from, c.facts[u]])).values()].filter(f => f.from !== undefined).sort((a, b) => a.from - b.from).slice(0, 3), found = S.findings[p.key];
      const own = live ? "" : editing === "find:" + p.key ? `<form class="edit wide" data-found="${esc(p.key)}"><textarea aria-label="What you found">${esc(found || "")}</textarea><button>Save</button></form>`
        : found ? `<p class="found">${esc(found)} <button class="quiet" data-open="find:${esc(p.key)}">Change</button></p>` : `<button class="quiet" data-open="find:${esc(p.key)}">Write what you found</button>`;
      return `<div class="item"><div><h3>${esc(p.title)}</h3><p>${esc(p.text)}</p>${own}</div><div class="act">${heard.map(moment).join("")}</div></div>`;
    }).join("");
    const chosen = k && editing !== "choice" ? `<dl>${CHOICE.map(([key, name]) => `<div class="line"><dt>${name}</dt><dd class="v">${esc(key === "until" ? k.until && L.day(k.until) : k[key]) || "Not recorded"}</dd></div>`).join("")}</dl>`
      : `<form class="choice" data-choice="1">${CHOICE.map(([key, name, hint]) => `<label>${name}${key === "reason" ? `<textarea name="${key}" required>${esc(k ? k[key] : "")}</textarea>`
        : `<input name="${key}" ${key === "until" ? 'type="date"' : "required"} placeholder="${hint}" value="${esc(k ? k[key] : "")}">`}</label>`).join("")}<button>Save the choice</button></form>`;
    return section("Points to check", list || `<p class="empty">Points appear here as the meeting gives a reason for them.</p>`)
      + (live ? "" : section("Mortgage chosen", chosen, k && editing !== "choice" ? `<button class="quiet" data-open="choice">Change</button>` : `<p>You decide. The letter uses these words as they are.</p>`));
  },
  tasks() {
    const block = who => tasksNow().filter(t => t.who === who).map(t => `<div class="item"><h3>${esc(t.what)}</h3><div class="act">${moment(t)}
      <button class="yes" data-task="${S.tasks.indexOf(t)}" aria-pressed="${!!t.done}" aria-label="Mark as done: ${esc(t.what)}">${tick}</button></div></div>`).join("");
    const client = block("Client"), adviser = block("Adviser");
    return (client ? section(esc(S.speaker), client) : "") + (adviser || !live ? section(esc(S.adviser), adviser + (live ? "" : adder("task", "Add a task"))) : "") || `<p class="empty">What each side promised to do appears here.</p>`;
  },
  drafts(c) {
    if (live) return `<p class="empty">The drafts are written when the meeting ends.</p>`;
    const parts = L.compose(data.documents[iDoc], c, worked(c)), done = S.approved[iDoc];
    const marks = parts.filter(p => !p.needs || S[p.needs]).flatMap(p => [...p.uses, ...[...(p.p || "").matchAll(/\{\{([^}]+)\}\}/g)].map(m => m[1])]);
    const open = [...new Set(marks)].filter(id => known(c, id) && !S.confirmed.has(id)), waits = marks.some(id => EMPTY[id] && !worked(c)[id]);
    const sign = done ? `<button class="second" data-reopen="1">Reopen</button><p>Approved by ${esc(S.adviser)}, ${done}. Nothing is sent from here.</p>`
      : waits ? `<button class="main" data-tab="research">Record the mortgage you chose</button><p>This draft waits for your decision. It never suggests one.</p>`
      : open.length ? `<button class="main" data-all="${open.join(" ")}">Confirm its ${open.length} answers</button><p>You can approve it once its answers are confirmed. Click the text to change it, or a marked answer to hear it.</p>`
      : `<button class="main" data-approve="1">Approve</button><p>Its answers are confirmed. Click the text to change it.</p>`;
    return `<div class="docs">${data.documents.map((x, i) => `<button data-doc="${i}" aria-pressed="${i === iDoc}">${esc(x.name)}</button>`).join("")}</div>
      <article class="sheet${done ? "" : " draft"}">${body(parts, c, !done)}</article><div class="sign">${sign}</div>`;
  },
  log() {
    return section("What happened", adder("note", "Add a note about this case") + `<ul class="log">${S.log.map(([t, x]) => `<li><time>${esc(t)}</time><span>${esc(x)}</span></li>`).join("")}</ul>`)
      + (S.refused.length ? `<details><summary>What was refused before reaching the form</summary><ul class="log">${S.refused.map(r => `<li><span>${esc(r.label)}</span><span>${r.values.length ? `<b>${esc(r.values.join(", "))}</b>. ` : ""}${esc(r.reason[0].toUpperCase() + r.reason.slice(1))}${r.quote ? `: <span class="said">${esc(r.quote)}</span>` : "."}</span></li>`).join("")}</ul></details>` : "");
  }
};

/* The documents: the wording is in data.json, the facts come from the form, so a correction there changes them too */
function worked(c) {
  const f = L.figures(c), k = S.choice || {};
  return { "=loan": f.loan && L.pounds(f.loan), "=ltv": f.ltv && L.percent(f.ltv), "=lender": k.lender, "=product": k.product, "=reason": k.reason,
    "=until": k.until && L.day(k.until), "=renewal": k.until && L.day(L.before(k.until, 6)) };
}
function body(parts, c, open) {
  const lists = {
    gaps: () => L.asks(L.gaps(L.sections(data.forms, data.forms.templates[0], c), c), c),
    findings: () => L.research(c).filter(p => S.findings[p.key]).map(p => `${p.title}. ${S.findings[p.key]}`),
    lender: () => L.research(c).map(p => p.lender).filter(Boolean),
    Client: () => S.tasks.filter(t => t.who === "Client").map(t => t.what), Adviser: () => S.tasks.filter(t => t.who === "Adviser").map(t => t.what)
  };
  const title = data.documents[iDoc].title.replace("{clients}", L.list(S.applicants.map(p => p.name))).replace("{date}", L.day(S.held));
  return `<h2>${esc(title)}</h2>` + parts.map(p => {
    const list = p.list && lists[p.list](), id = iDoc + "-" + p.key;
    if ((p.needs && !S[p.needs]) || (list && !list.length)) return "";
    const text = S.edits[id] || esc(p.p || "").replace(/\{\{([^}]+)\}\}/g, (_, k) => `<span class="chip" role="button" tabindex="0" contenteditable="false" data-go="${k}"></span>`);
    return (p.h ? `<h3>${esc(p.h)}</h3>` : "") + (list ? `<ul>${list.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p${open ? ` contenteditable="plaintext-only" data-part="${id}"` : ""}>${text}</p>`);
  }).join("");
}
function chips(c) {
  const own = worked(c);
  document.querySelectorAll(".sheet .chip").forEach(e => {
    const id = e.dataset.go, text = id in own ? own[id] : known(c, id) && L.inline(field(id), c.facts[id].value);
    e.textContent = text || `[${EMPTY[id] || "not known"}]`;
    e.className = "chip" + (!text ? " gap" : id in own || S.confirmed.has(id) ? " ok" : "") + (id === "=reason" ? " free" : "");
  });
}

function draw(fresh = new Set(), top = false) {
  const c = view(), panel = $(".panel"), keep = top ? 0 : panel.scrollTop;
  cases(); head(c);
  panel.innerHTML = panels[tab](c, fresh);
  if (tab === "drafts") chips(c);
  panel.setAttribute("aria-labelledby", "tab-" + tab);
  panel.scrollTop = keep;
  const box = editing && panel.querySelector(".edit:not([data-add]) :is(input, select, textarea), .choice input");
  if (box) { box.focus({ preventScroll: top }); if (box.select) box.select(); }
  if (live) { if (tab === "form" && fresh.size) flash([...fresh].pop(), false); } else store();
}
function flash(id, again = true) {
  const row = document.getElementById("row-" + id);
  if (!row) return;
  row.scrollIntoView({ block: "center", behavior: smooth });
  if (again) { row.classList.remove("new"); void row.offsetWidth; row.classList.add("new"); }
}
const show = name => { tab = name; editing = null; draw(new Set(), true); };

/* Playing the meeting: the words said since the last step, and the answers they complete */
function controls() {
  $("#play").textContent = !live ? "Play from the start" : !audio.paused && stopAt === null ? "Pause" : "Continue";
  $("#all").hidden = !live;
  $(".app").classList.toggle("live", live);
}
function advance(t) {
  if (t < at) { reached = -1; seen.clear(); document.querySelectorAll(".talk .on").forEach(e => e.classList.remove("on")); }
  at = t;
  let i = reached;
  while (i + 1 < S.words.length && S.words[i + 1][1] <= t) i++;
  if (i !== reached) {
    const box = $(".talk");
    for (let k = reached + 1; k <= i; k++) {
      const mark = spans[k].closest("mark");
      spans[k].classList.add("on");
      if (mark && mark.lastElementChild === spans[k]) mark.classList.add("on");
    }
    S.turns.forEach((turn, k) => { if (turn.first <= i) box.children[k].classList.add("on"); });
    box.querySelectorAll(".now").forEach(e => e.classList.remove("now"));
    if (i >= 0) spans[i].classList.add("now");
    box.scrollTo({ top: box.scrollHeight, behavior: smooth });
    reached = i;
  }
  const fresh = new Set(Object.entries(S.facts).filter(([id, f]) => f.to <= t && !seen.has(id)).map(([id]) => id)), tasks = tasksNow().length;
  fresh.forEach(id => seen.add(id));
  if (fresh.size || tasks !== taskCount) { taskCount = tasks; draw(fresh); }
  $("#seek").value = t; $("#now").textContent = clock(t);
}
function loop() {
  if (audio.paused) return;
  if (stopAt !== null) {
    $("#seek").value = audio.currentTime; $("#now").textContent = clock(audio.currentTime);
    if (audio.currentTime >= stopAt) { audio.pause(); stopAt = null; if (live) audio.currentTime = at; controls(); }
  } else if (live) advance(audio.currentTime);
  requestAnimationFrame(loop);
}
function begin() {
  live = true; at = Infinity; taskCount = -1; editing = null; tab = "form";
  controls(); advance(0); draw(new Set(), true);
}
function finish() {
  audio.pause(); live = false; stopAt = null; at = 0;
  document.querySelectorAll(".talk .now").forEach(e => e.classList.remove("now"));
  controls(); draw();
}
async function hear(from, to, first, last) {
  if (live && !audio.paused && stopAt === null) at = audio.currentTime;
  document.querySelectorAll(".lit").forEach(e => e.classList.remove("lit"));
  for (let i = first; i <= last; i++) { const m = spans[i].closest("mark"); if (m) m.classList.add("lit"); }
  const box = $(".talk");
  box.scrollTo({ top: spans[first].closest(".turn").offsetTop - box.offsetTop - box.clientHeight / 3, behavior: smooth });
  stopAt = to + .25; audio.currentTime = Math.max(0, from - .12); audio.playbackRate = 1;
  try { await audio.play(); } catch { stopAt = null; }
  controls(); requestAnimationFrame(loop);
}
function open(i) {
  audio.pause(); live = false; stopAt = null; at = 0; editing = null; iCase = i; iDoc = 0; S = data.states[i];
  audio.src = S.audio;
  transcript();
  $(".talk").scrollTop = 0; $("#seek").value = 0; $("#now").textContent = "0:00";
  controls(); draw(new Set(), true);
}

/* Changes */
function fault(id, raw) {
  const type = field(id).type;
  if (!raw.trim()) return "";
  if ((type === "money" || type === "number") && !/\d/.test(raw)) return "Write a figure, such as " + (type === "money" ? "295,000" : "30");
  return type === "date" && !/^\d{4}-(0\d|1[0-2])(-[0-3]\d)?$/.test(raw.trim()) ? "Write year, month and day, such as 2027-03-31" : "";
}
function save(id, raw) {
  const f = field(id), old = S.facts[id], was = !old ? "" : old.unknown ? "that they don't know" : old.changed || L.show(f, old.value);
  const v = !raw.trim() ? "" : f.type === "money" || f.type === "number" ? Number(raw.replace(/[^\d.]/g, "")) : raw.trim();
  editing = null;
  if (old ? v === old.value || (v === "" && old.unknown) : v === "") return draw();
  if (v === "") {
    delete S.facts[id]; S.confirmed.delete(id);
    note(`${S.adviser} removed ${label(id)}, which said ${L.show(f, old.value)}`);
  } else {
    S.facts[id] = { ...(old || {}), value: v, unknown: false, notes: [], votes: 5, typed: !old || !!old.typed, changed: old && !old.typed ? was : undefined };
    S.confirmed.add(id);
    note(`${S.adviser} ${old ? "changed" : "added"} ${label(id)}: ${L.show(f, v)}`);
  }
  withdraw(); draw();
}
function choose(form) {
  S.choice = Object.fromEntries(CHOICE.map(([k]) => [k, form.elements[k].value.trim()]));
  S.tasks = S.tasks.filter(t => !t.renewal);
  if (S.choice.until) S.tasks.push({ who: "Adviser", renewal: true, what: `Contact ${S.speaker} by ${L.day(L.before(S.choice.until, 6))}, six months before the rate ends` });
  editing = null;
  note(`${S.adviser} recorded the choice: ${S.choice.lender}, ${S.choice.product}. ${S.choice.reason}`);
  withdraw(); draw();
}
function download(name, type, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function exportNow() {
  if (tab === "drafts") {
    const sheet = $(".sheet").cloneNode(true), name = data.documents[iDoc].name;
    sheet.querySelectorAll("*").forEach(e => { for (const a of [...e.attributes]) e.removeAttribute(a.name); });
    const state = S.approved[iDoc] ? "" : "<p><b>Draft, not approved yet</b></p>";
    download(name.toLowerCase().replace(/\W+/g, "-") + ".doc", "application/msword", `<html><head><meta charset="utf-8"><title>${esc(name)}</title></head><body style="font-family:Calibri,sans-serif">${state}${sheet.innerHTML}</body></html>`);
    note(`${S.adviser} exported “${name}”${S.approved[iDoc] ? "" : ", still a draft"}`);
  } else {
    const c = view(), cell = s => `"${String(s).replace(/"/g, '""')}"`;
    const rows = L.sections(data.forms, template(), c).flatMap(s => s.rows.map(r => {
      const f = c.facts[r.id], heard = f && f.from !== undefined;
      return [s.title, r.label, r.id, !f ? "" : f.unknown ? "not known" : f.value, S.confirmed.has(r.id) ? "yes" : "no", heard ? clock(f.from) : "", heard ? f.quote : ""];
    }));
    download("fact-find.csv", "text/csv", [["Section", "Field", "Key", "Value", "Confirmed", "Moment", "Words"], ...rows].map(r => r.map(cell).join(",")).join("\r\n"));
    note(`${S.adviser} exported the fact-find (${template().name})`);
  }
  draw();
}

const acts = {
  ids(v) { const id = v.split(" ")[0], f = S.facts[id]; if (tab !== "form") show("form"); if (f) hear(f.from, f.to, f.first, f.last); flash(id); },
  case: v => open(+v),
  tab(v) { show(v); $("#tab-" + v).focus({ preventScroll: true }); },
  step(v) {
    if (v === "next") { S.stage++; note(`${S.adviser} moved the case to ${L.STAGES[S.stage].toLowerCase()}`); return draw(); }
    const [name, doc] = v.split(":");
    if (doc) iDoc = +doc;
    show(name);
  },
  play: v => hear(...v.split(",").map(Number)),
  open(v) { editing = v; draw(); },
  yes(v) { if (S.confirmed.delete(v)) withdraw(); else { S.confirmed.add(v); note(`${S.adviser} confirmed ${label(v)}`); } draw(); },
  all(v) { const ids = v.split(" "); ids.forEach(id => S.confirmed.add(id)); note(`${S.adviser} confirmed ${ids.length} answers`); draw(); },
  task(v) { const t = S.tasks[+v]; t.done = !t.done; note(`${t.done ? "Done" : "Not done yet"}: ${t.what}`); draw(); },
  doc(v) { iDoc = +v; draw(new Set(), true); },
  next: v => flash(v),
  go(v) { const f = S.facts[v]; if (EMPTY[v]) show("research"); else if (f && f.from !== undefined) hear(f.from, f.to, f.first, f.last); },
  approve() { S.approved[iDoc] = now(); note(`${S.adviser} approved “${data.documents[iDoc].name}”`); draw(); },
  reopen() { delete S.approved[iDoc]; note(`${S.adviser} reopened “${data.documents[iDoc].name}”`); draw(); },
  export: exportNow,
  print: () => window.print(),
  reset() { localStorage.removeItem(KEY); data.states = data.cases.map(start); open(iCase); }
};
document.addEventListener("click", e => {
  const b = e.target.closest("button, mark, .chip"), act = b && Object.keys(b.dataset).find(k => acts[k]);
  if (act) acts[act](b.dataset[act]);
});
document.addEventListener("submit", e => {
  e.preventDefault();
  const form = e.target, d = form.dataset, box = form.querySelector("input, select, textarea");
  if (d.choice) return choose(form);
  if (d.found) { const text = box.value.trim(); editing = null; if (text) { S.findings[d.found] = text; note(`${S.adviser} wrote a finding: ${text}`); } else delete S.findings[d.found]; withdraw(); return draw(); }
  if (d.add === "task") { S.tasks.push({ who: "Adviser", what: box.value.trim() }); note(`${S.adviser} added a task: ${box.value.trim()}`); return draw(); }
  if (d.add === "note") { note(`${S.adviser}: ${box.value.trim()}`); return draw(); }
  const bad = box.matches("input") ? fault(d.edit, box.value) : "";
  if (!bad) return save(d.edit, box.value);
  box.setCustomValidity(bad); box.reportValidity(); box.oninput = () => box.setCustomValidity("");
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && editing) { editing = null; draw(); }
  if ((e.key === "Enter" || e.key === " ") && e.target.matches(".chip")) { e.preventDefault(); e.target.click(); }
});
document.addEventListener("input", e => { const id = e.target.dataset && e.target.dataset.part; if (id) { S.edits[id] = e.target.innerHTML; store(); } });

$("#play").onclick = async () => {
  if (live && !audio.paused && stopAt === null) { audio.pause(); return controls(); }
  if (live) audio.currentTime = at; else { audio.currentTime = 0; begin(); }
  stopAt = null; audio.playbackRate = rate;
  try { await audio.play(); } catch { finish(); }
  controls(); requestAnimationFrame(loop);
};
$("#all").onclick = finish;
$("#speed").onclick = () => { rate = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1; $("#speed").textContent = rate + "×"; if (stopAt === null) audio.playbackRate = rate; };
$("#seek").oninput = e => { const t = +e.target.value; if (!live) begin(); stopAt = null; audio.currentTime = t; advance(t); draw(); controls(); };
audio.onplay = audio.onpause = controls;
audio.onended = finish;
$("#stage").onchange = e => { S.stage = +e.target.value; note(`${S.adviser} moved the case to ${L.STAGES[S.stage].toLowerCase()}`); draw(); };
$("#template").onchange = e => { iTemplate = +e.target.value; editing = null; if (tab === "drafts") tab = "form"; draw(new Set(), true); };

fetch("data.json").then(r => r.json()).then(d => {
  data = d;
  data.states = d.cases.map(start);
  recall();
  $("#template").innerHTML = d.forms.templates.map((t, i) => `<option value="${i}">${esc(t.name)}</option>`).join("");
  $("#stage").innerHTML = L.STAGES.map((s, i) => `<option value="${i}">${s}</option>`).join("");
  open(0);
});
