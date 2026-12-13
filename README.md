# diet-coach

**Live: https://diet-coach-kr.vercel.app**

A browser-only diet log in Korean: weight, meals, workouts, a 16:8 fasting timer and a plan line.
No login, no server. Records stay in your browser (`localStorage`); export them to a JSON file to back up or move.

- Try it with example data: the start screen's "예시 데이터로 둘러보기".
- Photo and text reading is optional and uses **your own Anthropic API key**, stored only in this browser and sent only to `api.anthropic.com`. Use a key with a spending limit. Each read shows its cost (Claude Sonnet 5.5).

## Files
`public/` is the whole site (static, no build). `rules-check.mjs` checks the rules in `public/rules.js`: `node rules-check.mjs`.

`public/vendor/anthropic-sdk.js` is `@anthropic-ai/sdk@1.20.0` bundled once with esbuild (`--format=iife --platform=browser`), so the page loads no script from a CDN.
SHA-256: `a8afa25280624e4ca5d7c4e946b767004aa1b1594f19e6d9e04650733e36be59`
