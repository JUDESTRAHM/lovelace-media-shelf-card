import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { mockHass } from "./fixtures.mjs";

const dom = new JSDOM("<!doctype html><body></body>", { pretendToBeVisual: true, url: "http://localhost/" });
for (const k of ["window", "document", "HTMLElement", "customElements", "CustomEvent", "Event"]) {
  Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true });
}
const { compileRules } = await import("../media-shelf-card.js");
const tick = () => new Promise((r) => setTimeout(r, 5));
const base = { entity: "media_player.spotify" };
const make = async (config = base, hass = mockHass()) => {
  const el = document.createElement("media-shelf-card");
  document.body.appendChild(el);
  el.setConfig(config);
  el.hass = hass;
  await tick();
  return el;
};
const q = (el, sel) => el.shadowRoot.querySelector(sel);
const qa = (el, sel) => [...el.shadowRoot.querySelectorAll(sel)];
const labels = (el) => qa(el, ".item .lbl").map((n) => n.textContent.replace("Playing", "").trim());

test("registers element, editor and customCards entry", () => {
  assert.ok(customElements.get("media-shelf-card"));
  assert.ok(customElements.get("media-shelf-card-editor"));
  assert.ok(window.customCards.some((c) => c.type === "media-shelf-card"));
});
test("rejects bad config", () => {
  const el = document.createElement("media-shelf-card");
  assert.throws(() => el.setConfig(null));
  assert.throws(() => el.setConfig({}));
  assert.throws(() => el.setConfig({ entity: "sensor.x" }));
  assert.throws(() => el.setConfig({ entity: "media_player.a", view: "cube" }));
  assert.throws(() => el.setConfig({ entity: "media_player.a", limit: 0 }));
});
test("browses root, opens the playlists category and shows covers", async () => {
  const h = mockHass();
  const el = await make(base, h);
  assert.equal(h.ws.length, 2);
  assert.deepEqual(h.ws[0], { type: "media_player/browse_media", entity_id: "media_player.spotify" });
  assert.equal(h.ws[1].media_content_id, "spotify://u/current_user_playlists");
  assert.equal(h.ws[1].media_content_type, "current_user_playlists");
  assert.equal(qa(el, ".item").length, 4);
  assert.equal(labels(el)[0], "Morning Mix");
  assert.equal(q(el, ".item img.cover").getAttribute("src"), "https://img.example/a.jpg");
});
test("proxy thumbnails get the HA base url", async () => {
  const el = await make();
  assert.match(qa(el, ".item img.cover")[2].getAttribute("src"), /^http:\/\/ha\.local:8123\/api\/media_player_proxy/);
});
test("category picks another section (featured)", async () => {
  const el = await make({ ...base, category: "featured" });
  assert.deepEqual(labels(el), ["Focus"]);
});
test("category root shows the top level", async () => {
  const el = await make({ ...base, category: "root" });
  assert.deepEqual(labels(el), ["Playlists", "Featured Playlists", "Artists"]);
});
test("limit, columns and list view", async () => {
  let el = await make({ ...base, limit: 2, columns: 5 });
  assert.equal(qa(el, ".item").length, 2);
  assert.match(q(el, ".grid").getAttribute("style"), /--cols:5/);
  el = await make({ ...base, view: "list" });
  assert.ok(q(el, ".list"));
});
test("filter rules match title or a named field", async () => {
  let el = await make({ ...base, filter: ["Rock.*", "Focus"] });
  assert.deepEqual(labels(el), ["Rock Classics", "Focus"]);
  el = await make({ ...base, filter: "media_content_id:spotify:playlist:aaa" });
  assert.deepEqual(labels(el), ["Morning Mix"]);
  assert.equal(compileRules("(bad").length, 1);
  assert.ok(compileRules("(bad")[0].error);
  el = await make({ ...base, filter: "(bad" });
  assert.match(q(el, ".msg").textContent, /Nothing to show/);
});
test("search box filters and keeps its value", async () => {
  const el = await make({ ...base, search: true });
  const input = q(el, ".q");
  input.value = "rock";
  input.dispatchEvent(new Event("input"));
  assert.deepEqual(labels(el), ["Rock Classics"]);
  assert.equal(q(el, ".q").value, "rock");
});
test("tap plays the item on the current speaker, switching source first when needed", async () => {
  const h = mockHass();
  const el = await make(base, h);
  qa(el, ".item")[0].click();
  await tick();
  assert.deepEqual(h.calls, [["media_player", "play_media", { entity_id: "media_player.spotify", media_content_id: "spotify:playlist:aaa", media_content_type: "spotify://playlist" }]]);
  h.calls.length = 0;
  const sel = q(el, ".dev");
  sel.value = "Bedroom";
  sel.dispatchEvent(new Event("change"));
  qa(el, ".item")[1].click();
  await tick();
  assert.equal(h.calls[0][1], "select_source");
  assert.equal(h.calls[0][2].source, "Bedroom");
  assert.equal(h.calls[1][1], "play_media");
  assert.equal(h.calls[1][2].media_content_id, "spotify:playlist:bbb");
});
test("default_device, filter_devices", async () => {
  const el = await make({ ...base, default_device: "garage speaker", filter_devices: ["Kids.*", "bed"] });
  const opts = qa(el, ".dev option").map((o) => o.value);
  assert.deepEqual(opts, ["Kitchen", "Bedroom", "Garage speaker"].filter((d) => d !== "x"));
  assert.equal(q(el, ".dev").value, "Garage speaker");
});
test("shuffle option is set before play", async () => {
  const h = mockHass();
  const el = await make({ ...base, shuffle: true }, h);
  qa(el, ".item")[0].click();
  await tick();
  assert.equal(h.calls[0][1], "shuffle_set");
  assert.equal(h.calls[0][2].shuffle, true);
  assert.equal(h.calls[1][1], "play_media");
});
test("open button drills into a playlist and back returns", async () => {
  const h = mockHass();
  const el = await make(base, h);
  assert.equal(qa(el, ".open").length, 3, "item without can_expand has no open button");
  q(el, ".open").click();
  await tick();
  assert.deepEqual(labels(el), ["Track A"]);
  assert.match(q(el, ".path").textContent, /Morning Mix/);
  q(el, ".back").click();
  await tick();
  assert.equal(qa(el, ".item").length, 4);
});
test("folders that cannot play open on tap", async () => {
  const h = mockHass();
  const el = await make({ ...base, category: "root" }, h);
  qa(el, ".item")[0].click();
  await tick();
  assert.equal(h.calls.length, 0);
  assert.equal(qa(el, ".item").length, 4);
});
test("now playing header, playing badge and transport buttons", async () => {
  const h = mockHass();
  const el = await make(base, h);
  assert.equal(q(el, ".np .t").textContent, "Song One");
  assert.equal(q(el, ".np .a").textContent, "The Band");
  assert.ok(q(el, ".item.playing"));
  assert.match(q(el, ".item.playing .lbl").textContent, /Rock Classics/);
  q(el, '[data-s="media_next_track"]').click();
  assert.deepEqual(h.calls[0], ["media_player", "media_next_track", { entity_id: "media_player.spotify" }]);
  const el2 = await make({ ...base, show_now_playing: false });
  assert.equal(q(el2, ".np"), null);
});
test("browse error shows a message and retry works", async () => {
  const h = mockHass();
  h.fail = true;
  const el = await make(base, h);
  assert.match(q(el, ".msg.err").textContent, /does not support browsing/);
  h.fail = false;
  q(el, ".retry").click();
  await tick();
  assert.equal(qa(el, ".item").length, 4);
});
test("unavailable and missing entity", async () => {
  let el = await make({ entity: "media_player.off" });
  assert.match(q(el, ".msg.err").textContent, /unavailable/);
  el = await make({ entity: "media_player.nope" });
  assert.match(q(el, ".msg.err").textContent, /not found/);
});
test("escapes titles", async () => {
  const el = await make();
  assert.equal(q(el, ".item[title^='<img']") !== null, true);
  assert.equal(el.shadowRoot.querySelectorAll("img[onerror]").length, 0);
});
test("unrelated entity changes do not rebuild the DOM", async () => {
  const h = mockHass();
  const el = await make({ ...base, search: true }, h);
  const input = q(el, ".q");
  input.focus();
  h.states["light.x"] = { state: "on", attributes: {} };
  el.hass = { ...h, states: { ...h.states } };
  assert.equal(q(el, ".q"), input);
});
test("dead stale responses are ignored", async () => {
  const h = mockHass();
  let resolveSlow;
  const orig = h.callWS;
  h.callWS = (m) => (m.media_content_id === "spotify://u/current_user_playlists" ? new Promise((r) => { resolveSlow = () => r({ title: "Playlists", children: [{ title: "STALE", media_content_id: "s", media_content_type: "t", can_play: true }] }); }) : orig(m));
  const el = await make(base, h);
  el.setConfig({ ...base, category: "featured" });
  await tick();
  resolveSlow && resolveSlow();
  await tick();
  assert.deepEqual(labels(el), ["Focus"]);
});
test("editor renders a form and keeps YAML-only keys", async () => {
  const ed = document.createElement("media-shelf-card-editor");
  ed.setConfig({ ...base, filter: ["x"] });
  let out;
  ed.addEventListener("config-changed", (e) => { out = e.detail.config; });
  const form = ed.querySelector("ha-form");
  assert.ok(form.schema.some((s) => s.name === "entity"));
  form.dispatchEvent(new CustomEvent("value-changed", { detail: { value: { entity: "media_player.spotify", view: "list" } } }));
  assert.deepEqual(out.filter, ["x"]);
  assert.equal(out.view, "list");
});
test("a failing play shows a notice instead of an unhandled rejection", async () => {
  const h = mockHass();
  const orig = h.callService;
  h.callService = (d, s, data) => (s === "play_media" ? Promise.reject({ message: "Unsupported media" }) : orig(d, s, data));
  const el = await make(base, h);
  qa(el, ".item")[0].click();
  await tick();
  assert.match(q(el, ".notice").textContent, /Could not play "Morning Mix": Unsupported media/);
});
