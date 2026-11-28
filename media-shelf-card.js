/*!
 * Media Shelf Card for Home Assistant
 * MIT License. Independent implementation; no code from other cards.
 * Browse playlists, albums or any media library of a media player as a cover grid or list, pick the speaker, tap to play.
 * Uses only Home Assistant's own media browser and media_player services; no extra integration is required.
 */
const CARD_VERSION = "1.0.0";
// Reserved for a future optional supporter tier. Nothing is gated today.
const PRO_ENABLED = false;

const DEFAULTS = { limit: 24, view: "grid", columns: 3, category: "playlists", show_now_playing: true };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const lc = (s) => String(s ?? "").toLowerCase();
const OFFLINE = (s) => !s || s.state === "unavailable" || s.state === "unknown";
const SAFE_URL = (u) => typeof u === "string" && /^(https?:\/\/|\/|data:image\/)/i.test(u);

// Turn "a, b" or ["a","b"] into compiled rules. "field:pattern" matches that field, otherwise title.
export function compileRules(list) {
  const arr = Array.isArray(list) ? list : typeof list === "string" ? list.split(",") : [];
  const rules = [];
  for (const raw of arr) {
    const t = String(raw).trim();
    if (!t) continue;
    let field = "title", pat = t;
    const m = /^([a-z_]+):(.*)$/i.exec(t);
    if (m && ["title", "media_content_id", "media_content_type", "media_class"].includes(m[1])) { field = m[1]; pat = m[2]; }
    try { rules.push({ field, re: new RegExp(`^(?:${pat})$`, "i") }); } catch (e) { rules.push({ field, error: true }); }
  }
  return rules;
}
const ruleHit = (rules, item) => rules.some((r) => !r.error && r.re.test(String(item[r.field] ?? "")));

const CSS = `
:host{display:block}
ha-card{overflow:hidden}
.wrap{padding:12px 14px 14px;color:var(--primary-text-color,#212121)}
.head{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:32px}
.name{font-size:1.05em;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.crumbs{display:flex;align-items:center;gap:6px;min-width:0}
.crumbs .path{font-size:.85em;opacity:.7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
button{font:inherit;color:inherit;background:var(--secondary-background-color,#eee);border:1px solid var(--divider-color,#ccc);border-radius:10px;padding:6px 12px;cursor:pointer;min-height:36px}
button:hover:not(:disabled){border-color:var(--primary-color,#03a9f4)}
button:focus-visible,select:focus-visible,input:focus-visible,.item:focus-visible{outline:2px solid var(--primary-color,#03a9f4);outline-offset:2px}
button:disabled{opacity:.4;cursor:default}
.np{display:flex;align-items:center;gap:10px;margin:8px 0 4px;padding:8px;border-radius:12px;background:var(--secondary-background-color,#f0f0f0)}
.np img,.np .ph{width:48px;height:48px;border-radius:8px;object-fit:cover;flex:none;background:var(--divider-color,#ccc)}
.np .txt{flex:1;min-width:0}
.np .t{font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.np .a{font-size:.85em;opacity:.7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.np .ctl{display:flex;gap:4px;flex:none}
.np .ctl button{min-height:34px;min-width:34px;padding:4px 8px;background:transparent;border-color:transparent;font-size:1.1em}
.bar{display:flex;gap:8px;margin:8px 0}
.bar select,.bar input{flex:1;min-width:0;font:inherit;color:inherit;background:var(--secondary-background-color,#eee);border:1px solid var(--divider-color,#ccc);border-radius:10px;padding:6px 10px;min-height:36px}
.grid{display:grid;grid-template-columns:repeat(var(--cols,3),minmax(0,1fr));gap:10px}
.list{display:flex;flex-direction:column;gap:6px}
.item{display:flex;flex-direction:column;gap:4px;cursor:pointer;border-radius:10px;padding:4px;border:2px solid transparent;text-align:left;background:none;min-height:0}
.item.playing{border-color:var(--primary-color,#03a9f4)}
.item:hover{background:var(--secondary-background-color,#f0f0f0)}
.item .cover{width:100%;aspect-ratio:1/1;border-radius:8px;object-fit:cover;background:var(--divider-color,#ccc);display:block}
.item .lbl{font-size:.85em;line-height:1.2;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-word}
.list .item{flex-direction:row;align-items:center;gap:10px}
.list .item .cover{width:44px;height:44px;flex:none}
.list .item .lbl{font-size:.95em;-webkit-line-clamp:1}
.tag{font-size:.7em;padding:1px 6px;border-radius:8px;background:var(--primary-color,#03a9f4);color:#fff;margin-left:6px}
.cell{position:relative;min-width:0}
.cell .item{width:100%;box-sizing:border-box}
.open{position:absolute;top:8px;right:8px;z-index:1;min-height:0;width:26px;height:26px;padding:0;border-radius:50%;line-height:1;background:rgba(0,0,0,.55);color:#fff;border-color:transparent;font-size:1.2em}
.list .open{top:50%;transform:translateY(-50%)}
.msg{padding:14px 4px;opacity:.75}
.msg.err{color:var(--error-color,#db4437);opacity:1}
`;

