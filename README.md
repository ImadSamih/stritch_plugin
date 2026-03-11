# ✦ AI Design Generator — Figma Plugin

Turn your text prompts into Figma designs instantly using Claude AI.

## Files
- `manifest.json` — Plugin configuration
- `code.js` — Plugin backend (runs in Figma sandbox)
- `ui.html` — Plugin UI (the panel you see)

## Installation

1. Open **Figma Desktop App**
2. Go to **Plugins → Development → Import plugin from manifest...**
3. Select the `manifest.json` file from this folder
4. The plugin will appear under **Plugins → Development → AI Design Generator**

## How to Use

1. Open the plugin from Plugins menu
2. Enter your **Anthropic API Key** (get one at console.anthropic.com)
3. Choose your **canvas size** (Desktop / Mobile / Tablet / Card)
4. Type your **design prompt**
5. Click **Generate Design** ✦

## Example Prompts

- "A modern SaaS landing page hero with headline and CTA button"
- "Mobile login screen with dark theme"
- "Pricing cards with 3 tiers: Free, Pro, Enterprise"
- "Dashboard header with navigation and user avatar"
- "Product card with image, title, price and buy button"

## Requirements

- Figma Desktop App (not web — plugins require desktop)
- Anthropic API Key (Claude Sonnet access)
- Internet connection
