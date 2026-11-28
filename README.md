# Media Shelf Card

A card that shows the library of a media player, such as your playlists, as a grid of covers (or a list). Pick a speaker, tap a cover, it plays. A small "now playing" strip with previous, play/pause and next sits on top. No dependencies, one JavaScript file, a visual editor included.

It uses only what Home Assistant already provides: the media browser (`media_player/browse_media`) and the `media_player` services `select_source`, `shuffle_set`, `play_media` and the transport services. That means it works with the core Spotify integration without installing any extra integration, and in principle with any media player that supports browsing (Music Assistant, Sonos, Plex, and so on). Folders that cannot be played (artists, categories) open when you tap them; playable items that also have children (a playlist) get a small chevron to open them.

![Media Shelf Card](https://raw.githubusercontent.com/JUDESTRAHM/lovelace-media-shelf-card/main/screenshot.png)

_The screenshot is rendered from a mocked `hass` object in a test page (see `test/`). The card has been run in a real Home Assistant (demo media players: browsing, thumbnails through the Home Assistant URL, error handling, speaker switching), but not against a real Spotify account, a real Sonos or Music Assistant. Please report anything that differs._

## Install

HACS: open HACS, search for "Media Shelf Card" under Frontend, download, reload the browser.

Manual: copy `media-shelf-card.js` to `config/www/`, then add a dashboard resource `/local/media-shelf-card.js` of type `JavaScript module`.

This project is not affiliated with Spotify or any music service. Names are used only to describe compatibility.

## Use

Add the card from the card picker ("Media Shelf Card") or in YAML:

```yaml
type: custom:media-shelf-card
entity: media_player.spotify
category: playlists
columns: 3
limit: 12
default_device: Kitchen
```

| Key | Description |
| --- | --- |
| `entity` | Required. A `media_player.*` entity that supports browsing media. |
| `name` | Title. Defaults to the entity name. |
| `category` | Which section of the library to show. The card reads the root of the media browser and opens the first entry whose title, content id or content type contains this text (case-insensitive). Default `playlists`. Use `featured` for featured playlists, `root` (or `all`) to show the top level itself. If nothing matches, the top level is shown. |
| `view` | `grid` (default) or `list`. |
| `columns` | Covers per row in grid view, 1-8. Default `3`. |
| `limit` | Maximum number of items shown. Default `24`. |
| `max_height` | Height in pixels after which the items scroll. Default: no limit. |
| `search` | `true` adds a search box that filters the loaded items by title. |
| `filter` | Show only items matching at least one pattern. List of regular expressions, or a comma separated string. A pattern matches the whole title, case-insensitive. Prefix with `title:`, `media_content_id:`, `media_content_type:` or `media_class:` to match another field, for example `media_content_id:spotify:playlist:abc.*`. An invalid pattern is ignored. |
| `default_device` | Name of the speaker (a `source` of the media player) to preselect. Otherwise the player's current source is used, then the first one. |
| `filter_devices` | Hide speakers whose name matches a pattern (same format as `filter`, whole name). |
| `shuffle` | `true` or `false`: call `media_player.shuffle_set` before playing. Leave out to not touch shuffle. |
| `show_now_playing` | Show the now-playing strip while something plays or is paused. Default `true`. |

The speaker list is the `source_list` attribute of the media player. When you tap a cover and the chosen speaker is not the current `source`, the card calls `media_player.select_source` first, then `media_player.play_media` with the item's content id and content type. The item matching the `media_playlist` attribute of the player is outlined as "Playing" where the integration provides that attribute.

`filter`, `filter_devices` and `shuffle` are edited in YAML; the visual editor covers the other options and keeps those keys.

## Example dashboard

A small sample view you can paste into the raw configuration editor (replace the placeholder entity ids with your own):

```yaml
title: Music
path: music
type: sections
max_columns: 1
sections:
  - type: grid
    cards:
      - type: custom:media-shelf-card
        entity: media_player.spotify
        category: playlists
        columns: 3
        limit: 12
        search: true
      - type: grid
        columns: 2
        square: false
        cards:
          - type: tile
            entity: light.living_room
          - type: tile
            entity: climate.thermostat
          - type: tile
            entity: cover.garage_door
          - type: tile
            entity: lock.front_door
```

8 more ready-made views (living room, bedroom, kitchen, cameras, security, energy, mobile) are in the Home Dashboard Layout Pack ($9): https://dashpack.judestrahm.workers.dev/

## Coming from `custom:spotify-card`

That card (`custom-cards/spotify-card`) has not had a commit since May 2023 and its last release is from 2021. It needs the Spotify integration plus the separate spotcast integration, and its open issues describe the card stuck on "Loading..." (#182, #197 since Home Assistant 2023.3), an empty playlist list (#212) and "No devices found" (#219, 2025). This card is an independent rewrite with a different data path: it asks the media player itself for its library and does not need spotcast. Options carry over like this (names taken from that card's README):

1. Change `type: custom:spotify-card` to `type: custom:media-shelf-card`.
2. Remove the old resource (or uninstall it in HACS) and install this one.
3. Map the options:

| Old option | Here |
| --- | --- |
| `spotify_entity` | `entity` (required here; it is not auto-detected) |
| `name` | `name` |
| `limit` | `limit` |
| `height` | `max_height` |
| `display_style: Grid` | `view: grid` (or `list`) |
| `grid_covers_per_row` | `columns` |
| `default_device` / `device` | `default_device` |
| `filter_devices` | `filter_devices` (whole-name patterns, same idea) |
| playlist filters | `filter` (same `field:pattern` idea; the fields are the browse item fields listed above) |
| `always_play_random_song` | `shuffle: true` |
| `playlist_type: featured` | `category: featured` |
| `playlist_type: discover-weekly`, `country_code` | not supported (what the library offers depends on the integration) |
| `account`, `hide_warning`, `known_connect_devices` | not supported (no spotcast; speakers come from the player's source list) |

4. Check the layout: this card is a similar but not pixel-identical design.

Honest limits: speakers that are not in the media player's `source_list` cannot be chosen, and what appears in the library (playlists, featured, new releases, artists) is decided by the media player's integration, not by this card.

## More cards by the same author

- [activity-feed-card](https://github.com/JUDESTRAHM/activity-feed-card): Activity feed card for Home Assistant: entity changes, calendar events and notifications in one timeline (maintained replacement for home-feed-card) (in HACS default)
- [lovelace-room-banner-card](https://github.com/JUDESTRAHM/lovelace-room-banner-card): Home Assistant Lovelace card: a linkable room banner with a heading and live entity glances. Dependency-free, with a visual editor (in HACS default)
- [lovelace-glance-weather-card](https://github.com/JUDESTRAHM/lovelace-glance-weather-card): A compact Home Assistant weather card: condition, temperature, high/low and a few details, with a visual editor (in HACS default)
- [lovelace-round-sensor-card](https://github.com/JUDESTRAHM/lovelace-round-sensor-card): Circular gauge card for Home Assistant: one sensor as a ring with color stops. Maintained replacement for circle-sensor-card (in HACS default)
- [lovelace-camera-wall-card](https://github.com/JUDESTRAHM/lovelace-camera-wall-card): Lovelace camera card: one big camera plus thumbnails, jumps to the camera with motion. Visual editor, no dependencies (in HACS default)
- [lovelace-board-monitor-card](https://github.com/JUDESTRAHM/lovelace-board-monitor-card): Status card for single-board computers reporting over MQTT: temperature, CPU, memory, disk, OS, updates (in HACS default)
- [lovelace-entity-panel-card](https://github.com/JUDESTRAHM/lovelace-entity-panel-card): Shows the controls of an entity's more-info dialog inline as a Home Assistant card (in HACS default)
- [lovelace-zha-device-table-card](https://github.com/JUDESTRAHM/lovelace-zha-device-table-card): Sortable table of ZHA (Zigbee) devices with LQI, RSSI, availability and last seen for Home Assistant dashboards (in HACS default)
- [lovelace-desk-height-card](https://github.com/JUDESTRAHM/lovelace-desk-height-card): Sit/stand desk card for Home Assistant: live height, animated desk drawing, up/down/stop and height presets. Replaces the unmaintained linak-desk-card (in HACS default)
- [lovelace-energy-wheel-card](https://github.com/JUDESTRAHM/lovelace-energy-wheel-card): Home Assistant card: solar, grid, home and battery as a wheel of animated arrows, with power, energy and money views (HACS custom repository; default listing pending)
- [lovelace-light-controls-row](https://github.com/JUDESTRAHM/lovelace-light-controls-row): Home Assistant entities-card row for lights: toggle, brightness, color temperature, color sliders, picker and buttons (HACS custom repository; default listing pending)
- [lovelace-light-popup-sheet-card](https://github.com/JUDESTRAHM/lovelace-light-popup-sheet-card): Home Assistant light tile that opens a full-screen sheet with a big brightness slider and action buttons. Replaces the unmaintained light-popup-card (HACS custom repository; default listing pending)

## Development

```
npm install
npm test        # jsdom tests against a mocked hass
npm run screenshot
```

MIT licensed.
