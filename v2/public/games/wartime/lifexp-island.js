/*
 * LifeXP patch for War Time (docs/v2/VENDOR-PATCHES.md): notifications, the end-of-turn summary
 * and decisions in one "island" at the top centre of the screen, instead of toasts across the
 * map and full-screen windows (owner's request: on a phone they covered the whole screen).
 *
 *  - A note (the game's toast) grows from a small dark pill into a banner, stays a few seconds
 *    and shrinks back; notes queue one after another (+N on the banner), a tap opens them all
 *    as a list, another tap closes it.
 *  - The end-of-turn summary is a card (the turn's notes inside it); a tap opens it fully (the
 *    game's tips, "don't show"), another tap or ✕ closes it.
 *  - Decisions (world events, diplomatic proposals) come first: the island opens into a card with
 *    every pending decision stacked, each answerable on the spot. It can be folded to a pill to
 *    look at the map; while any is pending, ending the turn opens them (as the game's windows
 *    blocked it before).
 *  - The map stays visible and usable: only the island takes taps. Motion is transform/opacity
 *    only (the game's prefers-reduced-motion rule turns it off).
 *
 * The queue rules are a plain model (createModel) without the DOM, tested in node
 * (v2/tests/wartime-island.test.ts). The game wires in through small patches in js/ui/ui.js:
 * toast() → note(), showTurnSummary() → summary(), checkEvents()/checkProposals() → decisions(),
 * endTurn() → blockEndTurn(), and UI.lifexp exposes what the decision cards need.
 */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};

  // ===========================================================================
  // Model: what the island shows (no DOM)
  // ===========================================================================
  var NOTE_MS = 3600, NOTE_MAX_MS = 6000, SUMMARY_MS = 7000, QUEUE_MAX = 30;

  function createModel(clock) {
    var now = clock || function () { return Date.now(); };
    var queue = [];          // items waiting: { kind: 'note'|'summary', ... }
    var current = null;      // item on screen
    var open = false;        // current item opened by a tap (list / full summary)
    var decisions = [];      // [{ key, ... }] pending decisions (from the game)
    var folded = false;      // decisions folded to a pill by the player
    var seen = {};           // decision keys already shown (a new one unfolds the island)

    function lastText() {
      var last = queue.length ? queue[queue.length - 1] : current;
      return last && last.kind === 'note' ? last.text : null;
    }
    function advance() {
      open = false;
      current = queue.shift() || null;
    }
    function note(text, kind, ms, extra) {
      text = String(text == null ? '' : text);
      if (!text || text === lastText()) return;
      var item = { kind: 'note', text: text, tone: kind || '', at: now(), ms: Math.min(NOTE_MAX_MS, Math.max(2200, ms || NOTE_MS)) };
      if (extra && extra.details) { item.details = extra.details; item.label = extra.label || ''; }
      queue.push(item);
      while (queue.length > QUEUE_MAX) queue.shift();
      if (!current) advance();
    }
    /** The turn's summary takes the notes still waiting (and one that just appeared) into its card. */
    function summary(data) {
      if (current && current.kind === 'note' && !open && now() - current.at < 500) { queue.unshift(current); current = null; }
      var notes = queue.filter(function (x) { return x.kind === 'note'; });
      queue = queue.filter(function (x) { return x.kind !== 'note' && x.kind !== 'summary'; });
      if (current && current.kind === 'summary') current = null;
      var item = { kind: 'summary', data: data, notes: notes.map(function (n) { return { text: n.text, tone: n.tone }; }), ms: SUMMARY_MS };
      if (current && current.kind === 'note') queue.unshift(item);
      else { current = item; open = false; }
    }
    function dropSummary() {
      queue = queue.filter(function (x) { return x.kind !== 'summary'; });
      if (current && current.kind === 'summary') advance();
    }
    function setDecisions(list) {
      decisions = (list || []).slice();
      var fresh = decisions.some(function (d) { return !seen[d.key]; });
      decisions.forEach(function (d) { seen[d.key] = true; });
      if (fresh) folded = false;
      if (!decisions.length) folded = false;
    }
    /** A tap on the island (not on a button inside it). */
    function tap() {
      if (decisions.length) { folded = !folded; return; }
      if (!current) return;
      if (!open) open = true;
      else advance();
    }
    /** The shown item's time ran out. */
    function expire() {
      if (decisions.length || !current || open) return;
      advance();
    }
    function fold() { if (decisions.length) folded = true; }
    function unfold() { folded = false; }
    function view() {
      if (decisions.length) {
        return { mode: folded ? 'decisions-pill' : 'decisions', decisions: decisions.slice(), waiting: queue.length + (current ? 1 : 0), timeout: null };
      }
      if (!current) return { mode: 'hidden', timeout: null };
      var notesWaiting = queue.filter(function (x) { return x.kind === 'note'; });
      if (current.kind === 'note') {
        return open
          ? { mode: 'notes', item: current, list: current.details ? current.details.concat(notesWaiting) : [current].concat(notesWaiting), timeout: null }
          : { mode: 'note', item: current, more: queue.length, timeout: current.ms };
      }
      return { mode: open ? 'summary-full' : 'summary', item: current, more: queue.length, timeout: open ? null : current.ms };
    }
    return { note: note, summary: summary, dropSummary: dropSummary, setDecisions: setDecisions, tap: tap, expire: expire, fold: fold, unfold: unfold, view: view };
  }


  // ===========================================================================
  // News of a turn: what is important, what is routine, grouped (no DOM)
  // ===========================================================================
  var LEVELS = ['all', 'important', 'decisions'];
  // The game's own Polish log lines; the first matching group wins.
  var GROUPS = [
    { key: 'war', important: true, re: /wypowiada wojnę|wypowiedzenie wojny|koalicj|inwazj|desant/i },
    { key: 'peace', important: true, re: /pok[oó]j|rozejm|kapitulac|traktat/i },
    { key: 'unrest', important: true, re: /^Bunt|Rewolucja|powstani|niepodległość/i },
    { key: 'goals', important: true, re: /^Misja wykonana|^Osiągnięcie/i },
    { key: 'state', important: true, re: /Nowa stolica|przestał[oa]? istnieć|Bankructwo|wasal/i },
    { key: 'occupy', re: /zajmuje:|wyzwala:/ },
    { key: 'battle', re: /^Bitwa/ },
    { key: 'build', re: /^Ukończono|^Zbudowano|budow/i },
    { key: 'science', re: /Odkryto|technologi|nauk/i },
    { key: 'army', re: /rekrut|armi|wojsk|flot|eskadr|dywizjon/i },
    { key: 'money', re: /mld \$|handl|wsparci|pomoc|reparacj/i },
    { key: 'other', re: /[\s\S]/ }
  ];
  /** One line: its group and whether it deserves a banner. Losing a province is important, taking one is not. */
  function classify(text, playerName) {
    var g = GROUPS.filter(function (x) { return x.re.test(text); })[0];
    var important = !!g.important;
    if (g.key === 'occupy' && playerName && text.indexOf(playerName + ' ') !== 0) important = true;
    return { key: g.key, important: important };
  }
  /** Strips numbers, so "Bankructwo… 12%" and "… 15%" count as the same message. */
  function sameKey(text) { return String(text).replace(/[\d\s.,%]+/g, ' ').trim(); }
  /**
   * A turn's lines → { important: [...], groups: [{ key, items }], banners: [...] }. Banners: at most
   * two — the important lines (Ważne), or one per group (Wszystkie), none (Tylko decyzje). An
   * important message repeated within `quietTurns` turns (e.g. bankruptcy every turn) is not a banner again.
   */
  function digest(lines, opts) {
    opts = opts || {};
    var level = LEVELS.indexOf(opts.level) >= 0 ? opts.level : 'important';
    var shown = opts.shown || {}, turn = opts.turn || 0, quiet = opts.quietTurns == null ? 10 : opts.quietTurns;
    var important = [], groups = {}, order = [];
    (lines || []).forEach(function (l) {
      var text = typeof l === 'string' ? l : l.text, tone = typeof l === 'string' ? '' : l.tone || '';
      var c = classify(text, opts.playerName);
      var item = { text: text, tone: c.important && !tone ? 'war' : tone, key: c.key };
      if (c.important) important.push(item);
      else { if (!groups[c.key]) { groups[c.key] = []; order.push(c.key); } groups[c.key].push(item); }
    });
    var fresh = important.filter(function (i) { var k = sameKey(i.text); return !(shown[k] != null && turn - shown[k] < quiet); });
    fresh.forEach(function (i) { shown[sameKey(i.text)] = turn; });
    var banners = [];
    if (level === 'important') {
      banners = fresh.slice(0, 2);
      if (fresh.length > 2) banners[1] = { text: banners[1].text, tone: banners[1].tone, more: fresh.length - 1, details: fresh.slice(1) };
    } else if (level === 'all') {
      var all = [];
      if (fresh.length) all.push({ text: fresh[0].text, tone: fresh[0].tone, more: fresh.length - 1, details: fresh });
      order.forEach(function (k) { var it = groups[k]; all.push({ text: it[0].text, tone: it[0].tone, group: k, count: it.length, details: it }); });
      banners = all.slice(0, 2);
      if (all.length > 2) banners[1] = { text: banners[1].text, tone: banners[1].tone, more: all.length - 1, details: all.slice(1).reduce(function (a, b) { return a.concat(b.details || [b]); }, []) };
    }
    return { level: level, important: important, groups: order.map(function (k) { return { key: k, items: groups[k] }; }), banners: banners,
      routine: order.reduce(function (n, k) { return n + groups[k].length; }, 0) };
  }

  // ===========================================================================
  // Screen
  // ===========================================================================
  var EN = /(?:^|[?&])lang=en\b/.test((root.location && root.location.search) || '');
  var T = EN
    ? { decisions: 'Decisions', decision: 'Decision', fold: 'Fold', answerFirst: 'Answer the decisions first', more: 'more', notes: 'Notifications', close: 'Close', turn: 'Turn', reject: 'Reject', accept: 'Accept', events: 'This turn',
      level: 'Notifications', levels: { all: 'All', important: 'Important', decisions: 'Decisions only' },
      levelHint: 'Important: war, peace, rebellions, lost provinces, missions. The rest goes to the turn summary and the event log (dot on its button).',
      unread: 'unread in the event log',
      groups: { war: 'War', peace: 'Peace', unrest: 'Unrest', goals: 'Goals', state: 'State', occupy: 'Provinces taken', battle: 'Battles', build: 'Buildings', science: 'Science', army: 'Army', money: 'Money and trade', other: 'Other' } }
    : { decisions: 'Decyzje', decision: 'Decyzja', fold: 'Zwiń', answerFirst: 'Najpierw odpowiedz na decyzje', more: 'więcej', notes: 'Powiadomienia', close: 'Zamknij', turn: 'Tura', reject: 'Odrzuć', accept: 'Przyjmij', events: 'W tej turze',
      level: 'Powiadomienia', levels: { all: 'Wszystkie', important: 'Ważne', decisions: 'Tylko decyzje' },
      levelHint: 'Ważne: wojna, pokój, bunty, utracone prowincje, misje. Reszta trafia do podsumowania tury i dziennika (kropka na jego przycisku).',
      unread: 'nieprzeczytane w dzienniku',
      groups: { war: 'Wojna', peace: 'Pokój', unrest: 'Niepokoje', goals: 'Cele', state: 'Państwo', occupy: 'Zajęte prowincje', battle: 'Bitwy', build: 'Budowy', science: 'Nauka', army: 'Wojsko', money: 'Pieniądze i handel', other: 'Inne' } };
  var TONE_ICON = { ok: 'check', bad: 'alert', war: 'swords', battle: 'swords', peace: 'handshake' };

  var model = createModel();
  var el = null, shell = null, body = null, timer = 0, lastKey = '', summaryEl = null, observer = null;
  var pendingNews = null, shownImportant = {}, unread = 0, lastInput = 0, answered = 0;

  // ----- how many notifications: Wszystkie / Ważne (default) / Tylko decyzje, kept in this browser -----
  var LEVEL_KEY = 'wartime_lifexp_notify';
  function storage() { try { return root.localStorage || null; } catch (e) { return null; } }
  function level() {
    try { var v = JSON.parse((storage() && storage().getItem(LEVEL_KEY)) || 'null'); if (v && v.v === 1 && LEVELS.indexOf(v.level) >= 0) return v.level; } catch (e) { /* default */ }
    return 'important';
  }
  function setLevel(v) {
    if (LEVELS.indexOf(v) < 0) return;
    try { storage().setItem(LEVEL_KEY, JSON.stringify({ v: 1, level: v })); } catch (e) { /* not kept */ }
  }
  function playerName() { var g = WT.G, c = g && g.countries && g.countries[g.player]; return c ? c.name : ''; }
  // A note right after a tap or key is the answer to it (e.g. "Brak środków"): always shown.
  if (typeof root.addEventListener === 'function') {
    ['pointerup', 'keydown', 'click'].forEach(function (t) { root.addEventListener(t, function () { lastInput = Date.now(); answered = 0; }, true); });
  }
  /** The event log's button gets a dot with the number of messages that went there silently. */
  function addUnread(n) {
    unread += n;
    var head = doc() && doc().getElementById('log-head');
    if (!head) return;
    head.classList.toggle('lx-unread', unread > 0);
    head.setAttribute('data-unread', unread > 99 ? '99+' : String(unread));
    if (unread > 0) head.setAttribute('aria-label', (head.textContent || '').trim() + ' — ' + unread + ' ' + T.unread);
    else head.removeAttribute('aria-label');
    if (!head.lxBound) {
      head.lxBound = true;
      head.addEventListener('click', function () { setTimeout(function () { var log = doc().getElementById('log'); if (log && !log.classList.contains('collapsed')) { unread = 0; addUnread(0); } }, 0); });
    }
  }

  function doc() { return root.document; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); }
  function ui() { return (WT.ui && WT.ui.lifexp) || null; }
  function icon(name, cls) { var u = ui(); return u && u.icon ? u.icon(name, cls || 'ico-sm') : ''; }
  function reduced() { try { return root.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }

  function ensure() {
    if (el || !doc() || !doc().body) return !!el;
    el = doc().createElement('div');
    el.id = 'lx-island';
    el.className = 'lx-island';
    el.setAttribute('data-mode', 'hidden');
    el.innerHTML = '<div class="lx-isl-shell" role="status" aria-live="polite"><div class="lx-isl-body"></div></div>';
    shell = el.firstChild; body = shell.firstChild;
    doc().body.classList.add('lx-has-island');
    var host = doc().getElementById('toasts');
    (host && host.parentNode ? host.parentNode : doc().body).appendChild(el);
    shell.addEventListener('click', function (e) {
      if (e.target.closest('button, input, label, a, summary, details ul, [data-prov], [data-tact]')) return;
      model.tap(); render();
    });
    return true;
  }

  function noteHtml(n) {
    return '<span class="lx-isl-dot ' + esc(n.tone || '') + '">' + icon(TONE_ICON[n.tone] || 'info') + '</span><span class="lx-isl-text">' + esc(n.text) + '</span>';
  }
  function decisionCard(d) {
    var opts = d.options.map(function (o, i) {
      return '<button type="button" class="btn lx-isl-opt' + (o.primary ? ' btn-primary' : '') + (o.danger ? ' btn-danger' : '') + '" data-dec="' + esc(d.key) + '" data-opt="' + i + '"><b>' + esc(o.label) + '</b>' +
        (o.desc ? '<small>' + esc(o.desc) + '</small>' : '') + '</button>';
    }).join('');
    return '<article class="lx-isl-card" data-key="' + esc(d.key) + '"><h3>' + d.titleHtml + '</h3><div class="lx-isl-msg">' + d.bodyHtml + '</div>' +
      '<div class="lx-isl-opts' + (d.options.length > 2 || d.options.some(function (o) { return o.desc; }) ? ' col' : '') + '">' + opts + '</div></article>';
  }

  /** Puts the game's #turn-summary into the island card (once), so its own buttons keep working. */
  function adoptSummary(target) {
    if (!summaryEl || summaryEl.parentNode === target) return;
    target.appendChild(summaryEl);
  }

  function contentFor(v) {
    var h = '';
    if (v.mode === 'note') {
      h = '<div class="lx-isl-row">' + noteHtml(v.item) + (v.more ? '<span class="lx-isl-more">+' + v.more + '</span>' : '') + '</div>';
    } else if (v.mode === 'notes') {
      h = '<div class="lx-isl-head"><b>' + T.notes + '</b><span class="lx-isl-count">' + v.list.length + '</span><span class="lx-isl-hint">' + T.close + '</span></div><ul class="lx-isl-list">' +
        v.list.map(function (n) { return '<li>' + noteHtml(n) + '</li>'; }).join('') + '</ul>';
    } else if (v.mode === 'summary' || v.mode === 'summary-full') {
      var it = v.item, news = (it.data && it.data.news) || { important: [], groups: [] };
      var seenText = {}, important = news.important.concat(it.notes).filter(function (n) { if (seenText[n.text]) return false; seenText[n.text] = 1; return true; });
      h = '<div class="lx-isl-sum"></div>' +
        (important.length ? '<ul class="lx-isl-list lx-isl-important">' + important.map(function (n) { return '<li>' + noteHtml({ text: n.text, tone: n.tone || 'war' }) + '</li>'; }).join('') + '</ul>' : '') +
        (news.groups.length ? '<div class="lx-isl-sub">' + T.events + '</div><div class="lx-isl-groups">' + news.groups.map(function (g) {
          return '<details class="lx-isl-group"><summary><span class="lx-isl-text">' + esc(T.groups[g.key] || g.key) + '</span><span class="lx-isl-more">' + g.items.length + '</span></summary><ul class="lx-isl-list">' +
            g.items.map(function (n) { return '<li>' + noteHtml(n) + '</li>'; }).join('') + '</ul></details>';
        }).join('') + '</div>' : '') +
        (v.more ? '<div class="lx-isl-more-line">+' + v.more + ' ' + T.more + '</div>' : '');
    } else if (v.mode === 'decisions') {
      h = '<div class="lx-isl-head"><b>' + icon('flame') + (v.decisions.length > 1 ? T.decisions : T.decision) + '</b>' + (v.decisions.length > 1 ? '<span class="lx-isl-count">' + v.decisions.length + '</span>' : '') +
        '<span class="lx-isl-hint">' + T.fold + '</span></div><div class="lx-isl-cards">' + v.decisions.map(decisionCard).join('') + '</div>';
    } else if (v.mode === 'decisions-pill') {
      h = '<div class="lx-isl-row"><span class="lx-isl-dot war">' + icon('flame') + '</span><span class="lx-isl-text">' + (v.decisions.length > 1 ? T.decisions + ': ' + v.decisions.length : esc(v.decisions[0].title)) + '</span></div>';
    }
    return h;
  }

  function render() {
    if (!ensure()) return;
    var v = model.view();
    var key = v.mode + '|' + (v.item ? v.item.text || 'sum' : '') + '|' + (v.decisions ? v.decisions.map(function (d) { return d.key; }).join(',') : '') + '|' + (v.more || 0) + '|' + (v.list ? v.list.length : 0);
    clearTimeout(timer);
    if (v.timeout) timer = setTimeout(function () { model.expire(); render(); }, v.timeout);
    if (key === lastKey) return;
    lastKey = key;
    var before = el.getAttribute('data-mode') === 'hidden' ? null : shell.getBoundingClientRect();
    if (v.mode === 'hidden' && el.getAttribute('data-mode') === 'hidden') return;
    el.setAttribute('data-mode', v.mode);
    el.classList.toggle('open', v.mode === 'notes' || v.mode === 'summary-full' || v.mode === 'decisions');
    if (v.mode === 'hidden') {
      // CSS shrinks the pill away; the content goes once it is gone.
      setTimeout(function () { if (model.view().mode === 'hidden') { park(); body.innerHTML = ''; } }, 320);
      return;
    }
    if (summaryEl) park();
    body.innerHTML = contentFor(v);
    var sum = body.querySelector('.lx-isl-sum');
    if (sum && summaryEl) { adoptSummary(sum); summaryEl.classList.remove('hidden'); }
    shell.setAttribute('role', v.mode === 'decisions' ? 'region' : 'status');
    shell.setAttribute('aria-label', v.mode === 'decisions' ? T.decisions : T.notes);
    body.querySelectorAll('[data-dec]').forEach(function (b) {
      b.addEventListener('click', function () { answer(b.getAttribute('data-dec'), +b.getAttribute('data-opt')); });
    });
    morph(before);
  }
  /** FLIP: the shell grows/shrinks from its previous box with transform only; the content fades in. */
  function morph(before) {
    if (reduced() || !shell.animate) return;
    var after = shell.getBoundingClientRect();
    if (before && after.width && after.height) {
      var sx = before.width / after.width, sy = before.height / after.height;
      var dy = before.top - after.top;
      shell.animate([{ transform: 'translateY(' + dy + 'px) scale(' + sx + ',' + sy + ')' }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    }
    body.animate([{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
  }
  /** The summary element waits (hidden) outside the island when no card shows it. */
  function park() {
    var p = doc().getElementById('lx-isl-park');
    if (!p) { p = doc().createElement('div'); p.id = 'lx-isl-park'; p.hidden = true; el.appendChild(p); }
    if (summaryEl && summaryEl.parentNode !== p) p.appendChild(summaryEl);
  }

  // ----- the game's side -----
  function note(text, kind, ms) {
    // the first two notes after a tap answer it; more are news
    var answer = Date.now() - lastInput < 1500 && answered++ < 2;
    if (!answer) {
      var lv = level(), c = classify(String(text), playerName());
      if (lv === 'decisions' || (lv === 'important' && !c.important)) { addUnread(1); return; }
      var k = sameKey(text), turn = (WT.G && WT.G.turn) || 0;
      if (c.important && shownImportant[k] != null && turn - shownImportant[k] < 10) return;
      if (c.important) shownImportant[k] = turn;
    }
    model.note(text, kind, ms);
    render();
  }
  /** The end of a turn: its lines (the game showed up to 4 toasts + "N more") → one card or at most two banners. */
  function turnNews(lines) {
    var u = ui();
    var d = digest(lines, { level: level(), playerName: playerName(), turn: (WT.G && WT.G.turn) || 0, shown: shownImportant });
    addUnread(d.routine + (d.level === 'decisions' ? d.important.length : 0));
    var summaryFollows = d.level !== 'decisions' && !(u && u.S && u.S.summaryOff);
    if (summaryFollows) { pendingNews = d; return; }
    d.banners.forEach(function (b) {
      var text = (b.count > 1 ? (T.groups[b.group] || '') + ' (' + b.count + '): ' : '') + b.text + (b.more ? ' · +' + b.more : '');
      model.note(text, b.tone, 4500, b.details && b.details.length > 1 ? { details: b.details } : null);
    });
    render();
  }

  function summary(node) {
    if (!node) return;
    if (summaryEl !== node) {
      summaryEl = node;
      if (observer) observer.disconnect();
      if (root.MutationObserver) {
        // The game hides it (✕, "don't show"): the card goes too.
        observer = new root.MutationObserver(function () {
          if (summaryEl.classList.contains('hidden') && (model.view().mode === 'summary' || model.view().mode === 'summary-full')) { model.dropSummary(); render(); }
        });
        observer.observe(node, { attributes: true, attributeFilter: ['class'] });
      }
    }
    if (level() === 'decisions') { pendingNews = null; return; }
    model.summary({ turn: (WT.G && WT.G.turn) || 0, news: pendingNews });
    pendingNews = null;
    render();
  }

  /** Pending decisions from the game: world events and proposals to the player. */
  function collect() {
    var u = ui(), g = WT.G, out = [];
    if (!u || !g || !u.S.inGame) return out;
    if (WT.world && WT.world.pending) {
      WT.world.pending().forEach(function (e) {
        var v = WT.world.view(e);
        out.push({ key: 'e:' + e.id, kind: 'event', id: e.id, title: v.title, titleHtml: icon('flame') + esc(v.title), bodyHtml: '<p>' + esc(v.text) + '</p>',
          options: v.options.map(function (o) { return { label: o.label, desc: o.desc }; }) });
      });
    }
    (g.proposals || []).filter(function (p) { return p.to === g.player && !u.S.answered[p.id]; }).forEach(function (p) {
      var title = (u.PROPOSAL_TITLES || {})[p.type] || 'Propozycja dyplomatyczna';
      out.push({ key: 'p:' + p.id, kind: 'proposal', id: p.id, type: p.type, title: title, titleHtml: icon('handshake') + esc(title), bodyHtml: '<p>' + u.proposalText(p) + '</p>',
        options: [{ label: T.reject, danger: true, value: false }, { label: T.accept, primary: true, value: true }] });
    });
    return out;
  }
  var known = {};
  /** Shows every pending decision; returns true (the game's one-window-at-a-time check is not needed). */
  function decisions() {
    if (!ensure()) return false;
    var list = collect();
    var fresh = list.some(function (d) { return !known[d.key]; });
    list.forEach(function (d) { known[d.key] = true; });
    if (fresh && WT.sound) WT.sound.play(list.some(function (d) { return d.kind === 'event'; }) ? 'event' : 'alert');
    model.setDecisions(list);
    lastKey = '';   // the cards' content (e.g. a land deal's valuation) is rebuilt each time
    render();
    return true;
  }
  function answer(key, opt) {
    var u = ui(); if (!u) return;
    var d = model.view().decisions && model.view().decisions.filter(function (x) { return x.key === key; })[0];
    if (!d) return;
    if (d.kind === 'event') {
      var res = WT.world.answer(d.id, opt);
      if (res && res.reason) note(res.reason, 'ok', 3000);
    } else {
      var acc = d.options[opt] && d.options[opt].value === true;
      u.S.answered[d.id] = true;
      var r = u.call('diplomacy.answerProposal', [d.id, acc], null);
      note(r && r.reason ? r.reason : (acc ? 'Przyjęto propozycję' : 'Odrzucono propozycję'), acc ? 'ok' : '', 3000);
      if (d.type === 'land' && WT.render) { WT.render.view.multi = u.S.multi ? u.S.multi.slice() : null; WT.render.requestDraw(); }
    }
    if (WT.render) WT.render.invalidate();
    if (u.refreshAll) u.refreshAll();
    decisions();
  }
  /** End of turn asked: pending decisions open instead (they blocked the turn as windows before). */
  function blockEndTurn() {
    var list = collect();
    if (!list.length) return false;
    model.setDecisions(list);
    model.unfold();
    lastKey = '';
    render();
    if (shell && shell.animate && !reduced()) shell.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], { duration: 260 });
    return true;
  }

  /** The "Powiadomienia" row in the game's settings window, just before `box` (the random-event settings). */
  function mountSettings(box) {
    if (!box || !box.ownerDocument || !box.parentNode) return;
    var row = box.ownerDocument.createElement('div');
    row.className = 'lx-ev lx-notify';
    var cur = level();
    row.innerHTML = '<div class="section-title">' + esc(T.level) + '</div><div class="seg lx-ev-seg" role="radiogroup" aria-label="' + esc(T.level) + '">' +
      LEVELS.map(function (v) { return '<button type="button" class="seg-btn' + (v === cur ? ' on' : '') + '" role="radio" aria-checked="' + (v === cur) + '" data-level="' + v + '">' + esc(T.levels[v]) + '</button>'; }).join('') +
      '</div><p class="hint lx-ev-hint">' + esc(T.levelHint) + '</p>';
    row.addEventListener('click', function (e) {
      var b = e.target.closest('[data-level]'); if (!b) return;
      setLevel(b.getAttribute('data-level'));
      row.querySelectorAll('[data-level]').forEach(function (x) { var on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', String(on)); });
    });
    box.parentNode.insertBefore(row, box);
  }

  WT.lifexpIsland = { createModel: createModel, digest: digest, classify: classify, level: level, setLevel: setLevel, mountSettings: mountSettings, turnNews: turnNews, note: note, summary: summary, decisions: decisions, blockEndTurn: blockEndTurn, answer: answer, view: function () { return model.view(); } };
})(typeof window !== 'undefined' ? window : globalThis);
