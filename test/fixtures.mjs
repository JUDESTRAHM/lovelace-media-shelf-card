export const PLAYLISTS = [
  { title: "Morning Mix", media_content_id: "spotify:playlist:aaa", media_content_type: "spotify://playlist", media_class: "playlist", can_play: true, can_expand: true, thumbnail: "https://img.example/a.jpg" },
  { title: "Rock Classics", media_content_id: "spotify:playlist:bbb", media_content_type: "spotify://playlist", media_class: "playlist", can_play: true, can_expand: true, thumbnail: "https://img.example/b.jpg" },
  { title: "Focus", media_content_id: "spotify:playlist:ccc", media_content_type: "spotify://playlist", media_class: "playlist", can_play: true, can_expand: true, thumbnail: "/api/media_player_proxy/x?token=1" },
  { title: "<img src=x onerror=alert(1)>", media_content_id: "spotify:playlist:ddd", media_content_type: "spotify://playlist", media_class: "playlist", can_play: true, can_expand: false },
];
export const ROOT = {
  title: "Library", media_content_id: "library", media_content_type: "library", can_play: false, can_expand: true,
  children: [
    { title: "Playlists", media_content_id: "spotify://u/current_user_playlists", media_content_type: "current_user_playlists", can_play: false, can_expand: true },
    { title: "Featured Playlists", media_content_id: "spotify://u/featured_playlists", media_content_type: "featured_playlists", can_play: false, can_expand: true },
    { title: "Artists", media_content_id: "spotify://u/current_user_followed_artists", media_content_type: "current_user_followed_artists", can_play: false, can_expand: true },
  ],
};
export function mockHass(over = {}) {
  const calls = [], ws = [];
  const hass = {
    calls, ws,
    hassUrl: (p) => `http://ha.local:8123${p}`,
    states: {
      "media_player.spotify": { state: "playing", attributes: { friendly_name: "Spotify", media_title: "Song One", media_artist: "The Band", entity_picture: "/api/media_player_proxy/media_player.spotify?token=t", media_playlist: "Rock Classics", source: "Kitchen", source_list: ["Kitchen", "Bedroom", "Garage speaker", "Kids room"] } },
      "media_player.off": { state: "unavailable", attributes: { friendly_name: "Off" } },
    },
    callService(...a) { calls.push(a); return Promise.resolve(); },
    callWS(msg) {
      ws.push(msg);
      const id = msg.media_content_id;
      if (hass.fail) return Promise.reject({ code: "not_supported", message: "Entity does not support browsing" });
      if (id === undefined) return Promise.resolve(ROOT);
      if (id === "spotify://u/current_user_playlists") return Promise.resolve({ title: "Playlists", media_content_id: id, media_content_type: msg.media_content_type, children: PLAYLISTS });
      if (id === "spotify://u/featured_playlists") return Promise.resolve({ title: "Featured Playlists", media_content_id: id, children: [PLAYLISTS[2]] });
      if (id === "spotify:playlist:aaa") return Promise.resolve({ title: "Morning Mix", media_content_id: id, children: [{ title: "Track A", media_content_id: "spotify:track:1", media_content_type: "spotify://track", can_play: true, can_expand: false }] });
      return Promise.reject(new Error("unknown id " + id));
    },
    ...over,
  };
  return hass;
}
