# OrderLoop report (LaTeX)

Compiled version: [../orderloop-report.pdf](../orderloop-report.pdf).

- **Overleaf:** upload this folder as a ZIP (New project → Upload project), compiler pdfLaTeX; Biber runs automatically.
- **Locally, with Docker:**

```bash
cd docs/report/latex
docker run --rm -v "$PWD:/doc" -w /doc texlive/texlive:latest latexmk -pdf main.tex
```

`main.tex` assembles `preamble.tex` (palette, fonts, headers) and the chapters in `chapters/`;
`references.bib` holds the bibliography; `figures/` the dashboard screenshots and the architecture
poster (copied from `docs/architecture/`).

Figures in chapter 9 come from a benchmark on the mock SAP world (median of five runs) and from the
dashboard on 10 December 2026; the protocol is described in section 9.2.
