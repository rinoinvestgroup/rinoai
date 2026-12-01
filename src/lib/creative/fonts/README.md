Fonts for the built-in creative renderer (Satori needs ttf/otf/woff, not woff2).

- Inter (Latin) - SIL Open Font License 1.1 - https://github.com/rsms/inter
- Playfair Display (Latin headlines) - SIL OFL 1.1 - https://github.com/clauseggers/Playfair
- Cairo (Arabic) - SIL OFL 1.1 - https://github.com/Gue3bara/Cairo

Downloaded from the Fontsource CDN (latin / arabic subsets).
Tested 2026-11-30: Noto Kufi/Naskh/Sans Arabic and Amiri crash Satori (unsupported GSUB lookup);
Cairo renders correctly through sharp/Pango, which is how Arabic text is drawn (see arabic.ts).