export class MediaShelfCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._stack = []; // browse path below the root category: [{title, id, type}]
    this._items = null;
    this._loading = false;
    this._error = null;
    this._device = null;
    this._search = "";
    this._browseKey = null;
    this._token = 0;
  }
  setConfig(config) {
    if (!config || typeof config !== "object") throw new Error("Invalid configuration");
    if (!config.entity || typeof config.entity !== "string" || !config.entity.startsWith("media_player.")) throw new Error("`entity` must be a media player (media_player.*)");
    if (config.view !== undefined && !["grid", "list"].includes(config.view)) throw new Error("`view` must be grid or list");
    for (const k of ["limit", "columns"]) if (config[k] !== undefined && !(Number(config[k]) > 0)) throw new Error(`\`${k}\` must be a positive number`);
    this._config = { ...DEFAULTS, ...config };
    this._rules = compileRules(this._config.filter);
    this._devRules = compileRules(this._config.filter_devices);
    this._stack = [];
    this._items = null;
    this._error = null;
    this._notice = null;
    this._device = null;
    this._browseKey = null;
    this._render();
    if (this._hass) this._maybeBrowse();
  }
  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (this._config && first) this._maybeBrowse();
    this._render();
  }
  get hass() { return this._hass; }
  getCardSize() { return 6; }
  getGridOptions() { return { columns: 12, rows: 6, min_columns: 6, min_rows: 3 }; }
  static getStubConfig(hass) {
    const e = hass && Object.keys(hass.states || {}).find((k) => k.startsWith("media_player."));
    return { entity: e || "media_player.spotify", category: "playlists", limit: 12 };
  }
  static getConfigElement() { return document.createElement("media-shelf-card-editor"); }

  _devices() {
    const st = this._hass && this._hass.states[this._config.entity];
    const list = st && Array.isArray(st.attributes.source_list) ? st.attributes.source_list : [];
    const hidden = this._devRules;
    return list.filter((d) => !ruleHit(hidden, { title: d }));
  }
  _currentDevice() {
    const devs = this._devices();
    if (this._device && devs.includes(this._device)) return this._device;
    const st = this._hass && this._hass.states[this._config.entity];
    const dflt = this._config.default_device;
    if (dflt) {
      const hit = devs.find((d) => lc(d) === lc(dflt));
      if (hit) return hit;
    }
    if (st && st.attributes.source && devs.includes(st.attributes.source)) return st.attributes.source;
    return devs[0] || null;
  }

  _maybeBrowse() {
    const key = `${this._config.entity}|${this._config.category}|${this._stack.map((s) => s.id).join("/")}`;
    if (key === this._browseKey || !this._hass) return;
    this._browseKey = key;
    this._browse();
  }
  async _browse() {
    const token = ++this._token;
    this._loading = true;
    this._error = null;
    this._render();
    const entity = this._config.entity;
    const call = (id, type) => {
      const msg = { type: "media_player/browse_media", entity_id: entity };
      if (id !== undefined && id !== null) { msg.media_content_id = id; if (type !== undefined && type !== null) msg.media_content_type = type; }
      return this._hass.callWS(msg);
    };
    try {
      let node;
      if (this._stack.length) {
        const top = this._stack[this._stack.length - 1];
        node = await call(top.id, top.type);
      } else {
        node = await call();
        const want = lc(this._config.category);
        const kids = node.children || [];
        if (want && want !== "root" && want !== "all") {
          const hit = kids.find((c) => [c.title, c.media_content_id, c.media_content_type].some((f) => lc(f).includes(want)));
          if (hit && hit.can_expand !== false) { this._rootTitle = hit.title; node = await call(hit.media_content_id, hit.media_content_type); }
          else this._rootTitle = node.title;
        } else this._rootTitle = node.title;
      }
      if (token !== this._token) return;
      this._items = (node.children || []).filter((c) => c && c.title !== undefined);
      this._nodeTitle = node.title;
    } catch (e) {
      if (token !== this._token) return;
      this._items = null;
      this._error = (e && (e.message || e.code)) ? String(e.message || e.code) : "Could not browse this media player";
    }
    this._loading = false;
    this._render();
  }

  _thumb(item) {
    const t = item.thumbnail;
    if (!SAFE_URL(t)) return "";
    if (t.startsWith("/") && this._hass && typeof this._hass.hassUrl === "function") return this._hass.hassUrl(t);
    return t;
  }
  _visible() {
    const q = lc(this._search).trim();
    let items = this._items || [];
    if (this._rules.length) items = items.filter((i) => ruleHit(this._rules, i));
    if (q) items = items.filter((i) => lc(i.title).includes(q));
    return items.slice(0, Math.max(1, Math.floor(Number(this._config.limit))));
  }
  async _play(item) {
    const h = this._hass, entity = this._config.entity;
    const dev = this._currentDevice();
    const st = h.states[entity];
    if (dev && (!st || st.attributes.source !== dev)) {
      await h.callService("media_player", "select_source", { entity_id: entity, source: dev });
    }
    if (this._config.shuffle !== undefined) await h.callService("media_player", "shuffle_set", { entity_id: entity, shuffle: !!this._config.shuffle });
    await h.callService("media_player", "play_media", { entity_id: entity, media_content_id: item.media_content_id, media_content_type: item.media_content_type });
  }
  _open(item) {
    this._stack = [...this._stack, { title: item.title, id: item.media_content_id, type: item.media_content_type }];
    this._search = "";
    this._maybeBrowse();
  }
  _back() {
    this._stack = this._stack.slice(0, -1);
    this._search = "";
    this._maybeBrowse();
  }
  _tap(item) {
    // Playable items play. Folders that cannot be played (artists, categories) open instead.
    if (item.can_play === false) return item.can_expand ? this._open(item) : undefined;
    return this._playSafe(item);
  }
  async _playSafe(item) {
    this._notice = null;
    try { await this._play(item); } catch (e) {
      this._notice = `Could not play "${item.title}": ${(e && (e.message || e.code)) || "unknown error"}`;
      this._render();
    }
  }
  _svc(service) { this._hass.callService("media_player", service, { entity_id: this._config.entity }); }

  _render() {
    if (!this._config) return;
    const cfg = this._config, h = this._hass;
    const st = h && h.states[cfg.entity];
    const sig = JSON.stringify([
      cfg, this._loading, this._error, this._items && this._items.length, this._stack.length, this._device, this._search, this._notice,
      st && [st.state, st.attributes.media_title, st.attributes.media_artist, st.attributes.entity_picture, st.attributes.media_playlist, st.attributes.source, st.attributes.source_list],
    ]);
    if (sig === this._sig && this._built) return;
    this._sig = sig;
    const root = this.shadowRoot;
    // Keep the search box focus and value across renders.
    const oldQ = root.querySelector(".q");
    const hadFocus = !!oldQ && root.activeElement === oldQ;
    const pos = oldQ ? oldQ.selectionStart : 0;
    if (!this._built) { root.innerHTML = `<style>${CSS}</style><ha-card><div class="wrap"></div></ha-card>`; this._built = true; }
    const wrap = root.querySelector(".wrap");
    if (!h) { wrap.innerHTML = `<div class="msg">Loading...</div>`; return; }
    if (!st) { wrap.innerHTML = `<div class="msg err">Entity not found: ${esc(cfg.entity)}</div>`; return; }
    const name = cfg.name !== undefined ? cfg.name : (st.attributes.friendly_name || cfg.entity);
    const parts = [];
    const crumb = this._stack.length ? `<div class="crumbs"><button class="back" aria-label="Back">&larr;</button><span class="path">${esc(this._stack.map((s) => s.title).join(" / "))}</span></div>` : `<div class="name">${esc(name)}</div>`;
    parts.push(`<div class="head">${crumb}<div class="path">${this._stack.length ? "" : esc(this._rootTitle || "")}</div></div>`);
    if (cfg.show_now_playing !== false && ["playing", "paused"].includes(st.state) && st.attributes.media_title) {
      const pic = SAFE_URL(st.attributes.entity_picture) ? (st.attributes.entity_picture.startsWith("/") && typeof h.hassUrl === "function" ? h.hassUrl(st.attributes.entity_picture) : st.attributes.entity_picture) : "";
      parts.push(`<div class="np">${pic ? `<img src="${esc(pic)}" alt="">` : `<div class="ph"></div>`}<div class="txt"><div class="t">${esc(st.attributes.media_title)}</div><div class="a">${esc(st.attributes.media_artist || "")}</div></div><div class="ctl"><button data-s="media_previous_track" aria-label="Previous">&#9198;</button><button data-s="media_play_pause" aria-label="${st.state === "playing" ? "Pause" : "Play"}">${st.state === "playing" ? "&#10074;&#10074;" : "&#9654;"}</button><button data-s="media_next_track" aria-label="Next">&#9197;</button></div></div>`);
    }
    const devs = this._devices(), cur = this._currentDevice();
    const bar = [];
    if (devs.length) bar.push(`<select class="dev" aria-label="Player">${devs.map((d) => `<option value="${esc(d)}"${d === cur ? " selected" : ""}>${esc(d)}</option>`).join("")}</select>`);
    if (cfg.search) bar.push(`<input class="q" type="search" placeholder="Search" aria-label="Search" value="${esc(this._search)}">`);
    if (bar.length) parts.push(`<div class="bar">${bar.join("")}</div>`);
    if (this._notice) parts.push(`<div class="msg err notice" role="alert">${esc(this._notice)}</div>`);
    if (st.state === "unavailable") parts.push(`<div class="msg err">${esc(cfg.entity)} is unavailable.</div>`);
    else if (this._loading) parts.push(`<div class="msg">Loading...</div>`);
    else if (this._error) parts.push(`<div class="msg err">Could not load the library: ${esc(this._error)} <button class="retry">Retry</button></div>`);
    else if (this._items) {
      const vis = this._visible();
      if (!vis.length) parts.push(`<div class="msg">Nothing to show.</div>`);
      else {
        const playingName = st.attributes.media_playlist;
        const cells = vis.map((it, i) => {
          const th = this._thumb(it);
          const playing = playingName && lc(playingName) === lc(it.title) && st.state === "playing";
          const open = it.can_expand && it.can_play !== false ? `<button class="open" data-o="${i}" aria-label="Open ${esc(it.title)}">&rsaquo;</button>` : "";
          return `<div class="cell">${open}<button class="item${playing ? " playing" : ""}" data-i="${i}" title="${esc(it.title)}">${th ? `<img class="cover" loading="lazy" src="${esc(th)}" alt="">` : `<div class="cover"></div>`}<span class="lbl">${esc(it.title)}${playing ? `<span class="tag">Playing</span>` : ""}</span></button></div>`;
        }).join("");
        parts.push(`<div class="${cfg.view === "list" ? "list" : "grid"}" style="--cols:${Math.max(1, Math.min(8, Math.floor(Number(cfg.columns)) || 3))}">${cells}</div>`);
        this._vis = vis;
      }
    }
    wrap.innerHTML = parts.join("");
    if (cfg.max_height && Number(cfg.max_height) > 0) { const g = wrap.querySelector(".grid,.list"); if (g) { g.style.maxHeight = `${Number(cfg.max_height)}px`; g.style.overflowY = "auto"; } }
    wrap.querySelectorAll(".open").forEach((b) => b.addEventListener("click", () => this._open(this._vis[Number(b.dataset.o)])));
    wrap.querySelectorAll(".item").forEach((b) => b.addEventListener("click", () => this._tap(this._vis[Number(b.dataset.i)])));
    wrap.querySelectorAll(".np [data-s]").forEach((b) => b.addEventListener("click", () => this._svc(b.dataset.s)));
    const retry = wrap.querySelector(".retry");
    if (retry) retry.addEventListener("click", () => { this._browseKey = null; this._maybeBrowse(); });
    const back = wrap.querySelector(".back");
    if (back) back.addEventListener("click", () => this._back());
    const sel = wrap.querySelector(".dev");
    if (sel) sel.addEventListener("change", () => { this._device = sel.value; this._sig = null; this._render(); });
    const q = wrap.querySelector(".q");
    if (q) {
      q.addEventListener("input", () => { this._search = q.value; this._render(); });
      if (hadFocus) { q.focus(); try { q.setSelectionRange(pos, pos); } catch (e) { /* ignore */ } }
    }
  }
}

