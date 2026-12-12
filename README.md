![Algerian Heritage Explorer dashboard](public/readme_pic.png)

# Algerian Heritage Explorer

An interactive data-visualization project exploring Algeria's cultural and tourist heritage through maps, charts, and a scroll-driven visual story.

## About

The project combines a filterable heritage dashboard with a guided journey through the catalogue. It is built with React, TypeScript, Vite, Tailwind CSS, Recharts, and Leaflet.

### Explore the project

- **Story introduction:** an animated opening that introduces the heritage catalogue.
- **Regional journey:** explore five project-defined story regions: North coast, Highlands, East, West, and Sahara.
- **Changing spatial views:** follow heritage locations through several visual representations.
- **Wilaya and category comparison:** compare catalogue records across wilayas and heritage categories.
- **Hierarchy exploration:** drill into the Algeria → wilaya → category → site hierarchy.
- **Period portal:** explore records grouped by their documented period.
- **Interactive dashboard:** filter by wilaya, category, and period; search the catalogue; inspect mapped sites and charts.

## Data and limitations

The catalogue contains **2,456 records** across **69 wilayas** and **6 categories**. **1,392 records** have usable coordinates. A named historical period is available for **890 records**; only **80 records** have a start year. Records without a documented period or year should not be interpreted as belonging to a particular era.

The catalogue does not provide visitor counts or population figures. The visualizations therefore describe the catalogue, not tourism demand or population-adjusted heritage density. The five story regions are project-defined groupings, not official administrative regions.

Data files and provenance:

- `public/data/heritage.json` — application-ready heritage catalogue and summary.
- `public/data/heritage_sites.csv` — catalogue records in CSV format.
- `public/data/wilaya-regions.json` — story-region groupings and wilaya code crosswalk.
- `public/data/wilaya-boundaries.geojson` — wilaya boundary shapes.
- `public/data/unesco-sites.json` — matched records for Algeria's seven UNESCO World Heritage properties.
- `public/data/ATTRIBUTION.md` — source, licensing, and methodology notes for enriched datasets.

The wilaya boundaries are based on OpenStreetMap-derived data; see the attribution file for the source and ODbL 1.0 terms. UNESCO matches and region groupings also include their sources and matching/mapping notes.

## Run locally

Requirements: Node.js and npm.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (by default, `http://localhost:8443/`).

To create and preview a production build:

```bash
npm run build
npm run preview
```

## Publish this project on GitHub

GitHub repository: [syrineallali2-pixel/algerian-heritage-explorer](https://github.com/syrineallali2-pixel/algerian-heritage-explorer)

From PowerShell, open the project folder and run:

```powershell
cd "E:\Algerian Heritage Explorer"
git init -b main
git add .
git commit -m "Add Algerian Heritage Explorer"
git remote add origin https://github.com/syrineallali2-pixel/algerian-heritage-explorer.git
git push -u origin main
```

When Git asks you to sign in, complete the GitHub authentication prompt in your browser. Do not put a GitHub password or access token into the repository.

If Git reports that `origin` already exists, use `git remote -v` to inspect it instead of adding it again. If the GitHub repository already contains commits (for example, a README created on GitHub), synchronize those changes before pushing; do not force-push over them.

After the first push, publish later changes with:

```powershell
git add .
git commit -m "Describe your changes"
git push
```

## Publish online for free

The project is a Vite static site: the production build is written to `dist/`. A straightforward option is **Vercel**:

1. Push the project to the GitHub repository using the steps above.
2. Sign in to [Vercel](https://vercel.com/) and choose **Add New → Project**.
3. Import `syrineallali2-pixel/algerian-heritage-explorer`.
4. Confirm the build command is `npm run build` and the output directory is `dist`.
5. Select **Deploy**. Vercel will provide a public URL and can redeploy when you push updates to GitHub.

You can also deploy it with [Netlify](https://www.netlify.com/) by importing the same GitHub repository, setting the build command to `npm run build`, and the publish directory to `dist`.

Both platforms offer free plans for eligible personal projects; check the provider's current plan limits and terms before publishing. The app loads data from its `public/data` files, which Vite includes in the production output.

## Present the project in 6 slides

Keep the slides visual: use screenshots from the live project, short labels, and only the key facts. A simple presentation structure:

### Slide 1 — The question and the project

- **Title:** *Algerian Heritage Explorer*
- State the aim: explore where heritage records are located, how they are categorized, and which historical periods are documented.
- Add the dashboard screenshot from `public/readme_pic.png`.
- Include your name, course, and presentation date.

### Slide 2 — The data

- Show the headline figures: **2,456 records**, **69 wilayas**, **6 categories**, **1,392 geocoded records**.
- Briefly explain the catalogue sources; point to `public/data/ATTRIBUTION.md`.
- Be transparent: **890** records have a named period and **80** have a start year. Visitor and population data are not available.
- Visual idea: four large number cards plus a small “data limits” note.

### Slide 3 — How to read the visual story

- Introduce the guided experience: animated intro, regional journey, changing map views, category comparison, hierarchy, and period exploration.
- Explain that the five story regions are project-defined visual groupings, not official regions.
- Visual idea: a short sequence of screenshots or a simple journey diagram.

### Slide 4 — What the charts and map reveal

- Demonstrate the category and wilaya comparisons alongside the interactive map.
- Show how the wilaya, category, and period filters affect the displayed records.
- Explain that mapped points represent only records with valid coordinates.
- Use one real example from the dashboard, and describe it as a finding about the catalogue rather than all heritage sites in Algeria.

### Slide 5 — Interacting with the project

- Demonstrate searching for a site, selecting a map point, and opening its details.
- Show one hierarchy drill-down and one period or regional view.
- Describe the interaction: what the user clicks, what changes, and what question that helps answer.

### Slide 6 — Conclusion and next steps

- Summarize the project's value: a visual, navigable view of a large heritage catalogue.
- Repeat the key limitation: catalogue coverage, coordinates, and historical dates are incomplete; no visitor or population measures are included.
- Suggest next steps: improve coordinate and date coverage, review name/code matches, and add verified visitor data if a reliable source becomes available.
- End with the live project URL and GitHub repository link.

## Ask Algeria chatbot

The floating Ask Algeria assistant uses Gemini 3.6 Flash with minimal thinking by default, then tries one configurable fallback only when the primary model is unavailable. Ordinary heritage questions do not start Google Search; live grounding is reserved for current or changing facts. Quota errors are returned without cycling through more models. The API key stays on the Node server. Conversation history remains in the current browser tab and a limited recent excerpt is sent for follow-ups. Local heritage records connect answers to site photos, wilaya filters, and the atlas's five project-defined story regions. Image searches run separately from text generation.

Run locally by setting `GEMINI_API_KEY` in the root `.env` file and starting Vite with `pnpm dev` (or `npm run dev`). The primary model can be changed with `GEMINI_MODEL`; `GEMINI_FALLBACK_MODEL` sets the single fallback. Defaults are:

```dotenv
GEMINI_MODEL=gemini-3.6-flash
GEMINI_FALLBACK_MODEL=gemini-3.8-flash
```

For production, run `npm run build` followed by `npm start`. Deploy with Node 22, use `npm run build` as the build command and `npm start` as the start command, and set the API key and optional model variables in the hosting provider's secret environment variables. Server logs include request timings and selected model without prompts or private conversation data. In development, the browser console reports displayed-token and image-search timings. Gemini usage and Google Search grounding follow the Google AI Studio project's quota and billing settings.
