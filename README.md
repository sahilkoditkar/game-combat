# Grim Verdict

A one-on-one fighting game that runs in the browser. Six fighters, three stages, finishers, and no install.

**Play it: https://sahilkoditkar.github.io/game-combat/**

## Ways to play

- **Tower:** six opponents, each harder than the last.
- **Versus computer:** four difficulty levels, from Novice to Executioner.
- **Two players, one screen:** two controllers, a controller and the keyboard, or a shared keyboard.
- **Play online:** open a room, send your friend the link, and fight from your own machines.
- **Practice:** an opponent who never falls and a full super meter.

## Controls

Every button can be changed under **Moves and controls**.

| Action | Xbox | PlayStation | Keyboard |
| --- | --- | --- | --- |
| Move, jump, crouch | D-pad or left stick | D-pad or left stick | W A S D |
| Front punch | X | □ | J |
| Back punch | Y | △ | I |
| Front kick | A | ✕ | K |
| Back kick | B | ○ | L |
| Block | RT | R2 | Space |
| Throw | LB | L1 | U |
| Super (full meter) | LT + RT | L2 + R2 | P |
| Easy special | RB | R1 | O |

On a shared keyboard, the left player uses W A S D with F G V B, and the right player uses the arrow keys with K L , and a full stop. Phones and tablets get on-screen buttons.

Specials use direction sequences, such as down, forward, front punch. The easy special button does the same moves with one press: on its own, with forward, or with down. Win the last round and the finisher sequence appears on screen.

## How it works

There is no build step. The site is plain HTML, CSS and JavaScript modules, and GitHub Pages serves the repository as it is.

- `js/sim.js` is the fight itself: a deterministic simulation at 60 steps a second that only ever sees button presses.
- `js/rollback.js` keeps two online players in step. Each side runs the simulation at once and rewinds if a guess about the other player was wrong.
- `js/net.js` connects the players directly with WebRTC. The public [PeerJS](https://peerjs.com) server only introduces them. Some strict office or mobile networks block direct connections.
- `js/render/` builds every fighter, stage and effect in code with [three.js](https://threejs.org). There are no model or texture files.
- `js/audio.js` synthesises the sound effects and music. The announcer's lines are recordings in `audio/announcer/`, generated with Google's Gemini text-to-speech.

## Run it on your computer

```bash
python3 -m http.server 8080
```

Then open http://localhost:8080.

```bash
npm test
```

## Licences

three.js and PeerJS are MIT licensed. The fonts, Grenze Gotisch and Sofia Sans Extra Condensed, use the SIL Open Font Licence. Copies are in `vendor/` and `fonts/`.
