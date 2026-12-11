// Thursday Footy: renders the site from data/footy.json.
// Add ?demo to the URL to preview with made-up data from data/sample.json.
(function () {
  "use strict";

  var demo = new URLSearchParams(location.search).has("demo");
  var src = demo ? "data/sample.json" : "data/footy.json";

  fetch(src, { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(render)
    .catch(function (e) {
      document.getElementById("board").appendChild(empty("Couldn't load the data", String(e)));
    });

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

  // Shared helpers, kept small so wins / MoM tables can reuse them later.
  function displayName(p) { return p.nickname || p.name; }

  function attendanceTable(data) {
    var start = data.meta && data.meta.season_start;
    var nights = data.nights
      .filter(function (n) { return !start || n.date >= start; })
      .sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    var played = nights.filter(function (n) { return n.status === "played"; });

    var rows = data.players.map(function (p) {
      var games = 0, streak = 0, best = 0, run = 0;
      played.forEach(function (n) {
        if ((n.attendees || []).indexOf(p.id) !== -1) { games++; run++; best = Math.max(best, run); }
        else if (!n.partial) run = 0;
      });
      streak = run;
      return { player: p, games: games, pct: played.length ? games / played.length : 0, streak: streak, best: best };
    }).filter(function (r) { return r.games > 0; });

    rows.sort(function (a, b) { return b.games - a.games || b.streak - a.streak || a.player.name.localeCompare(b.player.name); });

    var rank = 0, prev = null;
    rows.forEach(function (r, i) { if (r.games !== prev) { rank = i + 1; prev = r.games; } r.rank = rank; });

    return { nights: nights, played: played, rows: rows };
  }

  function render(data) {
    var meta = data.meta || {};
    document.getElementById("updated").textContent = meta.updated ? fmtDate(meta.updated) : "recently";
    document.getElementById("demo-banner").hidden = !demo;
    if (meta.notes) document.getElementById("notes").textContent = meta.notes;

    var t = attendanceTable(data);
    var byId = {};
    data.players.forEach(function (p) { byId[p.id] = p; });

    // Headline stats
    var stats = document.getElementById("stats");
    var totalAppearances = t.played.reduce(function (s, n) { return s + (n.attendees || []).length; }, 0);
    [
      [t.played.length, "Thursdays on record"],
      [t.rows.length, "Players used"],
      [t.played.length ? (totalAppearances / t.played.length).toFixed(1) : "0", "Avg turnout"]
    ].forEach(function (s) {
      var d = el("div", "stat");
      d.appendChild(el("b", null, String(s[0])));
      d.appendChild(el("span", null, s[1]));
      stats.appendChild(d);
    });

    if (t.nights.length) {
      document.getElementById("range").textContent =
        fmtDate(t.nights[0].date) + " to " + fmtDate(t.nights[t.nights.length - 1].date);
    }

    // Leaderboard
    var board = document.getElementById("board");
    if (!t.rows.length) {
      board.appendChild(empty("No Thursdays logged yet", "Once games are added to data/footy.json the leaderboard fills in here."));
    }
    t.rows.forEach(function (r) {
      var row = el("div", "row");
      row.appendChild(el("div", "rank" + (r.rank <= 3 ? " r" + r.rank : ""), String(r.rank)));

      var who = el("div", "who");
      who.appendChild(el("b", null, displayName(r.player)));
      var bits = [];
      if (r.player.nickname) bits.push(r.player.name);
      if (r.streak > 1) bits.push(r.streak + " in a row");
      if (r.best > 1) bits.push("best run " + r.best);
      who.appendChild(el("small", null, bits.join(" · ")));
      row.appendChild(who);

      var bar = el("div", "bar");
      var fill = el("i");
      fill.style.width = Math.round(r.pct * 100) + "%";
      bar.appendChild(fill);
      bar.title = Math.round(r.pct * 100) + "% of Thursdays on record";
      row.appendChild(bar);

      var c = el("div", "count");
      c.appendChild(el("b", null, String(r.games)));
      c.appendChild(el("small", null, Math.round(r.pct * 100) + "%"));
      row.appendChild(c);
      board.appendChild(row);
    });

    // Thursdays grid
    var grid = document.getElementById("nights");
    var detail = document.getElementById("night-detail");
    if (!t.nights.length) grid.appendChild(el("span", "muted", "Nothing logged yet."));
    t.nights.forEach(function (n) {
      var b = el("button", "night " + n.status + (n.partial ? " partial" : ""));
      b.type = "button";
      var label = fmtDate(n.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
      b.setAttribute("aria-label", label);
      var show = function () {
        if (n.status !== "played") {
          detail.textContent = label + (n.status === "unknown" ? ": no record. " : ": no game. ") + (n.note || "");
          return;
        }
        var names = (n.attendees || []).map(function (id) { return byId[id] ? displayName(byId[id]) : id; });
        var g = n.guests ? " plus " + n.guests + (n.guests > 1 ? " guests" : " guest") : "";
        detail.textContent = label + ": " + names.join(", ") + g + "." + (n.partial ? " " + n.note : "");
      };
      b.addEventListener("mouseenter", show);
      b.addEventListener("focus", show);
      b.addEventListener("click", show);
      grid.appendChild(b);
    });
  }
})();
