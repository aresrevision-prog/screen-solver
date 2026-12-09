# Krillion Helper

A browser-based companion for the original Krillion rare-answer trivia game.

## Features
- Share your entire screen or a selected display from Chrome.
- Ask the assistant to read the current Krillion prompt.
- Get one recommended answer plus backup ideas, with a quick reason each fits.
- Auto mode watches for a new prompt and analyses it when the screen changes.
- Float the controls in a small always-on-top Picture-in-Picture window.
- General mode is available for non-Krillion questions.

## Run it
This is a static web app. Deploy the repository to Vercel or serve the root directory with any static web server.

1. Open the app in Chrome.
2. On first use, create a Gemini API key at https://aistudio.google.com/apikey.
3. Paste the key into the app. It is stored locally in this browser only.
4. Press **Share screen** and choose the entire screen.
5. Switch to Krillion. Turn on **Auto** to detect new prompts, or press **Solve screen** manually.
6. Use **Float on top** to keep the helper visible while playing.

## Important limitations
- Screen capture requires an explicit browser permission and a user action. A website cannot silently read another tab.
- The helper can suggest unusual answers, but it cannot see Krillion's private accepted-answer list or live rarity statistics. A suggestion is not guaranteed to be accepted or rare.
- Always check that an answer genuinely satisfies the full prompt before submitting it.
- Your Gemini API key is stored in this browser's local storage. Do not share your browser profile or API key.

## Deployment
The project is connected to Vercel through GitHub. Commits to the connected production branch trigger deployments automatically.
