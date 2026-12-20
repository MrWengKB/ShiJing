(() => {
  const state = {
    data: null,
    poems: [],
    byId: new Map(),
    tree: [], // [{ lv1, count, children: [{ lv2, items: [...] }] }]
    currentId: null,
    showXu: false,
    showYiwen: false,
    fontScale: 1.32,
    expandedLv1: new Set(["國風"]),
    expandedLv2: new Set(["周南"]),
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
    toggleXuBtn: document.getElementById("toggleXuBtn"),
    toggleYiwenBtn: document.getElementById("toggleYiwenBtn"),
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
        const node2 = { lv2: p.lv2, items: [], poemCount: 0 };
        n1.lv2Map.set(p.lv2, node2);
        n1.children.push(node2);
      }
      const n2 = n1.lv2Map.get(p.lv2);
      n2.items.push(p);
      if (!p.is_shengshi) n2.poemCount++;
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

        let lastShi = null;
        for (const p of n2.items) {
          if (p.shi_group && p.shi_group !== lastShi) {
            lastShi = p.shi_group;
            const shiEl = document.createElement("div");
            shiEl.className = "shi-label";
            shiEl.textContent = p.shi_group;
            c2.appendChild(shiEl);
          }
          const btn3 = document.createElement("button");
          btn3.type = "button";
          btn3.className =
            "lv3-item" +
            (p.id === state.currentId ? " active" : "") +
            (p.is_shengshi ? " shengshi" : "");
          btn3.dataset.id = p.id;

          const meta = p.is_shengshi
            ? "笙詩"
            : (p.variants && p.variants.length > 0) || (p.gut_title && p.gut_title !== p.title)
              ? "異"
              : "";
          btn3.innerHTML = `<span>${esc(p.title)}</span>${meta ? `<span class="item-meta">${meta}</span>` : ""}`;
          btn3.addEventListener("click", () => {
            selectPoem(p.id);
            closeSidebar();
          });
          c2.appendChild(btn3);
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
    const hits = [];
    for (const p of state.poems) {
      const fullText = p.stanzas.map((st) => st.join("")).join(" ");
      const inTitle = p.title.includes(q) || (p.gut_title && p.gut_title.includes(q));
      const inMeta = p.lv1.includes(q) || p.lv2.includes(q) || (p.shi_group && p.shi_group.includes(q));
      const idx = fullText.indexOf(q);
      if (inTitle || inMeta || idx !== -1) {
        let snippet = "";
        if (idx !== -1) {
          const start = Math.max(0, idx - 8);
          snippet = (start > 0 ? "…" : "") + fullText.slice(start, idx + 22) + (idx + 22 < fullText.length ? "…" : "");
        } else if (p.stanzas.length > 0) {
          snippet = p.stanzas[0][0] || "";
        } else {
          snippet = "有其義而亡其辭（笙詩）";
        }
        hits.push({ poem: p, snippet });
      }
    }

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
      btn.innerHTML = `<div><span class="search-hit-title">${esc(h.poem.title)}</span><span class="search-hit-path">${esc(h.poem.lv1)}・${esc(h.poem.lv2)}</span></div><div class="search-hit-snippet">${esc(h.snippet)}</div>`;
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
    const meta = state.data.meta;

    let html = `
      <section class="hero">
        <h2 class="hero-title"><img src="img/title.png" alt="詩經" class="hero-title-img"></h2>
        <p class="hero-sub">中國最早的詩歌總集，依「國風、雅、頌」三級目錄收錄全文。正文以中文維基文庫本為底本，並附古騰堡計畫本（#23873）逐字異文校勘。</p>
        <div class="hero-stats">
          <span class="stat-pill">共 ${meta.total_poems} 篇（另 ${meta.total_shengshi} 篇笙詩有目無辭）</span>
          <span class="stat-pill">篇題異文 ${meta.title_diff_count} 篇</span>
          <span class="stat-pill">正文異文 ${meta.text_diff_poems} 篇（${meta.text_diff_ops} 處）</span>
        </div>
      </section>
    `;

    for (const n1 of state.tree) {
      html += `<section class="overview-section"><h2>${esc(n1.lv1)}</h2><div class="overview-grid">`;
      for (const n2 of n1.children) {
        const firstId = n2.items[0].id;
        const shengCount = n2.items.length - n2.poemCount;
        const desc = shengCount > 0 ? `${n2.poemCount} 篇（含 ${shengCount} 笙詩）` : `${n2.poemCount} 篇`;
        html += `
          <button type="button" class="overview-card" data-jump="${esc(firstId)}" data-lv1="${esc(n1.lv1)}" data-lv2="${esc(n2.lv2)}">
            <div class="overview-card-name">${esc(n2.lv2)}</div>
            <div class="overview-card-meta">${desc} · 首篇《${esc(n2.items[0].title)}》</div>
          </button>
        `;
      }
      html += `</div></section>`;
    }

    els.mainContent.innerHTML = html;
    els.mainContent.querySelectorAll(".overview-card").forEach((card) => {
      card.addEventListener("click", () => {
        state.expandedLv1.add(card.dataset.lv1);
        state.expandedLv2.add(card.dataset.lv2);
        selectPoem(card.dataset.jump);
      });
    });

    renderToc();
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

    let bodyHtml = "";
    if (poem.is_shengshi) {
      bodyHtml = `<div class="shengshi-box">有其義而亡其辭（笙詩，僅存篇目）</div>`;
    } else {
      bodyHtml = `<div class="poem-body">`;
      for (const st of poem.stanzas) {
        bodyHtml += `<div class="stanza">`;
        for (const line of st) {
          bodyHtml += `<p class="stanza-line">${esc(line)}</p>`;
        }
        bodyHtml += `</div>`;
      }
      bodyHtml += `</div>`;
    }

    let xuHtml = "";
    if (state.showXu && poem.xu) {
      xuHtml = `
        <section class="info-panel">
          <h3>毛詩序</h3>
          <p>${esc(poem.xu)}</p>
        </section>
      `;
    }

    let yiwenHtml = "";
    if (state.showYiwen && !poem.is_shengshi) {
      const hasTitleDiff = poem.gut_title && poem.gut_title !== poem.title;
      const hasTextDiff = poem.variants && poem.variants.length > 0;
      if (hasTitleDiff || hasTextDiff) {
        let items = "";
        if (hasTitleDiff) {
          items += `<li>篇題：維基文庫作 <span class="v-ws">《${esc(poem.title)}》</span> → 古騰堡本作 <span class="v-gut">《${esc(poem.gut_title)}》</span></li>`;
        }
        for (const op of poem.variants || []) {
          if (op.tag === "replace") {
            items += `<li>${esc(op.ctx_l)}<span class="v-ws">【${esc(op.ws)}】</span>${esc(op.ctx_r)} → 古騰堡作 <span class="v-gut">【${esc(op.gut)}】</span></li>`;
          } else if (op.tag === "delete") {
            items += `<li>${esc(op.ctx_l)}<span class="v-ws">【${esc(op.ws)}】</span>${esc(op.ctx_r)} → 古騰堡<strong>脫此字</strong></li>`;
          } else if (op.tag === "insert") {
            items += `<li>${esc(op.ctx_l)}｜${esc(op.ctx_r)} → 古騰堡<strong>多出 <span class="v-gut">【${esc(op.gut)}】</span></strong></li>`;
          }
        }
        yiwenHtml = `
          <section class="info-panel">
            <h3>古騰堡本（#23873）異文對照</h3>
            <ul class="variant-list">${items}</ul>
          </section>
        `;
      } else {
        yiwenHtml = `
          <section class="info-panel">
            <h3>古騰堡本（#23873）異文對照</h3>
            <p>本篇正文文字與古騰堡本無異（純標點體例差異不計）。</p>
          </section>
        `;
      }
    }

    const wsUrl = "https://zh.wikisource.org/wiki/" + encodeURIComponent(poem.ws_page);

    els.mainContent.innerHTML = `
      <article>
        <header class="poem-header">
          <div class="poem-kicker">${esc(kickerParts.join(" · "))}</div>
          <h2 class="poem-title">${esc(poem.title)}</h2>
          ${poem.chapter_note ? `<div class="poem-chapter-note">${esc(poem.chapter_note)}</div>` : ""}
        </header>
        ${bodyHtml}
        ${xuHtml}
        ${yiwenHtml}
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
    state.expandedLv1.add(poem.lv1);
    state.expandedLv2.add(poem.lv2);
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
      document.title = "詩經 — 三級目錄全文典藏";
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
        for (const n2 of n1.children) state.expandedLv2.add(n2.lv2);
      }
      renderToc();
    });

    els.collapseAllBtn.addEventListener("click", () => {
      state.expandedLv1.clear();
      state.expandedLv2.clear();
      renderToc();
    });

    els.toggleXuBtn.addEventListener("click", () => {
      state.showXu = !state.showXu;
      els.toggleXuBtn.classList.toggle("active", state.showXu);
      if (state.currentId) renderPoem(state.byId.get(state.currentId));
    });

    els.toggleYiwenBtn.addEventListener("click", () => {
      state.showYiwen = !state.showYiwen;
      els.toggleYiwenBtn.classList.toggle("active", state.showYiwen);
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
      const res = await fetch("data/shijing.json");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      state.data = await res.json();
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
