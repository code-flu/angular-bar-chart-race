https://github.com/code-flu/angular-bar-char-race/assets/104217888/6f1c44d0-6412-4438-9571-8dcfe9d48ca8

# Angular Bar Chart Race
Angular application that implements a bar chart race using the D3.js library. The bar chart race is a dynamic visualization that displays the change in rankings of a set of categories over time through animated bars.

## Build a race in the browser

The currency sample opens automatically. Select **Upload CSV** to use your own file, or paste spreadsheet cells or enter rows in the data table. Match your columns, review the rows, and select **Apply data**. File contents are read in the browser. The data controls also accept legacy JSON arrays.

Use a header row with `date`, `name`, and `value`. You can also add `code` for short labels and `start_image` and `end_image` for optional HTTPS image URLs or bundled image filenames. The original `image` column also works for start images. Dates can be written as a four-digit year, `YYYY-MM`, or `YYYY-MM-DD`. Use one row per category and date. A missing category value on a date is treated as zero during animation.

```csv
date,name,value
2022,North,45
2022,South,37
2023,North,52
2023,South,61
```

Use **Chart settings** to change the title, date range, bar count, and appearance. Under **Category colors and images**, you can choose or remove either image for a category. Chart images are cropped to squares that match the bar height. The preview has play, pause, restart, speed, and timeline controls.

## How to run on local machine

Use Node.js 22.x (22.22.3 or later), 24.x (24.15.0 or later), or 26.x.

1. Clone the repository: `git clone https://github.com/code-flu/angular-bar-chart-race.git`
2. Navigate to the project directory: `cd angular-bar-chart-race`
3. Install project dependencies with `npm ci`.
4. Run `npm start` and open [http://localhost:4200](http://localhost:4200).

> [LIVE DEMO](https://stackblitz.com/edit/angular-bar-chart-race?file=src%2Fmain.ts)

## Deploy to GitHub Pages

In the repository's **Settings → Pages**, set the source to **GitHub Actions**. The included workflow builds and deploys the app on pushes to `main` and can also be run manually. It uses the base path reported by GitHub Pages so the sample CSV and images resolve under the published URL.

#### Watch the YouTube videos created using this repository
- [Most Nuclear Weapons Countries (1945-2022)
](https://youtu.be/-udMpfZG_QU)
- [Top Causes of Global Deaths (1990-2019)](https://youtu.be/IFSfC_jDk9k)

### Reference
https://observablehq.com/@d3/bar-chart-race-explained
