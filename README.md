# Krillion Helper

A Chrome extension and optional browser companion for the Krillion rare-answer game.

## Recommended: Chrome extension (no screen sharing)

The extension runs directly on the Krillion tab, captures that tab, and sends the screenshot plus readable page text to Gemini. This avoids the website's separate screen-sharing workflow.

1. Download the repository ZIP: https://github.com/aresrevision-prog/screen-solver/archive/refs/heads/main.zip
2. Unzip it.
3. Open `chrome://extensions` in desktop Chrome.
4. Turn on **Developer mode**.
5. Choose **Load unpacked** and select the unzipped `screen-solver/extension` folder (the folder containing `manifest.json`).
6. Open or reload the Krillion tab.
7. Click the screen-solver extension icon. Paste your Gemini API key and press **Start**.
8. Choose **Krillion**, then press **Suggest answers**. The top answer (★, green) is the rarest pick and is typed straight into Krillion's answer box — just press Enter. The two below are backups, each with **Use** and **Copy** buttons.
9. Tick **Auto-read each new question** to have it solve and fill every new prompt by itself (one Gemini call per question).

The extension key is stored in Chrome extension storage, separately from the website's saved key.

## Optional: hosted web app

The hosted website is at https://screen-solver-eight.vercel.app.

1. Open it in desktop Chrome or Edge.
2. Paste your Gemini API key from https://aistudio.google.com/apikey.
3. Press **Share screen** and explicitly select the Krillion tab or display.
4. Check that the live preview shows the Krillion screen before asking for an answer.

The hosted app still uses browser screen sharing; the extension is the recommended route if the screen preview does not work reliably.

## Limitations

- The extension captures the currently visible tab when you press **Suggest answers**; keep Krillion as the active tab while using it.
- Gemini suggestions are estimates. The helper cannot access Krillion's private accepted-answer list or actual rarity scores, and cannot guarantee an answer will be accepted.
- Answers are designed to arrive within a 17-second request deadline, but Google's response time, network conditions, and quota can still prevent that.
- Never share your Gemini API key.
