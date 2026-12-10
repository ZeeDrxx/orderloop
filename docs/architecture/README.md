# Architecture poster

[`orderloop-architecture.pdf`](orderloop-architecture.pdf) (A4 landscape) and
[`orderloop-architecture.png`](orderloop-architecture.png) (2× for the README) are rendered from
[`architecture.html`](architecture.html): plain HTML and CSS, boxes and the SVG arrow layer on one 1123 × 794 px grid. Technology logos are
the real ones, as SVG files in [`icons/`](icons/) (sources and licences in [`icons/SOURCES.md`](icons/SOURCES.md)).

Re-render after editing, with Chrome or Edge (PowerShell):

```powershell
$chrome = "C:\Program Files\Google\Chrome\Application\chrome.exe"
$page = (Resolve-Path architecture.html).Path
& $chrome --headless=new --no-pdf-header-footer --print-to-pdf="$PWD\orderloop-architecture.pdf" $page
& $chrome --headless=new --hide-scrollbars --window-size=1123,794 --force-device-scale-factor=2 --screenshot="$PWD\orderloop-architecture.png" $page
```
