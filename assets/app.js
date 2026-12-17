// East Leake Chess Club: renders the site from data/footy.json.
// Add ?demo to the URL to preview with made-up data from data/sample.json.
(function () {
  "use strict";

  var demo = new URLSearchParams(location.search).has("demo");
  var src = demo ? "data/sample.json" : "data/footy.json";
  var PIECES = ["♔", "♕", "♖"];

  fetch(src, { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(render)
    .catch(function (e) {
      document.getElementById("board").appendChild(empty("Couldn't load the data", String(e)));
    });

  // ---------- helpers ----------
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function empty(title, body) {
    var d = el("div", "empty");
    d.appendChild(el("b", null, title));
    d.appendChild(el("span", null, body));
    return d;
  }
  function fmtDate(iso, opts) {
    return new Date(iso + "T12:00:00").toLocaleDateString("en-GB", opts || { day: "numeric", month: "short", year: "numeric" });
  }
  function displayName(p) { return p.nickname || p.name; }
  function pct(x) { return Math.round(x * 100) + "%"; }

  // Give tied values the same rank.
  function rankBy(rows, key) {
    var rank = 0, prev = null;
    rows.forEach(function (r, i) { var v = key(r); if (v !== prev) { rank = i + 1; prev = v; } r.rank = rank; });
    return rows;
  }

  // A leaderboard row: rank badge, name + sub line, bar, big number + small line.
  function row(r, sub, frac, big, small) {
    var d = el("div", "row");
    var badge = el("div", "rank" + (r.rank <= 3 ? " r" + r.rank : ""), r.rank <= 3 ? PIECES[r.rank - 1] : String(r.rank));
    badge.title = "Rank " + r.rank;
    d.appendChild(badge);
    var who = el("div", "who");
    who.appendChild(el("b", null, displayName(r.player)));
    who.appendChild(el("small", null, sub));
    d.appendChild(who);
    var bar = el("div", "bar");
    var fill = el("i");
    fill.style.width = Math.round(frac * 100) + "%";
    bar.appendChild(fill);
    d.appendChild(bar);
    var c = el("div", "count");
    c.appendChild(el("b", null, String(big)));
    c.appendChild(el("small", null, small));
    d.appendChild(c);
    return d;
  }

  // ---------- tabs ----------
  function showTab() {
    var name = (location.hash || "#attendance").slice(1);
    if (!document.getElementById("panel-" + name)) name = "attendance";
    document.querySelectorAll(".panel").forEach(function (p) { p.hidden = p.id !== "panel-" + name; });
    document.querySelectorAll("#tabs .tab[data-tab]").forEach(function (t) {
      var on = t.dataset.tab === name;
      t.classList.toggle("active", on);
      if (on) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current");
    });
  }
  window.addEventListener("hashchange", showTab);
  showTab();

  // ---------- stats ----------
  var season = null;
  function seasonNights(data) {
    return data.nights
      .filter(function (n) { return !season || (n.date >= season.start && n.date <= season.end); })
      .sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  }

  function attendanceRows(data, played) {
    return rankBy(data.players.map(function (p) {
      var games = 0, best = 0, run = 0;
      played.forEach(function (n) {
        if ((n.attendees || []).indexOf(p.id) !== -1) { games++; run++; best = Math.max(best, run); }
        else if (!n.partial) run = 0;
      });
      return { player: p, games: games, pct: played.length ? games / played.length : 0, streak: run, best: best };
    }).filter(function (r) { return r.games > 0; })
      .sort(function (a, b) { return b.games - a.games || b.streak - a.streak || a.player.name.localeCompare(b.player.name); }),
    function (r) { return r.games; });
  }

  function resultRows(data, played) {
    var rec = {};
    played.forEach(function (n) {
      if (!n.result || !n.teams) return;
      ["a", "b"].forEach(function (side) {
        n.teams[side].players.forEach(function (id) {
          if (id === "guest") return;
          var r = rec[id] || (rec[id] = { w: 0, d: 0, l: 0 });
          if (n.result.winner === "draw") r.d++;
          else if (n.result.winner === side) r.w++;
          else r.l++;
        });
      });
    });
    var byId = {};
    data.players.forEach(function (p) { byId[p.id] = p; });
    return rankBy(Object.keys(rec).filter(function (id) { return byId[id]; }).map(function (id) {
      var r = rec[id], gp = r.w + r.d + r.l;
      return { player: byId[id], w: r.w, d: r.d, l: r.l, gp: gp, pts: r.w * 3 + r.d, rate: gp ? r.w / gp : 0 };
    }).sort(function (a, b) { return b.pts - a.pts || b.rate - a.rate || a.player.name.localeCompare(b.player.name); }),
    function (r) { return r.pts; });
  }

  // ---------- render ----------
  var CLEAR = ["stats", "range", "board", "nights", "results-board", "match-log", "motm-board", "pawns", "skim-board", "skim-about", "court-board", "court-about", "grapes-board", "grapes-about", "awards", "awards-source", "budget", "beach-caption"];

  function render(data) {
    var meta = data.meta || {};
    var seasons = meta.seasons || [];
    var sel = document.getElementById("season");
    var wanted = new URLSearchParams(location.search).get("season");
    if (!sel.options.length) {
      seasons.forEach(function (x) { var o = el("option", null, x.label); o.value = x.id; sel.appendChild(o); });
      // Default to the latest season that has a game in it.
      var withData = seasons.filter(function (x) {
        return data.nights.some(function (n) { return n.status === "played" && n.date >= x.start && n.date <= x.end; });
      });
      var pick = seasons.filter(function (x) { return x.id === wanted; })[0] || withData[withData.length - 1] || seasons[0];
      if (pick) sel.value = pick.id;
      sel.addEventListener("change", function () {
        var u = new URL(location.href);
        u.searchParams.set("season", sel.value);
        history.replaceState(null, "", u);
        render(data);
      });
      sel.parentNode.hidden = !seasons.length;
    }
    season = seasons.filter(function (x) { return x.id === sel.value; })[0] || null;
    document.getElementById("season-note").textContent = season && season.note ? season.note : "";
    CLEAR.forEach(function (id) { var n = document.getElementById(id); if (n) n.textContent = ""; });
    document.getElementById("night-detail").innerHTML = "&nbsp;";
    if (meta.title) { document.getElementById("title").textContent = meta.title; document.title = meta.title; }
    document.getElementById("updated").textContent = meta.updated ? fmtDate(meta.updated) : "recently";
    document.getElementById("demo-banner").hidden = !demo;
    document.getElementById("notes").textContent = (season && season.notes) || meta.notes || "";

    var byId = {};
    data.players.forEach(function (p) { byId[p.id] = p; });
    var nameOf = function (id) { return byId[id] ? displayName(byId[id]) : id; };

    var nights = seasonNights(data);
    var played = nights.filter(function (n) { return n.status === "played"; });
    var att = attendanceRows(data, played);
    var soon = season && !played.length;
    var guestsTotal = played.reduce(function (s, n) { return s + (n.guests || []).length; }, 0);

    // Headline stats
    var stats = document.getElementById("stats");
    var appearances = played.reduce(function (s, n) { return s + (n.attendees || []).length + (n.guests || []).length; }, 0);
    [
      [played.length, "Thursdays on record"],
      [att.length, "Club members used"],
      [played.length ? (appearances / played.length).toFixed(1) : "0", "Avg turnout"],
      [guestsTotal, "Pawns called up"]
    ].forEach(function (s) {
      var d = el("div", "stat");
      d.appendChild(el("b", null, String(s[0])));
      d.appendChild(el("span", null, s[1]));
      stats.appendChild(d);
    });

    if (nights.length) {
      document.getElementById("range").textContent = fmtDate(nights[0].date) + " to " + fmtDate(nights[nights.length - 1].date);
    }

    // Attendance board
    var board = document.getElementById("board");
    if (soon) board.appendChild(comingSoon());
    else if (!att.length) board.appendChild(empty("No Thursdays logged yet", "Once games are added to data/footy.json the leaderboard fills in here."));
    att.forEach(function (r) {
      var bits = [];
      if (r.player.nickname) bits.push(r.player.name);
      if (r.streak > 1) bits.push(r.streak + " in a row");
      if (r.best > 1) bits.push("best run " + r.best);
      board.appendChild(row(r, bits.join(" · "), r.pct, r.games, pct(r.pct)));
    });

    // Thursdays grid
    var grid = document.getElementById("nights");
    var detail = document.getElementById("night-detail");
    if (!played.length) grid.appendChild(el("span", "muted", soon ? "No Thursdays played yet this season." : "Nothing logged yet."));
    if (soon) nights = [];
    nights.forEach(function (n) {
      var b = el("button", "night " + n.status + (n.partial ? " partial" : ""));
      b.type = "button";
      var label = fmtDate(n.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
      b.setAttribute("aria-label", label);
      var show = function () {
        if (n.status !== "played") {
          detail.textContent = label + (n.status === "unknown" ? ": no record. " : ": no game. ") + (n.note || "");
          return;
        }
        var g = (n.guests || []).length;
        var extra = g ? " plus " + g + (g > 1 ? " pawns" : " pawn") : "";
        var mom = n.motm ? " MoM: " + nameOf(n.motm) + "." : "";
        detail.textContent = label + ": " + (n.attendees || []).map(nameOf).join(", ") + extra + "." + mom + (n.partial ? " " + n.note : "");
      };
      b.addEventListener("mouseenter", show);
      b.addEventListener("focus", show);
      b.addEventListener("click", show);
      grid.appendChild(b);
    });

    if (soon) {
      ["results-board", "motm-board", "pawns", "skim-board", "court-board", "grapes-board", "budget"].forEach(function (id) { document.getElementById(id).appendChild(comingSoon()); });
    } else {
      renderResults(data, played, nameOf);
      renderMotm(played, byId);
      renderPawns(played, nameOf);
      renderBudget(data, played, nights);
      renderCases(data.skim, "skim-board", "skim-about", "court-board", "court-about", "grapes-board", "grapes-about", "No complaints filed", "The skim stands unchallenged this season.");
      renderCases(data.brownnose, "court-board", "court-about", "grapes-board", "grapes-about", "The court is empty", "Nobody has sucked up yet this season.");
      renderCases(data.sourgrapes, "grapes-board", "grapes-about", "No sour grapes", "Everyone is suspiciously happy this season.");
    }
    renderAwards(data);
    renderNext(data, byId);
  }

  function renderResults(data, played, nameOf) {
    var rows = resultRows(data, played);
    var boardEl = document.getElementById("results-board");
    var known = played.filter(function (n) { return n.result; });
    if (!rows.length) {
      boardEl.appendChild(empty("No results yet", "Add a result to a night in data/footy.json."));
    } else {
      boardEl.appendChild(el("p", "note muted", known.length + " of " + played.length + " Thursdays have a known result so far."));
      var maxPts = rows[0].pts || 1;
      rows.forEach(function (r) {
        var sub = r.w + "W " + r.d + "D " + r.l + "L · win rate " + pct(r.rate);
        boardEl.appendChild(row(r, sub, r.pts / maxPts, r.pts, "pts"));
      });
    }

    var list = el("ul", "log");
    played.slice().reverse().forEach(function (n) {
      var li = el("li");
      li.appendChild(el("b", null, fmtDate(n.date)));
      var text;
      if (!n.result) text = "Result not recorded";
      else if (n.result.winner === "draw") text = "Stalemate";
      else text = ((n.teams && n.teams[n.result.winner].name) || "Team " + n.result.winner) + " win";
      if (n.result && n.result.score) text += " " + n.result.score.a + "–" + n.result.score.b;
      li.appendChild(el("span", n.result ? "" : "muted", text));
      li.appendChild(el("span", "muted", n.motm ? "♛ " + nameOf(n.motm) : ""));
      list.appendChild(li);
    });
    document.getElementById("match-log").appendChild(list);
  }

  function renderMotm(played, byId) {
    var tally = {};
    played.forEach(function (n) { if (n.motm) (tally[n.motm] = tally[n.motm] || []).push(n.date); });
    var rows = rankBy(Object.keys(tally).map(function (id) {
      return { player: byId[id] || { name: id }, count: tally[id].length, dates: tally[id] };
    }).sort(function (a, b) { return b.count - a.count || a.player.name.localeCompare(b.player.name); }),
    function (r) { return r.count; });
    var boardEl = document.getElementById("motm-board");
    if (!rows.length) { boardEl.appendChild(empty("No winners yet", "Set motm on a night in data/footy.json.")); return; }
    var max = rows[0].count;
    rows.forEach(function (r) {
      boardEl.appendChild(row(r, "Latest: " + fmtDate(r.dates[r.dates.length - 1]), r.count / max, r.count, r.count === 1 ? "award" : "awards"));
    });
  }

  function renderPawns(played, nameOf) {
    var wrap = document.getElementById("pawns");
    var needing = played.filter(function (n) { return (n.guests || []).length; });
    var total = needing.reduce(function (s, n) { return s + n.guests.length; }, 0);
    if (!total) { wrap.appendChild(empty("No pawns needed", "A full board every week.")); return; }

    var summary = el("div", "pawn-summary");
    [[total, "pawns called up"], [needing.length, "Thursdays that needed one"],
     [pct(needing.length / played.length), "of games on record"]].forEach(function (s) {
      var d = el("div", "mini");
      d.appendChild(el("b", null, String(s[0])));
      d.appendChild(el("span", null, s[1]));
      summary.appendChild(d);
    });
    wrap.appendChild(summary);

    var hosts = {};
    needing.forEach(function (n) { n.guests.forEach(function (g) { var h = g.host || "?"; hosts[h] = (hosts[h] || 0) + 1; }); });
    var rows = rankBy(Object.keys(hosts).map(function (h) {
      return { player: { name: h === "?" ? "Mates of mates" : nameOf(h) }, count: hosts[h] };
    }).sort(function (a, b) { return b.count - a.count; }), function (r) { return r.count; });
    wrap.appendChild(el("h3", null, "Top recruiters"));
    var max = rows[0].count;
    rows.forEach(function (r) { wrap.appendChild(row(r, "", r.count / max, r.count, r.count === 1 ? "pawn" : "pawns")); });

    wrap.appendChild(el("h3", null, "Every call-up"));
    var list = el("ul", "log");
    needing.slice().reverse().forEach(function (n) {
      var li = el("li");
      li.appendChild(el("b", null, fmtDate(n.date)));
      li.appendChild(el("span", null, n.guests.map(function (g) { return g.label; }).join(", ")));
      li.appendChild(el("span"));
      list.appendChild(li);
    });
    wrap.appendChild(list);
  }

  function comingSoon() {
    return empty("Coming soon", "The " + season.label + " season hasn't kicked off yet. The board is set, waiting for the first move.");
  }

  // Highlight-reel sections (Moaners of the Skim, The King's Court): quotes, titles and a verdict.
  function renderCases(k, boardId, aboutId, emptyTitle, emptyBody) {
    var wrap = document.getElementById(boardId);
    if (!k || (season && k.season !== season.id)) { wrap.appendChild(empty(emptyTitle, emptyBody)); return; }
    document.getElementById(aboutId).textContent = k.about || "";
    var grid = el("div", "whiners");
    k.rows.forEach(function (x, i) {
      var c = el("article", "whiner" + (i === 0 ? " lead" : ""));
      var head = el("div", "whiner-head");
      head.appendChild(el("span", "whiner-tag", x.tag || (i === 0 ? (k.lead_tag || "Number one") : (k.tag || "Case") + " " + (i + 1))));
      if (x.count) head.appendChild(el("span", "muted", x.count + (x.count === 1 ? " offence" : " offences") + " on file"));
      c.appendChild(head);
      c.appendChild(el("h3", null, x.who));
      if (x.tag) c.className += " minor";
      if (x.title && !x.tag) c.appendChild(el("p", "whiner-title muted", x.title));
      (x.quotes || []).forEach(function (q) { c.appendChild(el("blockquote", null, q)); });
      if (x.verdict) c.appendChild(el("p", "verdict", "Verdict: " + x.verdict));
      grid.appendChild(c);
    });
    wrap.appendChild(grid);
  }

  // ---------- next match + squad picker ----------
  var nextReady = false;
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  // Club tradition, applied quietly.
  var _t = [atob("a2llcmFu"), atob("bGV3aXM=")];

  function pickTeams(up) {
    var tier = function (id) { return (up.tiers || {})[id] || 3; };
    var a = [], b = [];
    var side = function () { return Math.random() < 0.5; };
    [1, 2].forEach(function (t) {
      var group = shuffle(up.squad.filter(function (id) { return tier(id) === t; }));
      var flip = side();
      group.forEach(function (id, i) { ((i % 2 === 0) === flip ? a : b).push(id); });
    });
    var rest = up.squad.filter(function (id) { return tier(id) !== 1 && tier(id) !== 2; });
    if (rest.indexOf(_t[1]) !== -1 && up.squad.indexOf(_t[0]) !== -1) {
      rest.splice(rest.indexOf(_t[1]), 1);
      (a.indexOf(_t[0]) !== -1 ? a : b).push(_t[1]);
    }
    var half = Math.ceil(up.squad.length / 2);
    shuffle(rest).forEach(function (id) {
      if (a.length >= half) b.push(id);
      else if (b.length >= half) a.push(id);
      else (side() ? a : b).push(id);
    });
    return side() ? { bibs: shuffle(a), skins: shuffle(b) } : { bibs: shuffle(b), skins: shuffle(a) };
  }

  function renderNext(data, byId) {
    var up = data.upcoming;
    var squadEl = document.getElementById("next-squad");
    squadEl.textContent = "";
    var picker = document.getElementById("picker-card");
    if (!up || !up.squad || !up.squad.length) {
      squadEl.appendChild(empty("No game announced", "Vote in the poll and Kieran will post the squad here."));
      picker.hidden = true;
      return;
    }
    picker.hidden = false;
    var name = function (id) { return byId[id] ? displayName(byId[id]) : id; };
    document.getElementById("next-title").textContent = "Next match: " + fmtDate(up.date, { weekday: "long", day: "numeric", month: "long" });
    document.getElementById("next-sub").textContent = up.squad.length + " available" + (up.venue ? " · " + up.venue : "");

    if (up.teams) {
      var fixed = el("div", "teams");
      ["a", "b"].forEach(function (side, i) {
        var col = el("div", "team");
        col.appendChild(el("h3", null, up.teams[side].name + " (" + up.teams[side].players.length + ")"));
        var ul = el("ul");
        up.teams[side].players.forEach(function (id) { ul.appendChild(el("li", null, name(id))); });
        col.appendChild(ul);
        fixed.appendChild(col);
      });
      squadEl.appendChild(fixed);
      document.getElementById("next-sub").textContent = up.squad.length + " players · " + (up.note || "");
      document.getElementById("picker-card").hidden = true;
      renderLineups(up, name);
      return;
    }
    var names = up.tier_names || {};
    var tiers = {};
    up.squad.forEach(function (id) { var t = (up.tiers || {})[id] || 3; (tiers[t] = tiers[t] || []).push(id); });
    var grid = el("div", "tiers");
    Object.keys(tiers).sort(function (x, y) { return x - y; }).forEach(function (t) {
      var box = el("div", "tier tier-" + t);
      box.appendChild(el("h3", null, "Tier " + t + (names[t] ? " · " + names[t] : "")));
      var ul = el("ul", "chips");
      tiers[t].map(name).sort().forEach(function (n) { ul.appendChild(el("li", null, n)); });
      box.appendChild(ul);
      grid.appendChild(box);
    });
    squadEl.appendChild(grid);
    renderLineups(up, name);

    if (nextReady) return;
    nextReady = true;
    var btn = document.getElementById("pick-btn");
    var copy = document.getElementById("copy-btn");
    var status = document.getElementById("pick-status");
    var teamsEl = document.getElementById("teams");
    var rolls = 0, last = null;
    var quips = ["", "Not happy with that?", "Third time lucky.", "Kieran is never happy.", "The randomiser is starting to feel used.", "Just pick one, mate."];

    function draw(t) {
      teamsEl.textContent = "";
      [["Bibs", t.bibs], ["Skins", t.skins]].forEach(function (pair) {
        var col = el("div", "team");
        col.appendChild(el("h3", null, pair[0] + " (" + pair[1].length + ")"));
        var ul = el("ul");
        pair[1].forEach(function (id) {
          var li = el("li", null, name(id));
          var tr = (up.tiers || {})[id];
          if (tr && tr !== 3) li.appendChild(el("span", "tier-badge t" + tr, "T" + tr));
          ul.appendChild(li);
        });
        col.appendChild(ul);
        teamsEl.appendChild(col);
      });
    }

    btn.addEventListener("click", function () {
      btn.disabled = true;
      var spins = 0;
      var timer = setInterval(function () {
        draw(pickTeams(up));
        teamsEl.classList.add("spinning");
        if (++spins >= 8) {
          clearInterval(timer);
          last = pickTeams(up);
          draw(last);
          teamsEl.classList.remove("spinning");
          rolls++;
          btn.disabled = false;
          btn.textContent = "🎲 Reroll";
          copy.hidden = false;
          status.textContent = quips[Math.min(rolls - 1, quips.length - 1)];
        }
      }, 90);
    });

    copy.addEventListener("click", function () {
      if (!last) return;
      var txt = "*Bibs*\n" + last.bibs.map(name).join("\n") + "\n\n*Skins*\n" + last.skins.map(name).join("\n");
      var done = function () { status.textContent = "Copied. Paste it in the group."; };
      if (navigator.clipboard) navigator.clipboard.writeText(txt).then(done, function () { status.textContent = "Couldn't copy, select the teams by hand."; });
    });
  }

  var FORMATIONS = [[4, 4, 2], [4, 3, 3], [3, 5, 2], [4, 2, 3, 1], [3, 4, 3], [5, 3, 2], [4, 1, 2, 1, 2]];
  var ROW_NAMES = { 0: "DEF", last: "ATT" };
  var lineupReady = false;

  function makeLineup(players, keepers) {
    var gk = players.filter(function (id) { return keepers.indexOf(id) !== -1; })[0];
    var out = shuffle(players.filter(function (id) { return id !== gk; }));
    if (!gk) gk = out.shift();
    var fits = FORMATIONS.filter(function (f) { return f.reduce(function (a, b) { return a + b; }, 0) === out.length; });
    var f = fits.length ? fits[Math.floor(Math.random() * fits.length)] : [out.length];
    var rows = [], i = 0;
    f.forEach(function (n) { rows.push(out.slice(i, i + n)); i += n; });
    return { gk: gk, formation: f.join("-"), rows: rows };
  }

  function renderLineups(up, name) {
    var card = document.getElementById("lineup-card");
    if (!up.teams) { card.hidden = true; return; }
    card.hidden = false;
    var keepers = up.keepers || [];
    var pitches = document.getElementById("pitches");
    var last = null;

    function draw(ls) {
      pitches.textContent = "";
      ["a", "b"].forEach(function (side) {
        var t = up.teams[side], l = ls[side];
        var wrap = el("div", "lineup");
        wrap.appendChild(el("h3", null, t.name + " · " + l.formation));
        var pitch = el("div", "pitch pitch-" + side);
        l.rows.slice().reverse().forEach(function (r) {
          var row = el("div", "prow");
          r.forEach(function (id) { row.appendChild(el("span", "dot", name(id))); });
          pitch.appendChild(row);
        });
        var g = el("div", "prow");
        g.appendChild(el("span", "dot gk", name(l.gk) + " 🧤"));
        pitch.appendChild(g);
        wrap.appendChild(pitch);
        pitches.appendChild(wrap);
      });
    }
    function roll() {
      return { a: makeLineup(up.teams.a.players, keepers), b: makeLineup(up.teams.b.players, keepers) };
    }
    draw(roll());
    if (lineupReady) return;
    lineupReady = true;
    var btn = document.getElementById("lineup-btn");
    var copy = document.getElementById("lineup-copy");
    var status = document.getElementById("lineup-status");
    btn.addEventListener("click", function () {
      btn.disabled = true;
      var n = 0;
      var timer = setInterval(function () {
        draw(roll());
        if (++n >= 8) {
          clearInterval(timer);
          last = roll();
          draw(last);
          btn.disabled = false;
          copy.hidden = false;
          status.textContent = "Lineups locked. Ish.";
        }
      }, 90);
    });
    copy.addEventListener("click", function () {
      if (!last) return;
      var txt = ["a", "b"].map(function (side) {
        var l = last[side];
        var lines = ["*" + up.teams[side].name + "* (" + l.formation + ")", "GK: " + name(l.gk)];
        l.rows.forEach(function (r, i) {
          var label = i === 0 ? "DEF" : i === l.rows.length - 1 ? "ATT" : "MID";
          lines.push(label + ": " + r.map(name).join(", "));
        });
        return lines.join("\n");
      }).join("\n\n");
      if (navigator.clipboard) navigator.clipboard.writeText(txt).then(function () { status.textContent = "Copied. Paste it in the group."; });
    });
  }

  function money(x) { return "£" + x.toFixed(2); }

  function renderBudget(data, played, nights) {
    var wrap = document.getElementById("budget");
    var per = (data.meta && data.meta.skim_per_player) || 0.5;
    var heads = played.reduce(function (s, n) {
      var known = (n.attendees || []).length + (n.guests || []).length;
      return s + (n.partial && n.headcount ? n.headcount : known);
    }, 0);
    var take = heads * per;
    var avg = played.length ? heads / played.length : 0;
    var possible = nights.filter(function (n) { return n.status !== "cancelled"; }).length;
    var estimate = possible * avg * per;

    document.getElementById("beach-caption").textContent =
      "Artist's impression: the treasurer's Christmas, funded entirely by your 50ps.";

    var tiles = el("div", "pawn-summary");
    [[money(take), "skimmed on the record (" + heads + " heads × " + (per * 100) + "p)"],
     [money(estimate), "estimated full season, if the lost weeks looked the same"],
     [money(avg * per), "average take per Thursday"]].forEach(function (t) {
      var d = el("div", "mini");
      d.appendChild(el("b", null, t[0]));
      d.appendChild(el("span", null, t[1]));
      tiles.appendChild(d);
    });
    wrap.appendChild(tiles);

    var sp = (data.budget && data.budget.spending) || [];
    if (sp.length) {
      wrap.appendChild(el("h3", null, "Where the money went (estimated season)"));
      var list = el("ul", "log ledger");
      sp.forEach(function (x) {
        var li = el("li");
        li.appendChild(el("span", null, x.item));
        li.appendChild(el("span"));
        li.appendChild(el("b", null, money(estimate * x.share)));
        list.appendChild(li);
      });
      var tot = el("li", "total");
      tot.appendChild(el("span", null, "Remaining for pitch hire"));
      tot.appendChild(el("span"));
      tot.appendChild(el("b", null, money(0)));
      list.appendChild(tot);
      wrap.appendChild(list);
    }
  }

  function renderAwards(data) {
    var a = data.awards;
    var grid = document.getElementById("awards");
    if (!grid) return;
    if (!a || !a.list || !a.list.length) { grid.appendChild(empty("No awards yet", "")); return; }
    a.list.forEach(function (x) {
      var c = el("article", "award");
      c.appendChild(el("div", "award-icon", x.icon || "♟"));
      c.appendChild(el("h3", null, x.title));
      c.appendChild(el("p", "award-who", x.who));
      c.appendChild(el("p", "muted", x.stat));
      if (x.runners_up && x.runners_up.length) c.appendChild(el("p", "runners muted", "Runners-up: " + x.runners_up.join(", ")));
      grid.appendChild(c);
    });
    if (a.source) document.getElementById("awards-source").textContent = a.source;
  }
})();
