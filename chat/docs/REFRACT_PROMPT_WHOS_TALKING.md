# Task: tell local control who is talking in the call

You are working in the Refract.Chat repository (`oasis-core`). Its desktop app already has local control (Stream Deck
Control): `electron/localControl.ts`, `electron/localControlHost.ts`, `frontend/src/lib/localControl.ts`,
`frontend/src/components/LocalControlRunner.tsx`, and the contract in `docs/local-control-protocol.md`. This task adds
one thing to it: **who is in the call, with their profile pictures, and which of them is talking right now**, so the
Stream Deck plugin's new **Who's Talking** key can show the faces of whoever is talking, overlapping when several talk
at once.

The plugin side is finished. It is RefractDeck, at `C:\Users\Celbr\OneDrive\Documents\vsCode Work\RefractDeck\chat`.
Its stand-in app and its checker already speak the new version of the protocol, and the protocol is appended to this
message. **The protocol is fixed.** Implement it exactly. If something in it cannot be built as written, stop and say
so rather than deviating, because the plugin would then need the matching change.

When this was written the checkout was on `CelFedfeatures`, with someone's uncommitted work in `mobile/` and `sdk/`.
That work is not yours. Ask the user which branch to build this on before you change anything.

## What changes in the protocol

Nothing that exists changes meaning, and the version stays 1. Two things are added (section 3 of the appendix):

1. **A fourth message, `people`**: everyone in the call while it is connected, this user included, each with an
   opaque `id`, the `name` the call shows, `self`, the `shape` of their picture, and `avatar`, their picture as a
   96 pixel square PNG `data:` URL, already cut to that shape. It follows `sounds` after `ready`, and is sent again
   when someone joins or leaves or a name, shape or picture changes.
2. **A new `state` field, `speaking`**: the `id`s of the people the call shows as talking right now. It changes with
   every pause between words, which is why it is in `state` and not in `people`: the pictures are not sent again
   each time someone stops for breath.

Make sections 1 to 5 of `docs/local-control-protocol.md` word for word the same as RefractDeck's
`docs/PROTOCOL.md` (the appendix below is that file), and keep your own section 6. To confirm, the two must differ only
by section 6:

```
diff "C:\Users\Celbr\OneDrive\Documents\vsCode Work\RefractDeck\chat\docs\PROTOCOL.md" docs/local-control-protocol.md
```

## What the user sees when you are done

In a call in the Refract desktop app, with Stream Deck Control on, a Who's Talking key shows the picture of whoever
is talking, ringed in green, in the shape they chose for it. Several faces overlap side by side when several people
talk. Someone with no picture shows as their initials in their shape. The plugin smooths the flicker between words and
keeps the faces in the order people began talking. The app only has to report the truth, as soon as it changes.

## Where things are (read these first)

This is what the code looked like on `develop` when the plugin side was written. Verify it before relying on it.

