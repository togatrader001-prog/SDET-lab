# SDET lab

[Open SDET lab](https://togatrader001-prog.github.io/SDET-lab/)

Start in **Learn** and explore the simulation. Open **Practice** alongside VS Code to type a test and interpret its output. Use **Review** to explain what you proved and try a variation. Mark your own progress at the bottom of each stage. The course diagrams model the examples and cannot read a local terminal.

- **Free shipping at $50** — compare the expected fee with the result one cent below, at and above the boundary.
- **One order, two events** — count shipments on the first payment and after replaying it directly or through an event subscription.

- **Switch to Vitest** — run a file, filter by name and use watch mode.
- **Two inclusive limits** — read Mosh Hamedani’s price filter and challenge both endpoints.
- **The zero-dollar quote** — stub the carrier and distinguish zero from a missing quote.

The PowerShell assignments assume the separate SDET Labs practice kit with its installed dependencies and GitHub practice clones. This repository includes standalone starter files for the first two exercises only.

Open **Code** in any lesson to edit the test and implementation. Run tests or enter `help` in the browser terminal. On desktop use Ctrl+Enter to run or Ctrl+S to save. The editor stores each lesson’s files separately on this device. Avoid sensitive data. Clearing site storage deletes the saved copy.

## Browser execution

The editor uses CodeMirror. JavaScript runs in QuickJS WebAssembly in a web worker. A small compatibility layer supports synchronous test functions, equality checks for primitives and plain objects/arrays, and EventEmitter on/emit. Lessons 03–05 support selected Vitest assertions, name filtering and rerunning on explicit save. Lessons 04 and 05 have JavaScript adaptations. Use VS Code for a full shell, TypeScript and the installed Node and Vitest tools. The diagram samples the implementation in a separate context. A passing starter and a failing visual check can coexist.

The original practice files in exercises/ also run with Node 24. From either exercise directory run `node --test practice.test.mjs`. Work on your own copy.

## Build

Open **Order lab** from the lesson header or serve `docs/desk.html` alongside the other built files. Field Supply starts with four seeded bugs. Run the starter, inspect the two-book receipt, add a test in orders.test.js, then edit pricing.js and rerun. **Check ticket** runs the full suite and grades each week cumulatively. **Challenge my tests** compares against a correct reference and four single-fault variants. Detection requires a failing assertion on a variant after a green control. Sample matches and mutation counts do not establish full coverage.

The lab uses the existing synchronous QuickJS worker. The shop is an in-memory exercise replayed from the action list. There are no real payments or network services. Files, actions, notes and submissions autosave under a separate local key, `sdet-order-desk-v1`. The original course export does not include this workspace. Use fictitious inputs. Run `npm test` for the local regression checks.

Use Node 24 and run `npm ci`, then `npm run build`. Serve docs/ through a local static web server. GitHub Pages serves the committed docs/ directory on main. Bundled dependency notices are in docs/licenses.txt.
