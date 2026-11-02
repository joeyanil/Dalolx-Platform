# Portfolio cover images

One image per project, named after the project's slug (e.g. `acme-portal.webp`), then registered in
`src/content/portfolio-images.ts`.

- Format: WebP. **1600 × 1200 px** (4:3). Under **200 KB**.
- Keep the focal point in the centre — cards crop slightly on phones.
- Style: match the Dalolx look — near-black background (#0B0A09 – #121110), warm gold accents (#D4A356 / #B8863A), ivory text (#F3F1EC). No text baked into the image.

## Prompt template (for an image generator)

> Abstract cover art for a software project: **[one sentence about what the project does]**.
> Dark near-black background, soft flowing gold light ribbons, subtle depth, minimal geometric
> interface shapes suggesting **[dashboard / mobile app / website / secure system]**, premium and calm,
> no readable text, no logos, no people, 4:3 landscape.

If the image is generated artwork (not a real screenshot), mark it `illustrative: true` so the site labels it honestly.