- `frontend/src/hooks/useCallPeople.ts`: `useCallPeople()` is everyone in the connected call, as every view of the
  call shows them (`CallStage`, the sidebar's `VoiceChannelEntry`, `StreamViewers`). Each `CallPerson` has
  `identity` (their voice identity, which is their user guid), `userId`, `name` (their nickname in the call's server,
  else their username), `isLocal`, and `speaking`, which is what lights the speaking ring:
  `(participant.isSpeaking && !muted) || isEntranceSoundPlaying`. **Use this list and this `speaking`. Do not work
  either out again**, or the key and the app will disagree about who is talking.
- `frontend/src/components/LiveKitBridge.tsx`: where `isSpeaking` comes from (`useTransmitting`, which lights someone
  while their audio is actually arriving, and you while your gate is open).
- Pictures: `frontend/src/components/UserAvatar.tsx` resolves a person with `useUser(id)`, takes their picture from
  `icon` and their shape from `avatarShape ?? "circle"`, and falls back to initials. `getStillUrl(icon)` in
  `frontend/src/lib/media.ts` gives a still for a picture that moves (a WebM's poster). `AVATAR_SHAPE_PATHS` in
  `sdk/src/avatarShapes.ts` is each shape as an SVG path in a 100 by 100 box, which `new Path2D(path)` takes as it is.
- The page and the pictures are not on the same origin: `electron/main.ts` loads `APP_ENTRY_URL`, the pictures come
  from the server (`resolveServerUrl()`), and a federated user's picture may come from another instance. An image from
  another origin drawn on a canvas taints it, and `toDataURL` then throws. Find out how the media is served (whether
  it sends `Access-Control-Allow-Origin`, so the image can be loaded with `crossOrigin = "anonymous"`), and choose
  how to get the pixels. If you fetch in the main process instead, fetch only the picture URLs the page itself would
  show, and nothing else a renderer could ask for.
- The local control seams:
  - `electron/localControl.ts`: `LocalControlState`, `SIGNED_OUT_STATE` and `checkState`, which rebuilds the state
    field by field, so a `speaking` the page sends is **dropped unless you add it there**. `checkChannels` and
    `checkSounds` are the pattern for a new `checkPeople`.
  - `electron/localControlHost.ts`: `report(kind, value)` handles `"state"`, `"channels"` and `"sounds"`; `accept()`
    sends `ready`, `state`, `channels`, `sounds`; `stop()` and `pageGone()` reset what is kept.
  - The IPC: `DESKTOP_IPC.localControlReport` in `electron/desktopProtocol.ts`, `electron/preload.js`,
    `frontend/src/electron.d.ts`, and `reportLocalControl(kind, value)` in `frontend/src/lib/electron.ts`, whose
    `kind` is typed `"state" | "channels" | "sounds"`.
  - `frontend/src/lib/localControl.ts`: `LocalControlState`, `SIGNED_OUT_STATE` and `localControlState(inputs)`.
  - `frontend/src/components/LocalControlRunner.tsx`: `useReport(kind, value)` reports each kind when its value
    changes, comparing by `JSON.stringify`. Its doc comment says it reports "no person"; that changes with this task.

## Requirements

### The page

1. Report `people` (a new `useReport("people", …)` kind) from `useCallPeople()`, only while the call is connected,
   otherwise `[]`, in the order the sidebar's `VoiceChannelEntry` lists the call's people (say in your report if
   that is not `useCallPeople`'s own order, and which you used):
   - `id`: their `identity`. It must stay the same for as long as they are in the call, across a reconnect.
   - `name`: `CallPerson.name`. `self`: `isLocal`.
   - `shape`: their `avatarShape`, or `"circle"` when there is none.
   - `avatar`: see requirement 2.
2. Make each picture as the protocol gives it: the still of their picture, scaled to cover a 96 by 96 canvas as
   `object-cover` does, clipped to `AVATAR_SHAPE_PATHS[shape]` scaled to 96, everything outside transparent, then
   `toDataURL("image/png")`. It must come to at most 65,536 characters (a 96 pixel PNG always does).
   - Make it once per picture and shape in a run of the app, not on every report: cache it by picture URL and shape,
     and drop entries for pictures no longer in the call.
   - Report the person with `avatar: null` while their picture is being made, and report `people` again once it is
     ready. Never hold up `people` or `state` for a picture.
   - `null` for someone with no picture, and for one that fails to load or draw. Do not retry a failure in a loop.
3. Report `speaking` in `state`: the `id`s of the people whose `CallPerson.speaking` is true, in the order of
   `people`, and `[]` whenever `people` is empty. Keep it out of the `people` value, so that someone starting or
   stopping talking does not rebuild or re-stringify the pictures.
4. Nothing new runs while Stream Deck Control is off: `LocalControlRunner` is only mounted while it is on, so keep all
   of this inside it.

### The main process

5. `checkPeople` in `electron/localControl.ts`, in the style of `checkSounds`: at most 100 people; an `id` that is a
   string of 1 to 64 characters and not already listed, else the person is left out; `name` clipped to 100, and a
   person with none left out; `self` true only when the page said `true`, and for one person at most; `shape` one of
   the four, else `"circle"`; `avatar` kept only if it is a string of at most 65,536 characters matching
   `^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$`, else `null`. While the state is not a connected call, `[]`.
6. `checkState` keeps `speaking`: strings, each once, at most 100, and `[]` unless the call is connected.
   `SIGNED_OUT_STATE` gains `speaking: []`, in both `electron/localControl.ts` and `frontend/src/lib/localControl.ts`.
7. The host keeps the last `people` and sends it after `sounds` on `ready`, and to every client when it changes. Every
   `id` in a `state.speaking` a client is sent must be in the `people` that client was last sent. So filter
   `speaking` against the kept `people` before sending a state, and when `people` changes, send `people` first,
   then the state again if its filtered `speaking` changed. `stop()` and `pageGone()` reset `people` to `[]` along
   with the rest.
8. A newer web frontend in an older desktop build must not break, and an older frontend in a newer build must leave
   `people` empty and `speaking` empty. Follow the existing `has…()` feature checks in `lib/electron.ts`.

### The setting and the documents

9. The Stream Deck Control switch's description (`DesktopAppSettings.tsx`) adds that other programs on this computer
   can see who is in your call and who is talking.
10. Update the runner's doc comment, the "Local control" section of `electron/README.md`, and section 6 of
    `docs/local-control-protocol.md`, so none of them still says local control reports no people.

### What it must not do

- Report anyone who is not in this user's own connected call, or anything about the people in it beyond the five
  fields: no user ids, usernames or guids beyond the opaque `id`, no presence, no mute, deafen, camera or stream state
  of others.
- Send a link to a picture. Always the picture itself, so the plugin never contacts a server and nothing leaves the
  computer.
- Make or fetch pictures while Stream Deck Control is off, or outside a call.
- Slow the call down: no work on every audio frame, and nothing on the page's main thread that grows with the
  number of people each time someone talks.

## Tests

- `electron/security.test.ts`: `checkPeople` with malformed and oversized input (ids missing, repeated, too long;
  names missing and too long; two `self`s; unknown shapes; pictures that are links, JPEGs, too long, or carry a quote);
  `checkState` keeping `speaking` and emptying it outside a connected call; the host sending `people` after `sounds`
  on `ready`, filtering `speaking` against `people`, and sending `people` before a state that names someone new.
- Frontend unit tests for whatever pure helpers you add (the `people` list from `CallPerson`s, the `speaking` list).
- Format with Prettier and run the package checks named in `CLAUDE.md` for every package you touched. Do not run
  `ready` in a dirty tree; it reformats files.

## How to verify

The checker in RefractDeck connects to the running app as a client and checks it against the protocol, including
every picture's format and size, without changing anything:

```
cd "C:\Users\Celbr\OneDrive\Documents\vsCode Work\RefractDeck\chat"
node tools/check-refract.mjs
```

Today's app fails it on `people` and `speaking`. When you are done it must print "All checks passed." in each of:
signed out; signed in outside a call; and in a call in a server voice channel with at least one other person in it who
has a picture. `node tools/check-refract.mjs --watch` then prints every `people` message (each picture by its length)
and every `state`, to watch `speaking` follow the call.

By hand, with `--watch` running:

1. Join a call with someone else in it. `people` lists both of you, with pictures, `self` on you alone, then nothing
   more until someone joins or leaves.
2. Talk, and have them talk. `speaking` names each while the app's speaking ring lights them, and only then. Mute:
   you leave it at once. Play an entrance sound: it names its owner while it plays.
3. Have someone with a squircle or hexagon picture, someone with no picture, and someone with a moving (WebM)
   picture join. Each picture is cut to its shape, a moving one is a still, and no picture is `null`. Decode one
   (paste the `data:` URL into a browser) to look at it. If you can, include someone from a federated instance.
4. Someone changes their picture while in the call: `people` is sent again with the new one.
5. Leave the call: `people` is `[]` and `speaking` is `[]`. Switch Stream Deck Control off and on in a call: a new
   client gets `ready`, `state`, `channels`, `sounds`, `people`, in that order.
6. With the Stream Deck plugin running, drag **Who's Talking** from the RefractDeck category onto a key and watch it
   follow the call.

## Report back

When finished, tell the user what you built and where, anything in the protocol you could not implement as written,
and the result of each run of the checker. Answer these:

- how the pictures' pixels are obtained (the page with CORS, or the main process), and whether a federated user's
  picture works;
- which order `people` is in, and whether it is the sidebar's;
- what `id` is, and whether it survives a reconnect.

The main process changed, so say plainly that the desktop app must be rebuilt and restarted, not only the web
frontend.

---

# Appendix: the protocol

## Refract local control protocol, version 1

How a program on the same computer, such as the RefractDeck Stream Deck plugin, controls a call in the Refract.Chat
desktop app: the buttons of the call bar (microphone, headphones, camera, soundboard, screen share, disconnect),
joining a voice channel, and opening the newest unread conversation. It also learns who in the call is talking.

The desktop app is the **server**; RefractDeck is a **client**. This document is the contract between them. Two
programs in the RefractDeck repository follow it exactly and can be used to check either side:

- `tools/mock-refract.mjs` behaves as the app must (`npm run mock`).
- `tools/check-refract.mjs` checks a running app as a client meets it (`node tools/check-refract.mjs`).

It only exists in the desktop app. A browser tab running Refract offers none of this.

### 1. Finding the app

Local control is a setting of the desktop app, **off by default**. While it is on and the app is running, the app:

1. listens for WebSocket connections on `127.0.0.1`, on a port the operating system picks (`listen(0)`), never on
   another address;
2. makes a fresh token for this run: 32 random bytes, base64url, no padding (43 characters);
3. writes the **discovery file**.

The discovery file is `local-control.json` in the folder `Refract.Chat` inside the user's application data folder,
which is Electron's `app.getPath("appData")`:

| System  | Path                                                                                |
| ------- | ----------------------------------------------------------------------------------- |
| Windows | `%APPDATA%\Refract.Chat\local-control.json`                                         |
| macOS   | `~/Library/Application Support/Refract.Chat/local-control.json`                     |
| Linux   | `$XDG_CONFIG_HOME/Refract.Chat/local-control.json`, or `~/.config/Refract.Chat/...` |

The path is the same for an installed build and a development run. It is deliberately **not** `userData`, which
differs between them.

```json
{ "version": 1, "port": 53540, "token": "pZ0u…43 characters…", "pid": 13696 }
```

| Field     | Meaning                                                            |
| --------- | ------------------------------------------------------------------ |
| `version` | the protocol version the app speaks; `1`                           |
| `port`    | the port on `127.0.0.1`                                            |
| `token`   | what a client presents; matches `^[A-Za-z0-9_-]{32,128}$`          |
| `pid`     | the app's main process, so a leftover file can be told from a live |

The app writes it whole to `local-control.json.tmp` and renames it into place, with permissions `0600` where the
system has them, and creates the folder if needed. It deletes the file when local control is switched off and when
the app quits, but only if the file's `pid` is still its own (another copy of the app may have replaced it).

**Being able to read this file is the authorisation.** Only programs running as the same user can. There are no API
keys, no accounts and nothing to register or paste.

A client reads the file each time it tries to connect, and tries again every couple of seconds while there is no file,
the file cannot be used, or nothing answers at the port (a file left behind by a crash).

### 2. Connecting

A client opens `ws://127.0.0.1:<port>/` and sends one text message:

```json
{ "type": "hello", "version": 1, "token": "<token>", "client": { "name": "RefractDeck", "version": "0.1.0.0" } }
```

`client` is for the app's log only and is optional.

The app answers with `ready`, then the current `state`, then the current `channels`, then the current `sounds`, then
the current `people`, in that order:

```json
{ "type": "ready", "version": 1, "app": { "name": "Refract.Chat", "version": "1.9.11" } }
```

Until `ready`, the app sends nothing else and acts on nothing.

#### The app refuses

| When                                                                           | How                                    |
| ------------------------------------------------------------------------------ | -------------------------------------- |
| the request has an `Origin` header (every browser sends one; no client does)   | HTTP `403`, before the upgrade         |
| there are already 8 clients, or 16 connections that have not yet said `hello`  | HTTP `403`, before the upgrade         |
| the first message is not JSON, not a `hello`, or has no string `token`         | close code `4400`                      |
| `version` is not one the app speaks                                            | close code `4400`                      |
| the token is wrong (compared in constant time)                                 | close code `4401`                      |
| the eighth client's place was taken while this `hello` was on its way          | close code `1013`                      |
| no `hello` within 5 seconds                                                    | close code `4401`                      |
| local control is switched off, or the app is quitting                          | close code `1001`, every client        |

Other requirements on the app:

- Text messages only. An incoming message larger than 64 KiB closes the connection. Compression is off.
- It pings every client every 15 seconds and drops one that has not answered by the next ping.
- After `ready`, a message that is not JSON, or not a `command` with a whole-number `id`, is ignored.

A client treats 45 seconds without a message or a ping as a dead connection, closes it, and looks for the app again.
It does the same after any refusal, whatever the status or close code: the file is read afresh for each try.

### 3. What the app reports

Four messages: `state`, `channels`, `sounds` and `people`. Each carries a whole snapshot, never a difference. The app
sends each after `ready`, and again whenever anything in it changes. Several changes close together may be sent as one
message. A client ignores fields it does not know.

#### `state`

```json
{
  "type": "state",
  "state": {
    "signedIn": true,
    "call": { "channelId": 12, "channelName": "Gaming Lounge", "serverId": 1, "serverName": "Refract HQ", "status": "connected" },
    "muted": false,
    "deafened": false,
    "streaming": false,
    "camera": false,
    "inputMode": "voiceActivity",
    "pushToTalkActive": false,
    "pushToMuteActive": false,
    "soundboard": { "serverId": 1, "playingSoundId": null },
    "unread": 4,
    "mentions": 1,
    "speaking": ["a41f0c"]
  }
}
```

| Field              | Type                              | Meaning                                                                                                    |
| ------------------ | --------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `signedIn`         | boolean                           | the app's page is loaded and someone is signed in. While false nothing can be controlled.                   |
| `call`             | object or `null`                  | the call the app is in or joining; `null` when there is none                                               |
| `call.channelId`   | whole number                      | the channel of the call                                                                                    |
| `call.channelName` | string, 1 to 100 characters       | as the call bar titles it                                                                                  |
| `call.serverId`    | whole number or `null`            | `null` for a private call                                                                                  |
| `call.serverName`  | string or `null`                  | `null` for a private call                                                                                  |
| `call.status`      | `"connecting"`, `"connected"`, `"reconnecting"` | as the call bar shows it                                                                     |
| `muted`            | boolean                           | the microphone is switched off (the call bar's microphone button). Also true while a call is `"connecting"`, until its microphone is on. |
| `deafened`         | boolean                           | the call bar's headphones button                                                                           |
| `streaming`        | boolean                           | the screen is being shared                                                                                 |
| `camera`           | boolean                           | the camera is on (the call bar's camera button)                                                            |
| `inputMode`        | `"voiceActivity"`, `"pushToTalk"` | the microphone's input mode setting                                                                        |
| `pushToTalkActive` | boolean                           | push to talk is held open right now, by its key **or** by a client                                         |
| `pushToMuteActive` | boolean                           | push to mute is held right now, by its key **or** by a client                                              |
| `soundboard`       | object or `null`                  | the soundboard of the call, while the call bar's soundboard button can be used; `null` otherwise           |
| `soundboard.serverId` | whole number                   | the server whose sounds can be played right now: the server of the call                                    |
| `soundboard.playingSoundId` | whole number or `null`   | the sound of that server this user is playing into the call right now; `null` when none                    |
| `unread`           | whole number, zero or more        | unread messages, as the app's taskbar or dock badge counts them (muted conversations left out)             |
| `mentions`         | whole number, zero or more        | unread mentions, as the same badge counts them                                                             |
| `speaking`         | array of strings                  | the `id`s of the `people` the call shows as talking right now, in the order `people` lists them; empty outside a connected call |

`speaking` follows the call's speaking ring: someone is in it while the app lights their picture as talking, which
it does while their voice is reaching the call and never while they are muted, and while their entrance sound plays.
This user is in it too while they talk. Every `id` in it is one in the `people` the app sent last. It changes with
every pause between words, so a client smooths it as it sees fit, and the app may send several changes close together
as one message.

`soundboard` is `null` outside a call, while the call is not `"connected"`, in a private call, and in a server voice
channel where the user may not use the soundboard. It says nothing of whether the server has any sounds.

`unread` and `mentions` are numbers only. The protocol never carries a message, who sent it, or where.

While nobody is signed in, the page is still loading, or the window has been closed, the state is exactly:

```json
{ "signedIn": false, "call": null, "muted": false, "deafened": false, "streaming": false, "camera": false, "inputMode": "voiceActivity", "pushToTalkActive": false, "pushToMuteActive": false, "soundboard": null, "unread": 0, "mentions": 0, "speaking": [] }
```

#### `channels`

The voice channels the signed-in user can join, for a client to offer as a choice.

```json
{
  "type": "channels",
  "servers": [
    { "id": 1, "name": "Refract HQ", "channels": [{ "id": 11, "name": "General", "category": "Voice Channels" }] }
  ]
}
```

- Every server the user is in, in the order the app shows them, **whichever server is open in the app**.
- Under each, its server voice channels that the user has permission to connect to and that the app would show them,
  in the order the sidebar lists them. `category` is the name of the channel's category, or `null`.
- Names are 1 to 100 characters. At most 200 servers and 500 channels each.
- Empty (`"servers": []`) while `signedIn` is false.
- Private conversations are not listed. Version 1 joins server voice channels only.

#### `sounds`

The soundboard sounds of the signed-in user's servers, for a client to offer as a choice.

```json
{
  "type": "sounds",
  "servers": [
    { "id": 1, "name": "Refract HQ", "sounds": [{ "id": 7, "name": "Airhorn", "emoji": "📣", "category": "Memes" }] }
  ]
}
```

- Every server the user is in, in the order the app shows them, **whichever server the call is in**, and outside a
  call too. A server with no sounds is listed with `"sounds": []`.
- Under each, its sounds in the order the app's soundboard lists them. `category` is the name of the sound's
  category, or `null` for one that has none.
- `emoji` is the sound's emoji when it is a Unicode emoji, at most 32 characters; `null` when it has none, or has one
  of the instance's own custom emoji, which a client cannot draw.
- A sound's `id` is unique **within its server only**. Two servers may each have a sound with the same `id` (a
  server federated from another instance keeps that instance's ids), so a sound is always named by its server's `id`
  and its own together, and a client offers the choice that way: the server first, then one of its sounds.
- Names are 1 to 100 characters. At most 200 servers and 200 sounds each.
- A server's sounds may arrive a moment after the server itself, while the app is still loading them.
- Empty (`"servers": []`) while `signedIn` is false.
- Being listed does not mean a sound can be played now: that is `state.soundboard`.

#### `people`

The people in the call, with their pictures, for a client to show who is talking.

```json
{
  "type": "people",
  "people": [
    { "id": "a41f0c", "name": "Alice", "self": false, "shape": "circle", "avatar": "data:image/png;base64,iVBORw0KGgo…" },
    { "id": "77be12", "name": "Celzor", "self": true, "shape": "squircle", "avatar": null }
  ]
}
```

| Field    | Type                                                 | Meaning                                                                                       |
| -------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `id`     | string, 1 to 64 characters                           | names the person for as long as they stay in the call; no two people listed share one        |
| `name`   | string, 1 to 100 characters                          | as the call shows them: their nickname in the call's server, else their display name          |
| `self`   | boolean                                              | true for this user, and for nobody else                                                       |
| `shape`  | `"circle"`, `"square"`, `"squircle"`, `"hexagon"`    | the shape the app draws their picture in, as they chose it                                    |
| `avatar` | string or `null`                                     | their picture, as described below; `null` when they have none, or the app could not make one |

- Everyone in the call, this user included, while `call.status` is `"connected"`, in the order the app's call lists
  them. Empty (`"people": []`) otherwise: outside a call, while it connects or reconnects, and while `signedIn` is
  false.
- `avatar` is a `data:image/png;base64,` URL of a PNG 96 pixels square: their picture as the app shows it in the
  call, filling the square, cut to `shape` with everything outside the shape transparent. A picture that moves is
  given as a still (a video's poster, an animation's first frame). At most 65,536 characters. A picture may arrive a
  moment after its person, `null` until then, while the app is still making it. With `null` a client draws its own,
  as the app draws initials for someone with no picture.
- A client treats a `shape` it does not know as `"circle"`. The shapes are the app's own (`AVATAR_SHAPE_PATHS` in its
  SDK), each filling a square.
- At most 100 people.
- Sent again when someone joins or leaves the call, or a name, shape or picture changes, and not when someone starts
  or stops talking: that is `state.speaking`.
- It names only the people in this user's own call, as the call shows them. A picture is always sent whole, never as
  a link, so a client never has to fetch anything.

### 4. Commands

```json
{ "type": "command", "id": 7, "action": "setMute", "value": true }
```

`id` is a whole number of the client's choosing, zero or more, unique among its unanswered commands. The app answers
every command exactly once, within 5 seconds:

```json
{ "type": "result", "id": 7, "ok": true }
{ "type": "result", "id": 7, "ok": false, "error": "not_in_call", "message": "Not connected to a call" }
```

`ok: true` means the command was **accepted and begun**, not that it has finished: a call still has to connect, a
screen still has to be chosen, a camera still has to start, a sound still has to download. When one of those then
fails, the app says so in its own window, and `state` does not change. What happens next arrives as `state`. A `result` and the `state` it leads to may arrive
in either order. `message` is optional text for a log, at most 200 characters.

| `action`       | Parameters                                           | Refused unless                                        | Does                                                                                                                          |
| -------------- | ---------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `joinChannel`  | `channelId`: whole number                            | the channel is one listed in `channels`               | Joins it, as clicking it in the sidebar does, leaving any other call first. Already in or joining that channel: accepted, nothing happens. |
| `leaveCall`    | none                                                 | `call` is not `null`                                  | Leaves the call, also while it is still connecting.                                                                           |
| `setMute`      | `value`: `true`, `false` or `"toggle"`               | `call.status` is `"connected"`                        | Makes `muted` that value.                                                                                                     |
| `setDeafen`    | `value`: `true`, `false` or `"toggle"`               | `call.status` is `"connected"`                        | Makes `deafened` that value.                                                                                                  |
| `setStream`    | `value`: `true`, `false` or `"toggle"`               | `call.status` is `"connected"`                        | `true`: brings the app's window forward and opens its screen share dialog, as its Start stream hotkey does, and nothing more: what to share, and how, is chosen there. `false`: ends the share. Already so: accepted, nothing happens. |
| `setCamera`    | `value`: `true`, `false` or `"toggle"`               | `call.status` is `"connected"`                        | Makes `camera` that value, as the call bar's camera button does. Already so: accepted, nothing happens.                        |
| `setInputMode` | `value`: `"voiceActivity"`, `"pushToTalk"`, `"toggle"` | signed in                                           | Changes the input mode setting. Works outside a call.                                                                         |
| `pushToTalk`   | `pressed`: boolean                                   | to press: connected, and `inputMode` is `"pushToTalk"` | While held, the microphone is sent, exactly as while the push to talk key is held. Needs no key to be bound.                  |
| `pushToMute`   | `pressed`: boolean                                   | to press: connected, and `inputMode` is `"voiceActivity"` | While held, the microphone is silenced, exactly as while the push to mute key is held. Needs no key to be bound.          |
| `playSound`    | `serverId`: whole number, `soundId`: whole number    | the sound is listed under that server in `sounds`, and `soundboard.serverId` is that server | Plays it into the call, as clicking it in the app's soundboard does, cutting off whichever sound this user is still playing. Works while `muted` or `deafened`. |
| `stopSound`    | none                                                 | signed in                                             | Stops the sound this user is playing, as the soundboard's Stop does. Nothing playing: accepted, nothing happens.              |
| `openNotifications` | none                                            | signed in                                             | Brings the app's window forward and opens the newest conversation with anything unread, as clicking its button in the app's navigation dock does: the newest direct message or group first, else the server channel with the newest unread message. Muted conversations are left out, as from `unread`. Opening it reads it, as in the app. Nothing unread: only brings the window forward. |

#### Holds

`pushToTalk` and `pushToMute` are held, not pressed, and a hold must never outlive the finger:

- `pressed: false` is **always accepted** while `signedIn` is true, whatever the call and the input mode, including
  when nothing was held. While `signedIn` is false it is answered `not_ready` like every other command, and nothing
  is held then: signing out has already ended every hold.
- The app remembers each client's holds separately. A hold is in effect while any client, or the bound key, holds it.
- The app ends a client's holds by itself when that client's connection closes for any reason, when the call ends or
  stops being `"connected"`, when the input mode changes, and when the page reloads or signs out.
- Pressing while `muted` is accepted: the hold is taken, and nothing is sent until the microphone is switched on, as
  with the key.

#### Sounds

- `playSound` names a sound by its server and its id, as `sounds` lists it:
  `{ "type": "command", "id": 8, "action": "playSound", "serverId": 1, "soundId": 7 }`.
- It is refused with `not_in_call` unless `call.status` is `"connected"`; then with `unknown_sound` when that
  server is not listed, or lists no sound with that id; then with `wrong_server` when the call is not in that
  server; then with `forbidden` when the user may not use the soundboard in the call's channel. Those last two are
  when `soundboard` is `null`, or names another server.
- One sound at a time for each user, as in the app: playing a second cuts off the first.
- `soundboard.playingSoundId` names the sound from when it is asked for until it ends, is stopped, or the call ends,
  whether it was started by a client or in the app's own window.

#### Why a command is refused

Checked in this order, and the first that applies is the answer:

| `error`            | When                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------ |
| `unknown_action`   | `action` is text that is not in the table above                                                  |
| `invalid_request`  | `action` is missing or is not text, or a parameter is missing or of the wrong kind               |
| `not_ready`        | `signedIn` is false                                                                              |
| `not_in_call`      | the command needs a call, or a connected one, and there is none                                  |
| `wrong_input_mode` | `pushToTalk` or `pushToMute` was pressed in the other input mode                                 |
| `unknown_channel`  | `joinChannel` named a channel that is not listed                                                 |
| `unknown_sound`    | `playSound` named a server and a sound that are not listed together                              |
| `wrong_server`     | `playSound` named a server other than the call's (a private call has no server)                  |
| `forbidden`        | the user may not do this (permission was lost since the channel was listed, a server mute, a voice channel where they may not use the soundboard) |
| `failed`           | the app tried and could not                                                                      |
| `timeout`          | the app's page did not answer its main process in time                                           |

A client treats a code it does not know as `failed`.

### 5. Changes to this protocol

`version` only changes when an existing client would misbehave. New `state` fields, new messages, new actions and new
error codes are added without changing it: clients ignore fields and messages they do not know, and the app answers an
action it does not know with `unknown_action`.

A client can tell an app that is older than a message by its absence: `people`, for one, always follows `sounds`
after `ready` in an app that has it.
