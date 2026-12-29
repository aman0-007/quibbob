<p align="center">
  <a href="https://aman0-007.github.io/quibbob/"><img src="static/logo.svg" alt="Quibbob logo" width="128"></a>
</p>

<h1 align="center">Quibbob</h1>

<p align="center">
  <strong>The live quiz party game that runs from a static page.</strong><br>
  One big screen, every phone in the room. No accounts, no installs, no server.
</p>

<p align="center">
  <a href="https://github.com/aman0-007/quibbob/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/aman0-007/quibbob/ci.yml?branch=main&style=flat-square&label=tests" alt="Test status"></a>
  <a href="https://github.com/aman0-007/quibbob/actions/workflows/pages.yml"><img src="https://img.shields.io/github/actions/workflow/status/aman0-007/quibbob/pages.yml?branch=main&style=flat-square&label=website" alt="Website deploy status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/aman0-007/quibbob?style=flat-square&color=187678" alt="MIT license"></a>
  <a href="https://github.com/aman0-007/quibbob/stargazers"><img src="https://img.shields.io/github/stars/aman0-007/quibbob?style=flat-square&color=f5b52e" alt="GitHub stars"></a>
  <a href="https://github.com/aman0-007/quibbob/issues"><img src="https://img.shields.io/github/issues/aman0-007/quibbob?style=flat-square&color=f2603c" alt="Open issues"></a>
  <a href="https://github.com/aman0-007/quibbob/commits/main"><img src="https://img.shields.io/github/last-commit/aman0-007/quibbob?style=flat-square&color=7a3e6d" alt="Last commit"></a>
</p>

<p align="center">
  <a href="https://developer.mozilla.org/docs/Web/JavaScript"><img src="https://img.shields.io/badge/JavaScript-ES_modules-17302b?style=flat-square&logo=javascript&logoColor=f7df1e" alt="JavaScript ES modules"></a>
  <a href="https://vite.dev"><img src="https://img.shields.io/badge/Vite-8-646cff?style=flat-square&logo=vite&logoColor=white" alt="Vite 8"></a>
  <a href="https://peerjs.com"><img src="https://img.shields.io/badge/PeerJS-WebRTC-f2603c?style=flat-square&logo=webrtc&logoColor=white" alt="PeerJS WebRTC"></a>
  <a href="https://nodejs.org"><img src="https://img.shields.io/badge/Node.js-20.19%2B-5fa04e?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js 20.19%2B"></a>
  <a href="https://expressjs.com"><img src="https://img.shields.io/badge/Express-5-17302b?style=flat-square&logo=express&logoColor=white" alt="Express 5"></a>
  <a href="https://socket.io"><img src="https://img.shields.io/badge/Socket.IO-4-010101?style=flat-square&logo=socketdotio&logoColor=white" alt="Socket.IO 4"></a>
  <a href="https://eslint.org"><img src="https://img.shields.io/badge/ESLint-10-4b32c3?style=flat-square&logo=eslint&logoColor=white" alt="ESLint 10"></a>
  <a href="https://playwright.dev"><img src="https://img.shields.io/badge/Playwright-tested-2ead33?style=flat-square" alt="Playwright tested"></a>
</p>

<p align="center">
  <a href="https://aman0-007.github.io/quibbob/"><strong>▶ Join a game</strong></a>
  &nbsp;·&nbsp;
  <a href="https://aman0-007.github.io/quibbob/host/"><strong>🎤 Host a game</strong></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/aman0-007/quibbob/issues/new"><strong>🐞 Report a bug</strong></a>
</p>

<p align="center">
  <a href="https://aman0-007.github.io/quibbob/host/"><img src="static/preview.png" alt="Quibbob: three characters on a podium of coloured blocks" width="100%"></a>
</p>

## The podium

<p align="center">
  <img src="docs/podium.gif" alt="Third, second and first place drop onto the podium, then confetti falls" width="100%">
</p>

<table>
  <tr>
    <td width="74%"><img src="docs/lobby.png" alt="Host lobby with PIN, QR code, players, quizzes and rules"></td>
    <td width="26%"><img src="docs/phone-answer.png" alt="Answer buttons on a phone"></td>
  </tr>
  <tr>
    <td align="center"><strong>The big screen</strong></td>
    <td align="center"><strong>Your phone</strong></td>
  </tr>
</table>

<details>
<summary><strong>See more screens</strong></summary>
<br>
<p align="center">
  <img src="docs/reveal.png" alt="Correct answer and vote counts" width="60%">
  <img src="docs/phone-join.png" alt="Join screen with character picker" width="17%">
  <img src="docs/phone-report.png" alt="Personal report after the game" width="17%">