const EDITOR_SCHEMA = [
  { name: "entity", required: true, selector: { entity: { domain: "media_player" } } },
  { name: "name", selector: { text: {} } },
  { name: "category", selector: { text: {} } },
  { type: "grid", name: "", schema: [
    { name: "view", selector: { select: { mode: "dropdown", options: [{ value: "grid", label: "Grid" }, { value: "list", label: "List" }] } } },
    { name: "columns", selector: { number: { mode: "box", min: 1, max: 8 } } },
    { name: "limit", selector: { number: { mode: "box", min: 1, max: 200 } } },
    { name: "max_height", selector: { number: { mode: "box", min: 0, unit_of_measurement: "px" } } },
  ] },
  { name: "default_device", selector: { text: {} } },
  { name: "show_now_playing", selector: { boolean: {} } },
  { name: "search", selector: { boolean: {} } },
];

export class MediaShelfCardEditor extends HTMLElement {
  setConfig(config) { this._config = config; this._render(); }
  set hass(h) { this._hass = h; if (this._form) this._form.hass = h; }
  _render() {
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.computeLabel = (s) => (s.name || "").replace(/_/g, " ");
      this._form.addEventListener("value-changed", (ev) => {
        ev.stopPropagation();
        const prev = this._config || {};
        const config = { ...prev, ...(ev.detail.value || {}) }; // filter, filter_devices, shuffle (YAML) are kept
        for (const k of Object.keys(config)) if (config[k] === "" || config[k] === undefined || config[k] === null) delete config[k];
        this._config = config;
        this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
      });
      this.appendChild(this._form);
    }
    this._form.hass = this._hass;
    this._form.schema = EDITOR_SCHEMA;
    this._form.data = { ...DEFAULTS, ...this._config };
  }
}

if (typeof customElements !== "undefined") {
  if (!customElements.get("media-shelf-card")) customElements.define("media-shelf-card", MediaShelfCard);
  if (!customElements.get("media-shelf-card-editor")) customElements.define("media-shelf-card-editor", MediaShelfCardEditor);
  window.customCards = window.customCards || [];
  if (!window.customCards.some((c) => c.type === "media-shelf-card")) {
    window.customCards.push({ type: "media-shelf-card", name: "Media Shelf Card", description: "Browse playlists or albums of a media player as a cover grid, pick the speaker, tap to play.", preview: false });
  }
  console.info(`%c MEDIA-SHELF-CARD %c v${CARD_VERSION} `, "color:white;background:#03a9f4;font-weight:700", "color:#03a9f4;background:white");
}
