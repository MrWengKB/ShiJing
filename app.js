(() => {
  const state = {
    data: null,
    pinyin: {},
    poems: [],
    byId: new Map(),
    tree: [], // [{ lv1, count, children: [{ lv2, items: [...] }] }]
    currentId: null,
    showPinyin: true,
    showAiTrans: false,
    showTonglun: false,
    showXu: false,
    showLu: false,
    showQi: false,
    showHan: false,
    fontScale: 1.32,
    expandedLv1: new Set(["國風"]),
    expandedLv2: new Set(["周南"]),
    expandedShi: new Set(),
  };

  const els = {
    sidebar: document.getElementById("sidebar"),
    backdrop: document.getElementById("backdrop"),
    menuBtn: document.getElementById("menuBtn"),
    brandHome: document.getElementById("brandHome"),
    searchInput: document.getElementById("searchInput"),
    searchClear: document.getElementById("searchClear"),
    expandAllBtn: document.getElementById("expandAllBtn"),
    collapseAllBtn: document.getElementById("collapseAllBtn"),
    tocContainer: document.getElementById("tocContainer"),
    breadcrumb: document.getElementById("breadcrumb"),
    mainContent: document.getElementById("mainContent"),
    togglePinyinBtn: document.getElementById("togglePinyinBtn"),
    fontDownBtn: document.getElementById("fontDownBtn"),
    fontUpBtn: document.getElementById("fontUpBtn"),
  };

  function esc(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // 繁簡通檢與異體字展開（沿用 ThreeKingdoms fold.js）
  function toRx(term) {
    const EXP = window.EXP || {};
    let src = "";
    for (const ch of term) {
      const alts = EXP[ch];
      src += alts
        ? "[" + alts.replace(/[\\\]^-]/g, "\\$&") + "]"
        : ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }
    return new RegExp(src, "giu");
  }

  function hasRx(re, s) {
    re.lastIndex = 0;
    return re.test(s);
  }

  function highlightRange(raw, rxList, start, end) {
    const marks = [];
    for (const t of rxList) {
      t.lastIndex = start;
      let m;
      while ((m = t.exec(raw)) && m.index < end) {
        marks.push([m.index, m.index + m[0].length]);
        if (!m[0].length) t.lastIndex++;
      }
    }
    marks.sort((x, y) => x[0] - y[0]);
    let html = "";
    let cur = start;
    for (const [a, b] of marks) {
      if (a < cur) {
        if (b > cur) {
          html += "<mark>" + esc(raw.slice(cur, b)) + "</mark>";
          cur = b;
        }
        continue;
      }
      html += esc(raw.slice(cur, a)) + "<mark>" + esc(raw.slice(a, b)) + "</mark>";
      cur = b;
    }
    html += esc(raw.slice(cur, end));
    return html;
  }

  function searchPoems(query) {
    const terms = query.trim().split(/\s+/).filter(Boolean);
    if (!terms.length) return { terms: [], rxList: [], hits: [] };
    const rxList = terms.map(toRx);
    const hits = [];
    for (const p of state.poems) {
      const fullText = p.stanzas.map((st) => st.join(" ")).join(" ");
      const metaText = `${p.lv1} ${p.lv2} ${p.shi_group || ""} ${p.title}`;
      const combined = `${metaText} ${fullText}`;
      if (rxList.every((re) => hasRx(re, combined))) {
        let snippetHtml = "";
        let pos = -1;
        for (const re of rxList) {
          re.lastIndex = 0;
          const m = re.exec(fullText);
          if (m && (pos < 0 || m.index < pos)) pos = m.index;
        }
        if (pos >= 0) {
          const a = Math.max(0, pos - 12);
          const b = Math.min(fullText.length, pos + 44);
          snippetHtml =
            (a > 0 ? "…" : "") +
            highlightRange(fullText, rxList, a, b) +
            (b < fullText.length ? "…" : "");
        } else if (p.stanzas.length > 0) {
          snippetHtml = esc(p.stanzas[0][0] || "");
        } else {
          snippetHtml = "有其義而亡其辭（笙詩）";
        }
        const titleHtml = highlightRange(p.title, rxList, 0, p.title.length);
        hits.push({ poem: p, titleHtml, snippetHtml });
      }
    }
    return { terms, rxList, hits };
  }

  function buildTree(poems) {
    const lv1Map = new Map();
    const tree = [];
    for (const p of poems) {
      if (!lv1Map.has(p.lv1)) {
        const node1 = { lv1: p.lv1, children: [], lv2Map: new Map(), total: 0, poemCount: 0 };
        lv1Map.set(p.lv1, node1);
        tree.push(node1);
      }
      const n1 = lv1Map.get(p.lv1);
      n1.total++;
      if (!p.is_shengshi) n1.poemCount++;

      if (!n1.lv2Map.has(p.lv2)) {
        const node2 = { lv2: p.lv2, items: [], shiGroups: [], shiMap: new Map(), poemCount: 0 };
        n1.lv2Map.set(p.lv2, node2);
        n1.children.push(node2);
      }
      const n2 = n1.lv2Map.get(p.lv2);
      n2.items.push(p);
      if (!p.is_shengshi) n2.poemCount++;

      if (p.shi_group) {
        if (!n2.shiMap.has(p.shi_group)) {
          const sg = { name: p.shi_group, key: `${p.lv2}::${p.shi_group}`, items: [], poemCount: 0 };
          n2.shiMap.set(p.shi_group, sg);
          n2.shiGroups.push(sg);
        }
        const sg = n2.shiMap.get(p.shi_group);
        sg.items.push(p);
        if (!p.is_shengshi) sg.poemCount++;
      }
    }
    return tree;
  }

  function closeSidebar() {
    els.sidebar.classList.remove("open");
    els.backdrop.classList.remove("visible");
  }

  function openSidebar() {
    els.sidebar.classList.add("open");
    els.backdrop.classList.add("visible");
  }

  function renderToc() {
    const q = els.searchInput.value.trim();
    els.searchClear.classList.toggle("visible", q.length > 0);

    if (q) {
      renderSearchResults(q);
      return;
    }

    const frag = document.createDocumentFragment();
    for (const n1 of state.tree) {
      const g1 = document.createElement("div");
      g1.className = "lv1-group" + (state.expandedLv1.has(n1.lv1) ? " expanded" : "");

      const btn1 = document.createElement("button");
      btn1.type = "button";
      btn1.className = "lv1-btn";
      btn1.innerHTML = `<span class="lv1-left"><span class="chevron">▸</span><span>${esc(n1.lv1)}</span></span><span class="count-badge">${n1.poemCount}篇</span>`;
      btn1.addEventListener("click", () => {
        if (state.expandedLv1.has(n1.lv1)) {
          state.expandedLv1.delete(n1.lv1);
          g1.classList.remove("expanded");
        } else {
          state.expandedLv1.add(n1.lv1);
          g1.classList.add("expanded");
        }
      });

      const c1 = document.createElement("div");
      c1.className = "lv1-children";

      for (const n2 of n1.children) {
        const g2 = document.createElement("div");
        g2.className = "lv2-group" + (state.expandedLv2.has(n2.lv2) ? " expanded" : "");

        const btn2 = document.createElement("button");
        btn2.type = "button";
        btn2.className = "lv2-btn";
        const shengCount = n2.items.length - n2.poemCount;
        const badge = shengCount > 0 ? `${n2.poemCount}+${shengCount}` : `${n2.poemCount}`;
        btn2.innerHTML = `<span class="lv1-left"><span class="chevron">▸</span><span>${esc(n2.lv2)}</span></span><span class="count-badge">${badge}</span>`;
        btn2.addEventListener("click", () => {
          if (state.expandedLv2.has(n2.lv2)) {
            state.expandedLv2.delete(n2.lv2);
            g2.classList.remove("expanded");
          } else {
            state.expandedLv2.add(n2.lv2);
            g2.classList.add("expanded");
          }
        });

        const c2 = document.createElement("div");
        c2.className = "lv2-children";

        const makePoemBtn = (p) => {
          const btn3 = document.createElement("button");
          btn3.type = "button";
          btn3.className =
            "lv3-item" +
            (p.id === state.currentId ? " active" : "") +
            (p.is_shengshi ? " shengshi" : "");
          btn3.dataset.id = p.id;
          const meta = p.is_shengshi ? "笙詩" : "";
          btn3.innerHTML = `<span>${esc(p.title)}</span>${meta ? `<span class="item-meta">${meta}</span>` : ""}`;
          btn3.addEventListener("click", () => {
            selectPoem(p.id);
            closeSidebar();
          });
          return btn3;
        };

        if (n2.shiGroups.length > 0) {
          for (const sg of n2.shiGroups) {
            const gs = document.createElement("div");
            gs.className = "shi-group" + (state.expandedShi.has(sg.key) ? " expanded" : "");

            const btns = document.createElement("button");
            btns.type = "button";
            btns.className = "shi-btn";
            const sgSheng = sg.items.length - sg.poemCount;
            const sgBadge = sgSheng > 0 ? `${sg.poemCount}+${sgSheng}` : `${sg.poemCount}`;
            btns.innerHTML = `<span class="lv1-left"><span class="chevron">▸</span><span>${esc(sg.name)}</span></span><span class="count-badge">${sgBadge}</span>`;
            btns.addEventListener("click", () => {
              if (state.expandedShi.has(sg.key)) {
                state.expandedShi.delete(sg.key);
                gs.classList.remove("expanded");
              } else {
                state.expandedShi.add(sg.key);
                gs.classList.add("expanded");
              }
            });

            const cs = document.createElement("div");
            cs.className = "shi-children";
            for (const p of sg.items) cs.appendChild(makePoemBtn(p));

            gs.appendChild(btns);
            gs.appendChild(cs);
            c2.appendChild(gs);
          }
        } else {
          for (const p of n2.items) c2.appendChild(makePoemBtn(p));
        }

        g2.appendChild(btn2);
        g2.appendChild(c2);
        c1.appendChild(g2);
      }

      g1.appendChild(btn1);
      g1.appendChild(c1);
      frag.appendChild(g1);
    }

    els.tocContainer.innerHTML = "";
    els.tocContainer.appendChild(frag);
  }

  function renderSearchResults(q) {
    const { hits } = searchPoems(q);

    els.tocContainer.innerHTML = "";
    const info = document.createElement("div");
    info.className = "search-results-info";
    info.textContent = `找到 ${hits.length} 筆結果`;
    els.tocContainer.appendChild(info);

    const frag = document.createDocumentFragment();
    for (const h of hits.slice(0, 120)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "search-hit";
      btn.innerHTML = `<div><span class="search-hit-title">${h.titleHtml}</span><span class="search-hit-path">${esc(h.poem.lv1)}・${esc(h.poem.lv2)}</span></div><div class="search-hit-snippet">${h.snippetHtml}</div>`;
      btn.addEventListener("click", () => {
        selectPoem(h.poem.id);
        closeSidebar();
      });
      frag.appendChild(btn);
    }
    els.tocContainer.appendChild(frag);
  }

  function renderHome() {
    state.currentId = null;
    els.breadcrumb.innerHTML = `詩經<span class="sep">›</span>總目`;

    let overviewHtml = "";
    for (const n1 of state.tree) {
      overviewHtml += `<section class="overview-section"><h2>${esc(n1.lv1)}</h2>`;
      const hasAnyShi = n1.children.some((n2) => n2.shiGroups.length > 0);
      if (!hasAnyShi) {
        overviewHtml += `<div class="overview-grid">`;
        for (const n2 of n1.children) {
          const firstId = n2.items[0].id;
          overviewHtml += `
            <button type="button" class="overview-card" data-jump="${esc(firstId)}" data-lv1="${esc(n1.lv1)}" data-lv2="${esc(n2.lv2)}">
              <div class="overview-card-name">${esc(n2.lv2)}</div>
              <div class="overview-card-meta">${n2.poemCount} 篇 · 首篇《${esc(n2.items[0].title)}》</div>
            </button>
          `;
        }
        overviewHtml += `</div>`;
      } else {
        const plainLv2 = [];
        for (const n2 of n1.children) {
          if (n2.shiGroups.length > 0) {
            const shengCount = n2.items.length - n2.poemCount;
            const subMeta = shengCount > 0 ? `${n2.poemCount} 篇（含 ${shengCount} 笙詩）` : `${n2.poemCount} 篇`;
            overviewHtml += `<h3 class="overview-subhead">${esc(n2.lv2)}<span class="overview-submeta">${subMeta}</span></h3>`;
            overviewHtml += `<div class="overview-grid">`;
            for (const sg of n2.shiGroups) {
              const firstId = sg.items[0].id;
              const sgSheng = sg.items.length - sg.poemCount;
              const sgDesc = sgSheng > 0 ? `${sg.poemCount} 篇 + ${sgSheng} 笙詩` : `${sg.poemCount} 篇`;
              overviewHtml += `
                <button type="button" class="overview-card" data-jump="${esc(firstId)}" data-lv1="${esc(n1.lv1)}" data-lv2="${esc(n2.lv2)}" data-shi="${esc(sg.key)}">
                  <div class="overview-card-name">${esc(sg.name)}</div>
                  <div class="overview-card-meta">${sgDesc} · 首篇《${esc(sg.items[0].title)}》</div>
                </button>
              `;
            }
            overviewHtml += `</div>`;
          } else {
            plainLv2.push(n2);
          }
        }
        if (plainLv2.length > 0) {
          overviewHtml += `<h3 class="overview-subhead">${plainLv2.map((x) => esc(x.lv2)).join(" · ")}</h3>`;
          overviewHtml += `<div class="overview-grid">`;
          for (const n2 of plainLv2) {
            const firstId = n2.items[0].id;
            overviewHtml += `
              <button type="button" class="overview-card" data-jump="${esc(firstId)}" data-lv1="${esc(n1.lv1)}" data-lv2="${esc(n2.lv2)}">
                <div class="overview-card-name">${esc(n2.lv2)}</div>
                <div class="overview-card-meta">${n2.poemCount} 篇 · 首篇《${esc(n2.items[0].title)}》</div>
              </button>
            `;
          }
          overviewHtml += `</div>`;
        }
      }
      overviewHtml += `</section>`;
    }

    els.mainContent.innerHTML = `
      <section class="hero">
        <h2 class="hero-title"><img src="img/title.png" alt="詩經" class="hero-title-img"></h2>
        <div class="hero-search-wrap">
          <div class="hero-search-box">
            <input type="search" id="homeSearchInput" placeholder="檢索篇名、分類或詩句（支援繁簡通檢，多詞以空格分隔）……" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="檢索詩經全文">
            <button type="button" class="search-clear" id="homeSearchClear" aria-label="清除搜尋">×</button>
          </div>
        </div>
      </section>
      <div id="homeSearchResults" class="home-search-results" hidden></div>
      <div id="homeOverview">${overviewHtml}</div>
    `;

    const homeInput = document.getElementById("homeSearchInput");
    const homeClear = document.getElementById("homeSearchClear");
    const homeResults = document.getElementById("homeSearchResults");
    const homeOverview = document.getElementById("homeOverview");

    const runHomeSearch = () => {
      const q = homeInput.value.trim();
      homeClear.classList.toggle("visible", q.length > 0);
      if (!q) {
        homeResults.hidden = true;
        homeResults.innerHTML = "";
        homeOverview.hidden = false;
        return;
      }
      const { hits } = searchPoems(q);
      homeOverview.hidden = true;
      homeResults.hidden = false;
      if (hits.length === 0) {
        homeResults.innerHTML = `<p class="home-search-stat">未找到符合「${esc(q)}」的篇目或詩句。</p>`;
        return;
      }
      let rhtml = `<p class="home-search-stat">找到 ${hits.length} 篇相關篇目</p><div class="home-hit-list">`;
      for (const h of hits.slice(0, 120)) {
        const shiPart = h.poem.shi_group ? `・${esc(h.poem.shi_group)}` : "";
        rhtml += `
          <button type="button" class="home-hit-card" data-id="${esc(h.poem.id)}">
            <div class="home-hit-head">
              <span class="home-hit-title">${h.titleHtml}</span>
              <span class="home-hit-path">${esc(h.poem.lv1)}・${esc(h.poem.lv2)}${shiPart}</span>
            </div>
            <div class="home-hit-snippet">${h.snippetHtml}</div>
          </button>
        `;
      }
      rhtml += `</div>`;
      homeResults.innerHTML = rhtml;
      homeResults.querySelectorAll(".home-hit-card").forEach((btn) => {
        btn.addEventListener("click", () => selectPoem(btn.dataset.id));
      });
    };

    homeInput.addEventListener("input", runHomeSearch);
    homeClear.addEventListener("click", () => {
      homeInput.value = "";
      runHomeSearch();
      homeInput.focus();
    });

    els.mainContent.querySelectorAll(".overview-card").forEach((card) => {
      card.addEventListener("click", () => {
        state.expandedLv1.add(card.dataset.lv1);
        state.expandedLv2.add(card.dataset.lv2);
        if (card.dataset.shi) state.expandedShi.add(card.dataset.shi);
        selectPoem(card.dataset.jump);
      });
    });

    renderToc();
  }

  function renderPoemLine(line) {
    if (!state.showPinyin) return esc(line);
    let out = "";
    for (const ch of line) {
      const py = state.pinyin[ch];
      if (py) {
        out += `<ruby>${esc(ch)}<rp>(</rp><rt>${esc(py)}</rt><rp>)</rp></ruby>`;
      } else {
        out += esc(ch);
      }
    }
    return out;
  }

  function renderPoem(poem) {
    const idx = state.poems.indexOf(poem);
    const prev = idx > 0 ? state.poems[idx - 1] : null;
    const next = idx < state.poems.length - 1 ? state.poems[idx + 1] : null;

    const shiPart = poem.shi_group ? `<span class="sep">›</span>${esc(poem.shi_group)}` : "";
    els.breadcrumb.innerHTML = `${esc(poem.lv1)}<span class="sep">›</span>${esc(poem.lv2)}${shiPart}<span class="sep">›</span><strong>${esc(poem.title)}</strong>`;

    const kickerParts = [poem.lv1, poem.lv2];
    if (poem.shi_group) kickerParts.push(poem.shi_group);
    if (poem.poem_num) kickerParts.push(`第 ${poem.poem_num} 篇`);

    let aiBarHtml = "";
    let bodyHtml = "";
    if (poem.is_shengshi) {
      bodyHtml = `<div class="shengshi-box">有其義而亡其辭（笙詩，僅存篇目）</div>`;
    } else {
      const hasAi = poem.ai_trans && poem.ai_trans.length > 0;
      if (hasAi) {
        aiBarHtml = `
          <div class="poem-inline-bar">
            <button type="button" class="inline-toggle-btn${state.showAiTrans ? " active" : ""}" id="aiTransToggleBtn" aria-pressed="${state.showAiTrans ? "true" : "false"}">AI譯文</button>
          </div>
        `;
      }
      bodyHtml = `<div class="poem-body${state.showPinyin ? " with-pinyin" : ""}${state.showAiTrans ? " show-ai-trans" : ""}" id="poemBody">`;
      for (let i = 0; i < poem.stanzas.length; i++) {
        const st = poem.stanzas[i];
        bodyHtml += `<div class="stanza">`;
        for (const line of st) {
          bodyHtml += `<p class="stanza-line">${renderPoemLine(line)}</p>`;
        }
        if (hasAi && poem.ai_trans[i]) {
          const transHtml = poem.ai_trans[i]
            .split("\n")
            .map((seg) => `<p>${esc(seg)}</p>`)
            .join("");
          bodyHtml += `<div class="stanza-trans">${transHtml}</div>`;
        }
        bodyHtml += `</div>`;
      }
      bodyHtml += `</div>`;
    }

    const commentaryItems = [];
    if (poem.tonglun && poem.tonglun.length > 0) {
      const tlHtml = poem.tonglun
        .map((para) => `<p class="tonglun-para">${esc(para)}</p>`)
        .join("");
      commentaryItems.push({
        key: "showTonglun",
        title: "詩經通論",
        cls: "commentary-tonglun",
        bodyHtml: tlHtml,
      });
    }
    if (poem.xu) {
      commentaryItems.push({
        key: "showXu",
        title: "毛詩序",
        cls: "commentary-xu",
        bodyHtml: `<p>${esc(poem.xu)}</p>`,
      });
    }
    const schools = [
      { key: "showLu", code: "lu", title: "魯詩說", cls: "commentary-lu" },
      { key: "showQi", code: "qi", title: "齊詩說", cls: "commentary-qi" },
      { key: "showHan", code: "han", title: "韓詩說", cls: "commentary-han" },
    ];
    for (const sc of schools) {
      const entries = (poem.sanjia || []).filter((s) => (s.schools || []).includes(sc.code));
      if (entries.length > 0) {
        const blocks = entries
          .map((s) => {
            const sub = s.label !== sc.title ? `<div class="sanjia-label">${esc(s.label)}</div>` : "";
            return `<div class="sanjia-entry">${sub}<p>${esc(s.text).replace(/\n+/g, "<br>")}</p></div>`;
          })
          .join("");
        commentaryItems.push({
          key: sc.key,
          title: sc.title,
          cls: sc.cls,
          bodyHtml: blocks,
        });
      }
    }

    let commentariesHtml = "";
    if (commentaryItems.length > 0) {
      commentariesHtml = `<section class="commentary-stack" aria-label="詩序與三家詩說">`;
      for (const item of commentaryItems) {
        const isOpen = Boolean(state[item.key]);
        commentariesHtml += `
          <div class="commentary-card ${item.cls}${isOpen ? " open" : ""}" data-key="${item.key}">
            <button type="button" class="commentary-toggle" aria-expanded="${isOpen ? "true" : "false"}">
              <span class="commentary-title">${esc(item.title)}</span>
              <span class="commentary-caret">▸</span>
            </button>
            <div class="commentary-body">${item.bodyHtml}</div>
          </div>
        `;
      }
      commentariesHtml += `</section>`;
    }

    const wsUrl = "https://zh.wikisource.org/wiki/" + encodeURIComponent(poem.ws_page);

    els.mainContent.innerHTML = `
      <article>
        <header class="poem-header">
          <div class="poem-kicker">${esc(kickerParts.join(" · "))}</div>
          <h2 class="poem-title">${esc(poem.title)}</h2>
          ${poem.chapter_note ? `<div class="poem-chapter-note">${esc(poem.chapter_note)}</div>` : ""}
        </header>
        ${aiBarHtml}
        ${bodyHtml}
        ${commentariesHtml}
        <div style="text-align:center;font-size:0.8rem;font-family:var(--sans);color:var(--subtle);">
          <a href="${wsUrl}" target="_blank" rel="noopener">查看維基文庫原頁 ↗</a>
        </div>
        <nav class="poem-nav" aria-label="上下篇切換">
          <button type="button" class="nav-btn prev" id="prevBtn" ${prev ? "" : "disabled"}>
            <span class="nav-dir">← 上一篇</span>
            <span class="nav-name">${prev ? esc(prev.lv2 + " · " + prev.title) : "已至首篇"}</span>
          </button>
          <button type="button" class="nav-btn next" id="nextBtn" ${next ? "" : "disabled"}>
            <span class="nav-dir">下一篇 →</span>
            <span class="nav-name">${next ? esc(next.lv2 + " · " + next.title) : "已至末篇"}</span>
          </button>
        </nav>
      </article>
    `;

    const aiBtn = document.getElementById("aiTransToggleBtn");
    const poemBody = document.getElementById("poemBody");
    if (aiBtn && poemBody) {
      aiBtn.addEventListener("click", () => {
        state.showAiTrans = !state.showAiTrans;
        aiBtn.classList.toggle("active", state.showAiTrans);
        aiBtn.setAttribute("aria-pressed", state.showAiTrans ? "true" : "false");
        poemBody.classList.toggle("show-ai-trans", state.showAiTrans);
      });
    }

    els.mainContent.querySelectorAll(".commentary-card").forEach((card) => {
      const btn = card.querySelector(".commentary-toggle");
      const key = card.dataset.key;
      btn.addEventListener("click", () => {
        state[key] = !state[key];
        card.classList.toggle("open", state[key]);
        btn.setAttribute("aria-expanded", state[key] ? "true" : "false");
      });
    });

    if (prev) {
      document.getElementById("prevBtn").addEventListener("click", () => selectPoem(prev.id));
    }
    if (next) {
      document.getElementById("nextBtn").addEventListener("click", () => selectPoem(next.id));
    }

    document.title = `${poem.title}（${poem.lv2}）— 詩經`;
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function selectPoem(id, updateHash = true) {
    const poem = state.byId.get(id);
    if (!poem) {
      renderHome();
      return;
    }
    state.currentId = id;
    // 全局：開關僅作用於當前頁面，切換篇目時預設全部關閉
    state.showAiTrans = false;
    state.showTonglun = false;
    state.showXu = false;
    state.showLu = false;
    state.showQi = false;
    state.showHan = false;
    state.expandedLv1.add(poem.lv1);
    state.expandedLv2.add(poem.lv2);
    if (poem.shi_group) state.expandedShi.add(`${poem.lv2}::${poem.shi_group}`);
    if (updateHash && location.hash !== "#" + id) {
      history.pushState(null, "", "#" + id);
    }
    renderPoem(poem);
    if (!els.searchInput.value.trim()) {
      renderToc();
      const activeEl = els.tocContainer.querySelector(`.lv3-item[data-id="${id}"]`);
      if (activeEl) {
        activeEl.scrollIntoView({ block: "nearest" });
      }
    }
  }

  function applyFontScale() {
    document.documentElement.style.setProperty("--poem-size", state.fontScale.toFixed(2) + "rem");
  }

  function bindEvents() {
    els.menuBtn.addEventListener("click", openSidebar);
    els.backdrop.addEventListener("click", closeSidebar);

    els.brandHome.addEventListener("click", () => {
      if (location.hash) history.pushState(null, "", location.pathname);
      document.title = "詩經 — 全文典藏";
      renderHome();
      closeSidebar();
    });

    els.searchInput.addEventListener("input", renderToc);
    els.searchClear.addEventListener("click", () => {
      els.searchInput.value = "";
      renderToc();
      els.searchInput.focus();
    });

    els.expandAllBtn.addEventListener("click", () => {
      for (const n1 of state.tree) {
        state.expandedLv1.add(n1.lv1);
        for (const n2 of n1.children) {
          state.expandedLv2.add(n2.lv2);
          for (const sg of n2.shiGroups) state.expandedShi.add(sg.key);
        }
      }
      renderToc();
    });

    els.collapseAllBtn.addEventListener("click", () => {
      state.expandedLv1.clear();
      state.expandedLv2.clear();
      state.expandedShi.clear();
      renderToc();
    });

    els.togglePinyinBtn.addEventListener("click", () => {
      state.showPinyin = !state.showPinyin;
      els.togglePinyinBtn.classList.toggle("active", state.showPinyin);
      if (state.currentId) renderPoem(state.byId.get(state.currentId));
    });

    els.fontDownBtn.addEventListener("click", () => {
      state.fontScale = Math.max(1.0, state.fontScale - 0.12);
      applyFontScale();
    });

    els.fontUpBtn.addEventListener("click", () => {
      state.fontScale = Math.min(2.0, state.fontScale + 0.12);
      applyFontScale();
    });

    window.addEventListener("hashchange", () => {
      const id = location.hash.replace(/^#/, "");
      if (id && state.byId.has(id)) {
        selectPoem(id, false);
      } else {
        renderHome();
      }
    });

    window.addEventListener("keydown", (e) => {
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
      if (!state.currentId) return;
      const idx = state.poems.findIndex((p) => p.id === state.currentId);
      if (e.key === "ArrowLeft" && idx > 0) {
        selectPoem(state.poems[idx - 1].id);
      } else if (e.key === "ArrowRight" && idx < state.poems.length - 1) {
        selectPoem(state.poems[idx + 1].id);
      }
    });
  }

  async function init() {
    bindEvents();
    try {
      const [res, pyRes] = await Promise.all([
        fetch("data/shijing.json"),
        fetch("data/pinyin.json").catch(() => null),
      ]);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      state.data = await res.json();
      if (pyRes && pyRes.ok) {
        state.pinyin = await pyRes.json();
      }
      state.poems = state.data.poems;
      for (const p of state.poems) state.byId.set(p.id, p);
      state.tree = buildTree(state.poems);

      const initialId = location.hash.replace(/^#/, "");
      if (initialId && state.byId.has(initialId)) {
        selectPoem(initialId, false);
      } else {
        renderHome();
      }
    } catch (err) {
      els.mainContent.innerHTML = `<p style="text-align:center;color:var(--accent);padding:3rem 0;">載入資料失敗：${esc(err.message)}</p>`;
    }
  }

  init();
})();
