# TalentGrade Workforce Documentation Source Files

All 4 PDF manuals in `/docs/` are compiled directly from these editable Markdown modules, inline vector SVG diagrams, and captured screenshots:

- **`sections_overview.md`, `sections_core_modules.md`, `sections_extended_modules.md`, `sections_governance_appendices.md`** -> `TalentGrade_Workforce_Complete_Documentation.pdf`
- **`guide_admin.md`** -> `TalentGrade_Workforce_Administrator_Manual.pdf`
- **`guide_employee.md`** -> `TalentGrade_Workforce_Employee_User_Guide.pdf`
- **`guide_technical.md`** -> `TalentGrade_Workforce_Technical_Documentation.pdf`
- **`diagrams.mjs`** -> Embedded inline vector SVG architecture & workflow diagrams
- **`theme.css`** -> Shared A4 print typography (`Noto Sans`), cover layout, tables, and callout styling
- **`build_pdfs.mjs`** -> Zero-dependency Node + Chromium headless PDF generator

## Rebuilding All PDFs

Run from the repository root:

```bash
node docs/source/build_pdfs.mjs
```