</p>
</details>

## Contents

[Play in a minute](#play-in-a-minute) · [Features](#features) · [How it works](#how-it-works) · [Run it yourself](#run-it-yourself) · [Project layout](#project-layout) · [Tests](#tests) · [Contributing](#contributing) · [License](#license)

## Play in a minute

1. Open the [host page](https://aman0-007.github.io/quibbob/host/) on a laptop or TV.
2. Everyone scans the QR code, or opens the [join page](https://aman0-007.github.io/quibbob/) and types the PIN.
3. Pick a nickname and a **Bob**, one of 24 roly-poly characters that wobble but never fall over.
4. Choose a quiz, or write your own, and press **Start game**.

Nobody around? Press **Add a bot**, then **Play here too**.

## Features

- Join by PIN, QR code or link, for up to 100 players
- Four ready-made quizzes, plus an editor with JSON import and export
- Speed scoring, optional streak bonus, shuffled questions and answers, 10 to 60 second timers
- Animated podium with drumroll, ties, confetti and a personal report on each phone
- Bots for trying a quiz alone
- Players and hosts can reload or lose signal and carry on in the same game
- Respects the reduced motion setting

<details>
<summary><strong>Keyboard shortcuts</strong></summary>

| Key | Where | Does |
| --- | --- | --- |
| `Space` / `Enter` | Host | Next step |
| `M` | Both | Sound on or off |
| `F` | Host | Full screen |
| `1` to `4` | Player | Pick an answer |

</details>

<details>
<summary><strong>How scoring works</strong></summary>

A correct answer earns 500 points plus up to 500 for speed. With streaks on, each
further correct answer in a row adds 75, up to 300. Players with equal scores share a place.

</details>

## How it works

The host's browser tab runs the game. Phones connect to it over WebRTC, and tabs in the
same browser use `BroadcastChannel`. That is what lets it live on GitHub Pages.

```mermaid
flowchart LR
    A[Phone] <-->|WebRTC| H
    B[Phone] <-->|WebRTC| H
    C[Tab in the same browser] <-->|BroadcastChannel| H
    H[Host tab<br>game engine and big screen]
    P[(PeerJS broker)] -.->|introduces devices| H
```

The same engine (`src/core/engine.js`) also runs in Node behind Socket.IO if you would
rather have a server.

<details>
<summary><strong>Good to know about the static version</strong></summary>

- The host tab has to stay open. If it reloads, the game resumes.
- Devices find each other through the public [PeerJS](https://peerjs.com) broker. If that is
  down, new players on other devices can't join. You can [use your own](#use-your-own-broker).
- Some strict office or school networks block WebRTC. Use the Node server there.
- The host's browser holds the answers, so it is built for fun, not for exams.

</details>

## Run it yourself

You need Node.js 20.19 or newer.

```bash
git clone https://github.com/aman0-007/quibbob.git
cd quibbob
npm install
```

**Development**

```bash
npm run dev
```

**Static site.** This writes `dist/`, which works on any static host, in any folder.

```bash
npm run build
```

**Node server.** Everything goes through your server on port 3000, or the `PORT` you set.

```bash
npm start
```

Open `/host/` on the big screen, and use the machine's network address so phones can reach it.

### Publish on GitHub Pages

In your fork, set **Settings → Pages → Source** to **GitHub Actions**, then push to `main`.

### Use your own broker

Run a [PeerServer](https://github.com/peers/peerjs-server), copy `.env.example` to `.env`,
set the `VITE_PEER_*` values and build again.

## Project layout

| Path | Contents |
| --- | --- |
| `src/core/` | Game rules, validation and quizzes, with no browser or Node code |
| `src/net/` | WebRTC, same-browser and Socket.IO transports |
| `src/ui/` | Avatars, podium, confetti, sound, quiz editor |
| `src/host.js`, `src/player.js` | The two screens |
| `server/` | Optional Node server |
| `tests/` | Unit tests and full games played in a real browser |

## Tests

```bash
npm run check
```

This runs the linter, the unit tests, and complete games over all three transports.
The browser tests need Chromium once: `npx playwright install chromium`.

## Contributing

Bug reports and pull requests are welcome. Please run `npm run check` first, and add a
test when you change a rule in `src/core/`. `npm run images` redraws the screenshots
and needs `ffmpeg` for the GIF.

## License

[MIT](LICENSE). The characters, logo and sounds are original to this project.
The fonts, [Bagel Fat One](https://fonts.google.com/specimen/Bagel+Fat+One) and
[Figtree](https://fonts.google.com/specimen/Figtree), are under the
[SIL Open Font License](static/font-licenses.txt).
