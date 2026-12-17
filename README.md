<div align="center">
 
# Spelhyllan
 
Find the right board game for your next game night with friends.
 
**[Visit Spelhyllan](https://boardgame-catalog.netlify.app/)**
 
[![CI][ci-badge]][ci-url]
[![GitHub stars][stars-badge]][stars-url]
[![Forks][forks-badge]][forks-url]
[![Open issues][issues-badge]][issues-url]
[![Contributors][contributors-badge]][contributors-url]
 
[Getting started](#getting-started) · [Report a bug][bug-url] · [Suggest a feature][issues-url]
 
</div>
 
<div align="center">

## Contents

<table>
<tr>
<td>

- [About the project](#about-the-project)
- [Getting started](#getting-started)
- [Usage](#usage)
  - [Browse the catalog](#browse-the-catalog)
  - [Pick for me](#pick-for-me)
  - [Your own collection](#your-own-collection)
  - [Print catalog](#print-catalog)
  - [Enable the BoardGameGeek features](#enable-the-boardgamegeek-features)
  - [Enable the AI chat](#enable-the-ai-chat)
- [Maintaining the catalog](#maintaining-the-catalog)
  - [Import game data from Google Sheets](#import-game-data-from-google-sheets)
  - [Connect your own data source in a fork](#connect-your-own-data-source-in-a-fork)
  - [Add your own game artwork](#add-your-own-game-artwork)
- [Development and deployment](#development-and-deployment)
- [Reuse, design, and image credits](#reuse-design-and-image-credits)
- [Acknowledgments](#acknowledgments)

</td>
</tr>
</table>

</div>
 
## About the project
 
Spelhyllan shows games in the collection and upcoming games. Each game has a
detail view with a description, game information, and a gallery. Visitors can
also import their own collection from BoardGameGeek, get help choosing a game,
and print the catalog as a PDF. The interface is available in English (the
default for new visitors), Swedish, Spanish, German, and French.
 
![The Spelhyllan catalog with search, filters, and the detail panel for The Castles of Burgundy open](docs/images/spelhyllan-katalog.webp)
 
### Built with
 
[![React][react-badge]](https://react.dev/)
[![TypeScript][typescript-badge]](https://www.typescriptlang.org/)
[![Vite][vite-badge]](https://vite.dev/)
[![Netlify][netlify-badge]](https://www.netlify.com/)
 
The app uses CSS Modules and local JSON files for game data and translations.
Netlify Functions fetch data from the
[BoardGameGeek XML API2](https://boardgamegeek.com/wiki/page/BGG_XML_API2) and
call [Groq](https://groq.com/) for the optional AI chat.
 
### Why local files?
 
I keep the game data and translations in JSON files in the repository. The
collection changes infrequently, so editing the files and redeploying is enough
for my needs. Static hosting lets me run the catalog without the cost and
maintenance of an always-on server or database service.
 
## Getting started
 
### Prerequisites
 
Install Git and Node.js 22.13.0 or later in the 22.x series, or Node.js 24 or
later. GitHub Actions and Netlify use Node.js 22.23.4.
 
### Installation
 
```bash
git clone https://github.com/Willi0t/board-game-catalog.git
cd board-game-catalog
npm ci
npm run dev
```
 
Open the address printed by Vite in your terminal. These commands start the
catalog, the game picker, and the print catalog with local data. To use the
BoardGameGeek features or the AI chat, see
[Enable the BoardGameGeek features](#enable-the-boardgamegeek-features) and
[Enable the AI chat](#enable-the-ai-chat).
 
## Usage
 
### Browse the catalog
 
- **Search, sort, and filter** by game type, mechanics, player count, and more.
- **Open a game** to see its description, gallery, and any expansions. You can
  switch languages while the detail view is open.
- **Save favorites** for quick access. They are stored in your current browser.
 
### Pick for me
 
**Pick for me** helps you choose a game in one of three ways:
 
- **Simple** (recommended): choose the player count, how complex the game may
  be, and the type of game. Only owned games are suggested.
- **Advanced**: also choose player interaction and mechanics, and include
  upcoming games.
- **AI**: describe what you feel like playing and get suggestions from a
  password-protected chat. See [Enable the AI chat](#enable-the-ai-chat).
 
The matching games are shown in the catalog. If nothing matches, the picker
suggests which choice to change.
 
### Your own collection
 
Choose **Add your own collection** in the sidebar to browse a collection other
than the default one.
 
- **Import from BoardGameGeek:** enter a BGG username to import the games that
  user marks as owned. The collection must be public on BGG. Every imported
  game counts as owned.
- **Choose games manually:** select games from the catalog.
 
When an imported game is also in the catalog, Spelhyllan's own data, images,
and colors are used first. Select **Use only BoardGameGeek data** to use BGG
for those games too. Games that are only on BGG get their type, mechanics,
best player count, and background colors from their BGG data and cover.
 
Collections are saved in your current browser. In the sidebar, you can
**Edit collection**, **Share collection** with a link, and **Reset to default**
to return to the default collection. Your saved collections stay in the
collection selector. Someone who opens a shared link sees current BGG data
for the same games and can **Save your own copy**.
 
> **About BGG images:** BoardGameGeek provides one cover per game in varying
> sizes and formats, and no wide banner. Spelhyllan crops the cover to fit the
> banner and shows it on a frosted backdrop. This works, but the result rarely
> looks as good as artwork made for the app's formats. For the best-looking
> catalog, fork the project and
> [add your own game artwork](#add-your-own-game-artwork).
 
### Print catalog
 
Choose **Print catalog** in the sidebar to create an A4 catalog of the
current collection, to print or save as a PDF. It contains a front cover, a game
index, statistics (ratings, complexity, player counts, and the most common
designers, artists, and publishers), one page per game, and a back cover.
 
1. **Choose games** opens a list of the collection's games. All games are
   selected by default. Clear the games you want to leave out. Your choice is
   saved for each collection.
2. **Fill from BGG** (optional) looks up information that is missing from the
   catalog, such as the publication year, designers, artists, and BGG rating.
   Your own data is never overwritten. BGG limits traffic, so this takes about
   a second per game. You can cancel and resume the lookup.
3. **Customize cover** (optional) opens an editor with a live preview:
   - **Front:** change the title and subtitle, and choose the game in each of
     the 14 hexagons. For each game, choose its banner or its cover.
   - **Back:** change the heading and text, the name line, and the QR code. The
     QR code links to `https://boardgame-catalog.netlify.app` by default and can
     point to any web address, or be turned off.
   - The back cover shows the four games in the front's bottom row.
   - **Reset to default** restores the default cover.
4. **Preview** shows the full catalog, and **Print / save PDF** opens your
   browser's print dialog. Choose **Save as PDF** there to save a file.
 
The default collection and manually created collections use a finished cover
until you customize it. Collections imported from BGG use a cover generated
from their own games, with the BGG username on the back.
 
### Enable the BoardGameGeek features
 
Importing a BGG collection and **Fill from BGG** need a registered application
on BoardGameGeek. Register it and create a token at
[boardgamegeek.com/applications](https://boardgamegeek.com/applications).
Use a separate token for local development and for production.
 
| Variable        | Value                                                                           |
| --------------- | ------------------------------------------------------------------------------- |
| `BGG_API_TOKEN` | Token for your registered BGG application. Keep it secret.                      |
| `BGG_BADGE_URL` | HTTPS address of the official "Powered by BGG" logo, which BGG's terms require. |
 
For local development, add the variables to `.env.local` and run `npm run dev`.
For production, add them in Netlify (see
[Development and deployment](#development-and-deployment)). The token is only
used on the server. BGG's
[XML API terms](https://boardgamegeek.com/wiki/page/XML_API_Terms_of_Use)
allow non-commercial use only, and forbid using the data to train AI models.
 
A confirmed `bggId` in `src/games.json` links a catalog game to its BGG entry.
Different editions of a game have different BGG IDs, so make sure the ID
matches the edition you own.
 
### Enable the AI chat
 
Create a local `.env` file with the variables below, then start the app with
`npx netlify-cli dev`.
 
| Variable                     | Value                                                        |
| ---------------------------- | ------------------------------------------------------------ |
| `GROQ_API_KEY`               | API key from [GroqCloud](https://console.groq.com/keys).     |
| `GAME_PICKER_PASSWORD_HASH`  | Salted scrypt hash of the chat password.                     |
| `GAME_PICKER_SESSION_SECRET` | Separate random value generated with `openssl rand -hex 32`. |
 
Generate the password hash in Bash and save the result as
`GAME_PICKER_PASSWORD_HASH`.
 
```bash
read -rsp 'Chat password: ' picker_password; printf '\n'
printf '%s' "$picker_password" | node -e 'const { randomBytes, scryptSync } = require("node:crypto"); const salt = randomBytes(16); const hash = scryptSync(require("node:fs").readFileSync(0), salt, 32, { N: 65536, r: 8, p: 1, maxmem: 96 * 1024 * 1024 }); console.log(salt.toString("hex") + ":" + hash.toString("hex"));'
unset picker_password
```
 
## Maintaining the catalog
 
| Content                                                | Location                                             |
| ------------------------------------------------------ | ---------------------------------------------------- |
| Game data and English source descriptions              | [`src/games.json`](src/games.json)                   |
| Swedish, Spanish, German, and French game descriptions | `src/data/descriptions/`, one JSON file per language |
| Interface translations                                 | `src/i18n/`                                          |
| Tag translations                                       | `src/i18n/tags/`                                     |
| Game images and placeholder illustrations              | [Image guide](public/images/README.md)               |
| Print catalog cover                                    | `public/images/ui/catalog-cover/`                    |
 
Use each game's existing `id` as the key in the language files and as the
folder name for images under `public/images/games/`. When a translation is
missing, the app uses the source description. If you replace a cover, run
`npm run covers:generate` to update its image variants. To preview theme
colors, run `node scripts/cover-theme.mjs <game-id>`. Add `--write` to save them.
 
### Import game data from Google Sheets
 
1. Map Sheet values by header into the normalized `catalog-data.json` format
   shown in `tests/fixtures/catalog-source.json`. Read `BGG-betyg` and
   `Svårighetsgrad` as numbers, with empty or TBA values mapped to null.
   Keep expansions on their source row and preserve English paragraph breaks.
   Omit the Notes column (`Notes` or `Notering`).
2. Review the source rows and titles in
   [`scripts/catalog-matches.json`](scripts/catalog-matches.json). Keep
   existing game IDs and enter the title and edition separately.
3. Run `node scripts/import-catalog.mjs`. The import updates catalog metadata
   and preserves local descriptions, images, and colors.
4. Run the project checks below. When an upcoming game joins the collection,
   update the source spreadsheet so the next import preserves its new status.
 
### Connect your own data source in a fork
 
The game views use the same data structure regardless of where the content is
stored. In a fork, start by changing how the catalog loads its data.
 
- **BoardGameGeek:** Visitors can already import a public BGG collection in the
  app. To make your BGG collection the default, look up your games' BGG IDs,
  add them to `src/games.json` as `bggId`, and add your own descriptions and
  artwork. The app fills in missing details from BGG.
- **Google Sheets:** Use the import process above. To automate it, fetch rows
  through the Sheets API, map them to the import format, and run
  `scripts/import-catalog.mjs` before building. The catalog can still be hosted
  statically. Store credentials for a private spreadsheet in the build
  environment.
- **Database:** Give each game a stable `id` and create an API that reads game
  records and returns JSON matching the [`Game`](src/types/game.ts) type.
  Adapt [`src/data/games.ts`](src/data/games.ts) and its callers to load the
  catalog from the API, with loading and error states. Store database
  credentials in the API's environment.
 
Keep game IDs stable so that favorites, images, and translations still point
to the right games. If you enable the AI chat, configure the Netlify Function
to read the same catalog. It currently reads `src/games.json`.
 
### Add your own game artwork
 
Each game can have its own cover (the image in the catalog grid) and banner
(the wide image at the top of the detail view and in the print catalog). I
created most of mine with ChatGPT's image generation, using the original game
cover as a visual reference. The goal is to keep the game's visual identity
while adapting the artwork to the app's formats.
 
#### Image specifications
 
| Asset  | Resolution     | Aspect ratio | Field in `games.json` | Used in                        |
| ------ | -------------- | ------------ | --------------------- | ------------------------------ |
| Cover  | 1122 × 1402 px | 4:5          | `cover`               | Catalog grid and collection    |
| Banner | 1942 × 809 px  | 12:5 (2.4:1) | `hero`                | Game details and print catalog |
 
#### 1. Generate a banner
 
Upload the original board game cover to ChatGPT and use the following prompt.
 
```text
Create a wide panoramic banner based on the attached board game cover.
 
Requirements:
- Aspect ratio of 2.4:1, targeting 1942 × 809 pixels.
- Preserve the original artwork, illustration style, colours,
  atmosphere and visual identity of the board game.
- Extend the existing artwork horizontally to naturally fill
  the wider composition using outpainting.
- Preserve the proportions of all characters, objects and scenery.
- Retain the original game logo and typography.
- Position the logo in the left third of the image, ensuring
  good readability and sufficient breathing room.
- Place the main visual elements towards the centre and right.
- Remove publisher logos, age recommendations, player counts,
  awards, barcodes and other packaging information.
- Create a clean, immersive, edge-to-edge illustration.
- Avoid stretching, distortion, unnecessary borders and empty space.
- Do not introduce unrelated characters or visual elements.
 
The final result should look like an official promotional banner
created specifically for the board game.
 
Output a flat, high-resolution image without mockups, physical
game boxes, shadows or surrounding backgrounds.
```
 
#### 2. Generate a cover
 
Upload the original board game cover and use the following prompt.
 
```text
Create a vertical digital cover based on the attached board game artwork.
 
Requirements:
- Aspect ratio of 4:5, targeting 1122 × 1402 pixels.
- Preserve the original artwork, composition, illustration style,
  colours and visual identity as closely as possible.
- Retain the original game logo and typography.
- Ensure the title remains clearly readable at smaller sizes.
- Extend the artwork naturally where necessary to fill the canvas.
- Preserve the proportions of all characters and objects.
- Remove publisher logos, age recommendations, player counts,
  awards, barcodes and unnecessary packaging information.
- Keep the main subject visually balanced within the composition.
- Use the entire canvas without borders or empty space.
- Avoid excessive cropping and distortion.
 
The final image should look like a premium digital game cover
suitable for a modern board game library.
 
Output a flat, high-resolution image without mockups, physical
game boxes, shadows or surrounding backgrounds.
```
 
#### 3. Keep the artwork consistent
 
For more consistent results, upload an existing banner or cover from the
project alongside the original board game cover, and add this to your prompt:
 
```text
Use the additional reference image as a guide for layout,
composition, logo placement and overall presentation.
 
Preserve the unique artistic style of the original board game
while matching the visual consistency of the reference image.
```
 
#### 4. Add the images to the catalog
 
AI-generated images often need resizing or cropping to match the exact
dimensions. Store the finished images in the game's folder, named with a
consistent prefix for that game:
 
```text
public/images/games/<game-id>/
├── <prefix>-thumb.png     cover, 1122 × 1402 px
├── <prefix>-banner.webp   banner, 1942 × 809 px
└── gallery/               optional gallery images
```
 
Then update the game in `src/games.json` and generate the image variants:
 
1. Set `cover` and `hero` to the new files, for example
   `/images/games/spirit-island/spiritIsland-thumb.png`. Describe what each
   image shows in `coverAlt` and `heroAlt`.
2. Run `npm run covers:generate -- <game-id>` to create the responsive cover
   variants. Commit the original, the generated WebP files, and the updated
   `coverVariants`.
3. Run `node scripts/cover-theme.mjs <game-id> --write` to update the game's
   background colors from the new cover.
 
See the [image guide](public/images/README.md) for galleries, video banners,
and placeholder illustrations.
 
#### 5. Quality checklist
 
Before adding new artwork, verify that:
 
- [ ] The image has the correct dimensions and aspect ratio.
- [ ] The game title is spelled correctly.
- [ ] The original logo and typography are preserved.
- [ ] Characters and objects have natural proportions.
- [ ] No unwanted packaging information is visible.
- [ ] The artwork fills the entire canvas.
- [ ] The cover remains readable at mobile sizes.
- [ ] The banner works in both the app and the print catalog.
- [ ] `npm run covers:check` passes.
 
Images generated from a game's cover are still based on the publisher's
artwork. See [Game images and artwork](#game-images-and-artwork) before you
publish them.
 
## Development and deployment
 
```bash
npm run format:check
npm run lint
node --test tests/*.test.mjs
npm run build
```
 
Use `npm run format` to format files. The build runs type checks and verifies
cover variants before Vite writes the output to `dist/`. Use `npm run preview`
to preview the production build. The preview does not run Netlify Functions,
so to test the BGG features or the AI chat with a production build, run
`npx netlify-cli serve`.
 
[GitHub Actions](.github/workflows/ci.yml) runs formatting, linting, and the
build on pushes to all branches and on pull requests targeting `main`.
[`netlify.toml`](netlify.toml) sets `npm run build` as the build command and
`dist/` as the publish directory, and bundles the functions with esbuild.
 
To enable the BGG features and the AI chat in production, add their
environment variables in Netlify under **Site configuration → Environment
variables**. Mark tokens, keys, and secrets as secret values, give them a value
for both Production and Deploy Previews, and redeploy. Netlify only applies new
variables to new deploys.
 
## Reuse, design, and image credits
 
### Source code
 
You may use and adapt my original source code to build your own catalog,
including for commercial projects. Keep this notice and any applicable
license notices when you redistribute the code. Third-party dependencies
and materials remain subject to their own terms. Data from BoardGameGeek
is subject to BGG's terms, which allow non-commercial use only.
 
### Spelhyllan’s visual design
 
I designed Spelhyllan as a personal board game catalog. I reserve my rights
in its original visual design, custom graphics, logo, and branding. If you
publish or sell a project based on this code, give it its own name, branding,
and visual design. Ask for my written permission before reproducing
Spelhyllan’s distinctive look or using its name or logo.
 
### Game images and artwork
 
Game covers, publisher logos, promotional images, banners, and gallery
images include material sourced from BoardGameGeek, Kickstarter, Gamefound,
and publisher websites. Some images were generated or edited with AI,
sometimes using existing game artwork as a reference.
 
Third-party artwork, logos, and trademarks belong to their respective
rights holders. The permission to reuse my source code does not cover
those materials. If you publish your own catalog, use images you own or
have permission to use.
 
## Acknowledgments

- The print catalog and BGG collection import are inspired by Jordi Hoedt's
  [catalog creator on myBoardGameCollection](https://www.myboardgamecollection.com/create-catalog),
  which I used as a reference for my own catalog.
- Thanks to [BoardGameGeek](https://boardgamegeek.com/) for the
  [XML API2](https://boardgamegeek.com/wiki/page/BGG_XML_API2), which provides
  the metadata for imported collections and the print catalog.
- The README structure is inspired by
  [Best README Template](https://github.com/othneildrew/Best-README-Template).
 
[Back to top](#spelhyllan)
 
[ci-badge]: https://github.com/Willi0t/board-game-catalog/actions/workflows/ci.yml/badge.svg?branch=main
[ci-url]: https://github.com/Willi0t/board-game-catalog/actions/workflows/ci.yml
[stars-badge]: https://img.shields.io/github/stars/Willi0t/board-game-catalog?style=flat&logo=github
[stars-url]: https://github.com/Willi0t/board-game-catalog/stargazers
[forks-badge]: https://img.shields.io/github/forks/Willi0t/board-game-catalog?style=flat&logo=github
[forks-url]: https://github.com/Willi0t/board-game-catalog/forks
[issues-badge]: https://img.shields.io/github/issues/Willi0t/board-game-catalog?style=flat&logo=github
[issues-url]: https://github.com/Willi0t/board-game-catalog/issues
[bug-url]: https://github.com/Willi0t/board-game-catalog/issues/new
[contributors-badge]: https://img.shields.io/github/contributors/Willi0t/board-game-catalog?style=flat&logo=github
[contributors-url]: https://github.com/Willi0t/board-game-catalog/graphs/contributors
[react-badge]: https://img.shields.io/badge/React-20232A?style=flat&logo=react&logoColor=61DAFB
[typescript-badge]: https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white
[vite-badge]: https://img.shields.io/badge/Vite-646CFF?style=flat&logo=vite&logoColor=white
[netlify-badge]: https://img.shields.io/badge/Netlify-004D4D?style=flat&logo=netlify&logoColor=white
 
