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
