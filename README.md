# SDET lab

[Open SDET lab](https://togatrader001-prog.github.io/SDET-lab/)

Practice writing tests with an editor, worked answers and independent visual checks. Start with **Run tests**. Compare the passing starter with the diagram, add the missing test, and fix the implementation after you see it fail.

- **Free shipping at $50** — compare the expected fee with the result one cent below, at and above the boundary.
- **One order, two events** — count shipments on the first payment and after replaying it directly or through an event subscription.

On phones use Editor, Visual guide and Steps. On desktop use Ctrl+Enter to run or Ctrl+S to save. The app stores your files, checklist and notes in your browser profile on that device. They are not sent to a server or synced between devices. Avoid sensitive data. Clearing site storage deletes the saved copy.

## Browser execution

The editor uses CodeMirror. JavaScript runs in QuickJS WebAssembly in a web worker. A small compatibility layer supports synchronous test functions, equality checks for primitives and plain objects/arrays, and EventEmitter on/emit. This is not a complete Node runtime. The diagram samples the implementation in a separate context. A passing starter and a failing visual check can coexist.

The original practice files in exercises/ also run with Node 24. From either exercise directory run `node --test practice.test.mjs`. Work on your own copy.

## Build

Use Node 24 and run `npm ci`, then `npm run build`. Serve docs/ through a local static web server. GitHub Pages serves the committed docs/ directory on main. Bundled dependency notices are in docs/licenses.txt.
