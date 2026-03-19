// ============================================================
// AI Design Generator — Figma Plugin Backend
// ============================================================

var GEMINI_API_KEY = "API_HERE";
var GEMINI_MODEL = "gemini-2.5-flash";
var GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/" + GEMINI_MODEL + ":generateContent?key=" + GEMINI_API_KEY;

figma.showUI(__html__, { width: 420, height: 600, title: "AI Design Generator" });

figma.ui.onmessage = function (msg) {
  if (msg.type === "generate-prompt") {
    var prompt = msg.prompt;
    var width = msg.width;
    var height = msg.height;
    var image = msg.image;
    figma.ui.postMessage({ type: "status", step: 1, text: "Asking Gemini to design..." });
    callGemini(prompt, width, height, image)
      .then(function (designData) {
        figma.ui.postMessage({ type: "status", step: 2, text: "Building in Figma..." });
        return buildDesign(designData);
      })
      .then(function () { figma.ui.postMessage({ type: "success" }); })
      .catch(function (err) { figma.ui.postMessage({ type: "error", message: err.message || "Something went wrong." }); });
  }
  if (msg.type === "generate-code") {
    if (figma.currentPage.selection.length === 0) {
      figma.ui.postMessage({ type: "error", message: "Please select a frame on the canvas to export to code." });
      return;
    }

    var prompt = msg.prompt;
    var selectedNode = figma.currentPage.selection[0];

    figma.ui.postMessage({ type: "status", step: 1, text: "Reading Figma layers..." });

    var serializedDesign;
    try {
      serializedDesign = JSON.stringify(serializeNode(selectedNode));
    } catch (e) {
      figma.ui.postMessage({ type: "error", message: "Failed to read layers. Try a simpler frame." });
      return;
    }

    figma.ui.postMessage({ type: "status", step: 1, text: "Wait... Generating HTML/CSS/JS..." });

    callGeminiForCode(prompt, serializedDesign)
      .then(function (codeData) {
        figma.ui.postMessage({ type: "success-code", html: codeData.html, css: codeData.css, js: codeData.js });
      })
      .catch(function (err) { figma.ui.postMessage({ type: "error", message: err.message || "Something went wrong." }); });
  }
  if (msg.type === "cancel") { figma.closePlugin(); }
};

// ── Gemini API ────────────────────────────────────────────────
function callGeminiForCode(prompt, serializedDesign) {
  var systemPrompt = "You are an expert Frontend Developer. Return ONLY a raw JSON object containing HTML, CSS, and JS code. Do not use Markdown backticks. Format:\n" +
    "{ \"html\": \"<!DOCTYPE html>...\", \"css\": \"body { ... }\", \"js\": \"console.log...\" }\n" +
    "Use modern, clean HTML5 and standard CSS3 (or simple inline styles/classes if appropriate). " +
    "CRITICAL: The `html` string MUST include `<link rel=\"stylesheet\" href=\"style.css\">` in the `<head>` and `<script src=\"script.js\"></script>` before the closing `</body>` tag so the 3 files link properly.\n" +
    "The code should look stunning and perfectly responsive.";

  var userMsgText = "Requirements: " + (prompt || "Recreate the provided Figma design") + "\n\n" +
    "CRITICAL: The attached JSON represents the actual Figma layout layers (including children structure, typography, and colors). Your HTML and CSS MUST recreate this structure identically.\n\n" +
    "FIGMA DESIGN JSON:\n" + serializedDesign + "\n\n" +
    "Return the JSON object strictly formatted as requested.";

  var userParts = [{ text: userMsgText }];


  return fetch(GEMINI_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: userParts }],
      generationConfig: { maxOutputTokens: 32000, temperature: 0.7, responseMimeType: "application/json" }
    })
  }).then(function (response) {
    if (!response.ok) {
      return response.json().then(function (err) {
        throw new Error((err.error && err.error.message) ? err.error.message : ("Gemini Error " + response.status));
      });
    }
    return response.json();
  }).then(function (data) {
    if (data.error) throw new Error(data.error.message);
    if (!data.candidates || !data.candidates[0]) throw new Error("No response from Gemini.");
    var raw = data.candidates[0].content.parts[0].text.trim()
      .replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/gi, "").trim();
    try {
      return JSON.parse(raw);
    } catch (e) {
      console.error("JSON parse failed. Raw string:", raw);
      throw new Error("JSON code parse failed. Check console.");
    }
  });
}

function callGemini(prompt, canvasWidth, canvasHeight, imageBase64) {
  var systemPrompt = buildSystemPrompt(canvasWidth, canvasHeight, !!imageBase64);
  var userMsgText = "Design: " + (prompt || "Recreate the provided image pixel-perfectly") + "\nCanvas: " + canvasWidth + "x" + canvasHeight + "px\n\n" +
    "REQUIREMENTS:\n" +
    "- ABSOLUTELY NO EMOJI in any text fields. Use icon nodes for all visual symbols.\n" +
    "- Every card/frame MUST have children with real content (numbers, labels, icon nodes)\n" +
    "- Buttons: frame with colored rect child + icon node (optional) + centered text child\n" +
    (imageBase64 ?
      "ICON DETECTION (IMAGE MODE — CRITICAL):\n" +
      "- CAREFULLY SCAN the image for ANY small graphical symbol, logo mark, button icon, nav icon, arrow, social icon, UI icon, or decorative symbol.\n" +
      "- For EVERY icon/symbol you see — no matter how small — you MUST place an icon node in the JSON at the correct position.\n" +
      "- Map each visual symbol to the closest available ICON_NAME from the list. Examples:\n" +
      "  * Download arrow/arrow pointing down in a button → 'download'\n" +
      "  * Play triangle in a button → 'arrow-right' or 'video'\n" +
      "  * Logo mark / app icon in navbar → use 'zap' or 'rocket' or 'star' (pick closest shape)\n" +
      "  * Moon/sun toggle → 'moon' or 'sun'\n" +
      "  * Hamburger/menu lines → 'sort'\n" +
      "  * Social media bird/logo → 'globe'\n" +
      "  * App store icon → 'download'\n" +
      "  * Star rating → 'star'\n" +
      "  * Check mark → 'check-circle'\n" +
      "  * Number counter icon → pick the most semantically fitting icon\n" +
      "- DO NOT skip any icon. If you see a visual symbol in the image, ALWAYS add an icon node.\n" +
      "- Preserve EXACT positions, sizes, and colors of all icons from the image.\n" +
      "- CRITICAL: The attached image is the source of truth for layout, colors, text, and icons. Recreate everything pixel-perfectly.\n"
      : "- Pick a DISTINCT color palette — NOT always dark navy. Use purple, teal, warm, green or light palettes.\n" +
      "- KPI cards: colored rect background + icon node + big number text + label text + trend icon + trend text\n" +
      "- Real data: $48,291 / 1,284 users / +12.4% / 94.2%\n") +
    "- Return ONLY raw JSON. Make it stunning and professional.";

  var userParts = [{ text: userMsgText }];
  if (imageBase64) {
    var commaIndex = imageBase64.indexOf(",");
    var mimeType = "image/png";
    var base64Data = imageBase64;
    if (commaIndex !== -1) {
      var prefix = imageBase64.substring(0, commaIndex);
      var match = prefix.match(/data:([^;]+);/);
      if (match && match[1]) mimeType = match[1];
      base64Data = imageBase64.substring(commaIndex + 1);
    }
    userParts.push({
      inlineData: { mimeType: mimeType, data: base64Data }
    });
  }

  return fetch(GEMINI_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: userParts }],
      generationConfig: { maxOutputTokens: 32000, temperature: 0.85, responseMimeType: "application/json" }
    })
  }).then(function (response) {
    if (!response.ok) {
      return response.json().then(function (err) {
        var m = (err.error && err.error.message) ? err.error.message : ("Gemini Error " + response.status);
        throw new Error(m);
      });
    }
    return response.json();
  }).then(function (data) {
    if (data.error) throw new Error(data.error.message);
    if (!data.candidates || !data.candidates[0]) throw new Error("No response from Gemini.");
    var raw = data.candidates[0].content.parts[0].text.trim()
      .replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/gi, "").trim();
    var parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      console.error("JSON parse failed. Raw string:", raw);
      console.error("Error details:", e);
      throw new Error("JSON parse failed. Check console for raw output.");
    }
    parsed.width = canvasWidth;
    parsed.height = canvasHeight;
    // Safety: strip any emoji from all text fields recursively
    stripEmoji(parsed);
    return parsed;
  });
}

// Strip emoji from all text fields in the design JSON (safety net)
function stripEmoji(obj) {
  if (!obj || typeof obj !== "object") return;
  if (Array.isArray(obj)) {
    for (var i = 0; i < obj.length; i++) stripEmoji(obj[i]);
    return;
  }
  if (obj.text && typeof obj.text === "string") {
    // Remove emoji unicode ranges
    obj.text = obj.text.replace(/[\u{1F000}-\u{1FFFF}]|[\u{2600}-\u{27BF}]|[\u{1F300}-\u{1F9FF}]|[\u2702-\u27B0]|[\uE000-\uF8FF]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDE4F\uDE80-\uDEFF]|[\u2500-\u2BEF][\u20d0-\u20ff]?/gu, "").trim();
  }
  var keys = Object.keys(obj);
  for (var k = 0; k < keys.length; k++) {
    var val = obj[keys[k]];
    if (val && typeof val === "object") stripEmoji(val);
  }
}

function buildSystemPrompt(W, H, isImageMode) {
  return "You are a world-class UI/UX designer. Return ONLY a raw JSON object — no markdown, no backticks.\n\n" +

    "SCHEMA:\n" +
    "{ \"pageName\":\"str\", \"width\":n, \"height\":n, \"backgroundColor\":\"#hex\", \"components\":[...nodes] }\n\n" +

    "NODE TYPES:\n\n" +

    "FRAME (container with children — use for cards, buttons, navbars, sidebars):\n" +
    "{ \"type\":\"frame\", \"name\":\"str\", \"x\":n, \"y\":n, \"width\":n, \"height\":n, \"fill\":\"#hex\",\n" +
    "  \"cornerRadius\":n, \"opacity\":n, \"stroke\":\"#hex\", \"strokeWeight\":n,\n" +
    "  \"shadow\":{\"x\":0,\"y\":4,\"blur\":16,\"spread\":0,\"opacity\":0.10},\n" +
    "  \"children\":[...nodes with x/y RELATIVE to this frame's top-left] }\n\n" +

    "RECTANGLE (flat shape, no children):\n" +
    "{ \"type\":\"rectangle\", \"name\":\"str\", \"x\":n, \"y\":n, \"width\":n, \"height\":n,\n" +
    "  \"fill\":\"#hex\", \"cornerRadius\":n, \"opacity\":n }\n\n" +

    "TEXT:\n" +
    "{ \"type\":\"text\", \"name\":\"str\", \"x\":n, \"y\":n, \"width\":n, \"height\":n,\n" +
    "  \"text\":\"str\", \"fontSize\":n, \"fontFamily\":\"Inter\", \"fontStyle\":\"Regular|Medium|SemiBold|Bold\",\n" +
    "  \"color\":\"#hex\", \"textAlign\":\"left|center|right\", \"lineHeight\":n }\n\n" +

    "ICON (clean SVG vector icon — ALWAYS use this instead of emoji or text symbols):\n" +
    "{ \"type\":\"icon\", \"name\":\"str\", \"x\":n, \"y\":n, \"width\":n, \"height\":n,\n" +
    "  \"color\":\"#hex\", \"icon\":\"ICON_NAME\" }\n\n" +
    "Available ICON_NAME values (pick the most fitting):\n" +
    "  home, dashboard, chart-bar, chart-line, pie-chart, trending-up, trending-down,\n" +
    "  users, user, user-circle, user-plus, team,\n" +
    "  settings, gear, sliders, toggle,\n" +
    "  bell, notification, alert-triangle, info, check-circle, x-circle, check, close,\n" +
    "  search, filter, sort, refresh, menu,\n" +
    "  mail, inbox, send, message,\n" +
    "  calendar, clock, schedule,\n" +
    "  folder, file, document, upload, download,\n" +
    "  star, heart, bookmark, flag, award,\n" +
    "  lock, shield, key, eye,\n" +
    "  plus, minus, edit, trash, copy, link, external-link, share,\n" +
    "  arrow-up, arrow-down, arrow-left, arrow-right, chevron-right, chevron-down,\n" +
    "  globe, map, location,\n" +
    "  package, box, layers, grid,\n" +
    "  dollar, credit-card, wallet, receipt,\n" +
    "  zap, fire, rocket, target, trophy, activity, feather,\n" +
    "  cpu, server, database, code, terminal,\n" +
    "  image, camera, video, mic,\n" +
    "  play, play-circle, smartphone,\n" +
    "  twitter, github, linkedin,\n" +
    "  sun, moon, wifi, battery, cloud,\n" +
    "  dumbbell, weight, fitness, barbell\n\n" +

    "ELLIPSE:\n" +
    "{ \"type\":\"ellipse\", \"name\":\"str\", \"x\":n, \"y\":n, \"width\":n, \"height\":n, \"fill\":\"#hex\", \"opacity\":n }\n\n" +

    "LINE:\n" +
    "{ \"type\":\"line\", \"x\":n, \"y\":n, \"width\":n, \"stroke\":\"#hex\", \"strokeWeight\":n }\n\n" +

    "═══ CRITICAL RULES ═══\n\n" +

    "RULE 0 — ABSOLUTELY NO EMOJI EVER. NEVER put emoji characters (🏠💰📊✨🔔 etc.) in any \"text\" field.\n" +
    "         Use the ICON node type instead. Using emoji = catastrophic failure.\n\n" +

    "RULE 1 — CHILDREN ARE RELATIVE TO PARENT FRAME. x=20,y=20 inside a card means 20px from card's edge.\n\n" +

    "RULE 2 — USE FRAME (not rectangle) for ANY element that has children.\n\n" +

    "RULE 3 — ICON USAGE. Every card, nav item, button, and UI element must use proper icon nodes.\n" +
    "   Example NAVBAR with logo icon and dark mode toggle:\n" +
    "   {\"type\":\"frame\",\"x\":0,\"y\":0,\"width\":1440,\"height\":64,\"fill\":\"#FFFFFF\",\n" +
    "    \"children\":[\n" +
    "      {\"type\":\"icon\",\"x\":32,\"y\":20,\"width\":24,\"height\":24,\"color\":\"#2563EB\",\"icon\":\"zap\"},\n" +
    "      {\"type\":\"text\",\"x\":62,\"y\":20,\"width\":120,\"height\":24,\"text\":\"RawPower\",\"fontSize\":18,\"fontStyle\":\"Bold\",\"color\":\"#111827\"},\n" +
    "      {\"type\":\"icon\",\"x\":1280,\"y\":20,\"width\":20,\"height\":20,\"color\":\"#6B7280\",\"icon\":\"moon\"},\n" +
    "      {\"type\":\"text\",\"x\":1310,\"y\":20,\"width\":80,\"height\":24,\"text\":\"Features\",\"fontSize\":14,\"color\":\"#374151\"}\n" +
    "    ]}\n\n" +
    "   Example BUTTON with icon:\n" +
    "   {\"type\":\"frame\",\"x\":460,\"y\":400,\"width\":180,\"height\":48,\"fill\":\"#2563EB\",\"cornerRadius\":8,\n" +
    "    \"children\":[\n" +
    "      {\"type\":\"icon\",\"x\":24,\"y\":12,\"width\":24,\"height\":24,\"color\":\"#FFFFFF\",\"icon\":\"download\"},\n" +
    "      {\"type\":\"text\",\"x\":56,\"y\":14,\"width\":100,\"height\":20,\"text\":\"Download Now\",\"fontSize\":14,\"fontStyle\":\"SemiBold\",\"color\":\"#FFFFFF\"}\n" +
    "    ]}\n\n" +
    "   {\"type\":\"frame\",\"x\":260,\"y\":90,\"width\":220,\"height\":130,\"fill\":\"#1E1A3E\",\"cornerRadius\":12,\n" +
    "    \"shadow\":{\"y\":6,\"blur\":20,\"opacity\":0.15},\n" +
    "    \"children\":[\n" +
    "      {\"type\":\"rectangle\",\"x\":20,\"y\":20,\"width\":40,\"height\":40,\"fill\":\"#3D2080\",\"cornerRadius\":10},\n" +
    "      {\"type\":\"icon\",\"x\":28,\"y\":28,\"width\":24,\"height\":24,\"color\":\"#A78BFA\",\"icon\":\"dollar\"},\n" +
    "      {\"type\":\"text\",\"x\":20,\"y\":72,\"width\":180,\"height\":36,\"text\":\"$48,291\",\"fontSize\":26,\"fontStyle\":\"Bold\",\"color\":\"#FFFFFF\"},\n" +
    "      {\"type\":\"text\",\"x\":20,\"y\":108,\"width\":130,\"height\":18,\"text\":\"Total Revenue\",\"fontSize\":12,\"color\":\"#94A3B8\"},\n" +
    "      {\"type\":\"icon\",\"x\":168,\"y\":108,\"width\":14,\"height\":14,\"color\":\"#22C55E\",\"icon\":\"trending-up\"},\n" +
    "      {\"type\":\"text\",\"x\":140,\"y\":108,\"width\":60,\"height\":18,\"text\":\"+12.4%\",\"fontSize\":11,\"color\":\"#22C55E\",\"textAlign\":\"right\"}\n" +
    "    ]}\n\n" +

    "RULE 4 — TEXT MUST BE CLEAN STRINGS. No special characters, no symbols, no arrows (→ ← ↑), no Unicode.\n" +
    "         Use icon nodes for visual symbols.\n\n" +

    "RULE 5 — COLOR PALETTES — choose ONE that best fits the request:\n" +
    "   DARK PURPLE (creative/AI): bg=#0D0D1A, sidebar=#13132A, card=#1A1A35, accent=#8B5CF6, text=#E2E8F0, muted=#64748B\n" +
    "   DARK TEAL (tech/SaaS):     bg=#061018, sidebar=#0A1A28, card=#0F2035, accent=#0EA5E9, text=#E2E8F0, muted=#475569\n" +
    "   DARK GREEN (finance):      bg=#071210, sidebar=#0A1F1A, card=#0F2820, accent=#10B981, text=#E2E8F0, muted=#475569\n" +
    "   WARM DARK (marketing):     bg=#120A04, sidebar=#1E100A, card=#28160C, accent=#F97316, text=#FEF3C7, muted=#92400E\n" +
    "   LIGHT CLEAN (enterprise):  bg=#F1F5F9, sidebar=#FFFFFF, card=#FFFFFF, accent=#6366F1, text=#1E293B, muted=#64748B\n" +
    "   LIGHT VIOLET (modern):     bg=#F5F3FF, sidebar=#EDE9FE, card=#FFFFFF, accent=#7C3AED, text=#1E1B4B, muted=#6B7280\n" +
    "   DARK ROSE (bold/startup):  bg=#0F0408, sidebar=#1A0810, card=#220D14, accent=#F43F5E, text=#FFE4E6, muted=#881337\n\n" +

    (isImageMode ?
      "RULE 6 — IMAGE RECREATION:\n" +
      "   Extract EVERYTHING from the provided image — layout, dimensions, positions, colors, text, and ICONS.\n" +
      "   ICON SCANNING: Before writing any JSON, scan the image top-to-bottom and list every visible icon/symbol:\n" +
      "     - Navbar logo mark → icon node (use rocket, zap, star or closest shape)\n" +
      "     - Button icons (download arrow, play button, etc.) → icon node inside button frame\n" +
      "     - Nav/menu icons → icon node next to each nav label\n" +
      "     - Dark/light mode toggle → moon or sun icon node\n" +
      "     - Any small graphical symbol → icon node at exact position\n" +
      "   MANDATORY: Every icon you see in the image MUST appear as an icon node in the JSON.\n\n" :
      "RULE 6 — LAYOUT (no overlapping):\n" +
      "   Sidebar: x=0, y=0, w=240, h=" + H + "\n" +
      "   Topbar: x=240, y=0, w=" + (W - 240) + ", h=60\n" +
      "   KPI cards: y=80, 4 cards, each w=" + Math.floor((W - 280) / 4) + ", h=130, gap=20, start x=260\n" +
      "   Chart area: y=230, w=" + Math.floor((W - 280) * 0.62) + "; Side panel: w=" + Math.floor((W - 280) * 0.35) + "\n" +
      "   Table: y=530, w=" + (W - 280) + "\n\n"
    ) +

    "RULE 7 — TYPOGRAPHY. Use varied font sizes for hierarchy. Never use one size for everything.\n" +
    "   Page titles: 24-28px Bold. Section headers: 16-18px SemiBold. Body: 13-14px Regular. Labels: 11-12px Regular.\n\n" +

    "RULE 8 — SPACING & ALIGNMENT. Internal card padding: minimum 20px. Consistent gaps between elements.\n\n" +

    "RULE 9 — REAL CONTENT: $48,291 / 3,847 users / +12.4% / 94.2% uptime / 1.3s load time.\n" +
    "   Sidebar nav: Dashboard / Analytics / Reports / Customers / Settings (each with an icon node).\n\n" +

    "RULE 10 — SHADOWS on all cards, modals, and elevated elements.\n\n" +

    "RULE 11 — SIDEBAR must have: logo + nav items. Each nav item = frame with icon node + text node as children.\n\n" +

    "Return ONLY the raw JSON. Make it pixel-perfect and professional.";
}

// ── SVG Icon Path Library ─────────────────────────────────────
// Each icon is a 24x24 SVG path (stroke-based, stroke-width=2, linecap=round, linejoin=round)
var ICON_PATHS = {
  "home": "M3 9.5L12 3l9 6.5V20a1 1 0 01-1 1H4a1 1 0 01-1-1V9.5z M9 21V12h6v9",
  "dashboard": "M3 3h7v7H3V3z M14 3h7v7h-7V3z M3 14h7v7H3v-7z M14 14h7v7h-7v-7z",
  "chart-bar": "M18 20V10 M12 20V4 M6 20v-6",
  "chart-line": "M3 17l4-8 4 4 4-6 4 3",
  "pie-chart": "M21.21 15.89A10 10 0 118 2.83 M22 12A10 10 0 0012 2v10z",
  "trending-up": "M23 6l-9.5 9.5-5-5L1 18 M17 6h6v6",
  "trending-down": "M23 18l-9.5-9.5-5 5L1 6 M17 18h6v-6",
  "users": "M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2 M23 21v-2a4 4 0 00-3-3.87 M16 3.13a4 4 0 010 7.75 M9 7a4 4 0 100 8 4 4 0 000-8z",
  "user": "M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2 M12 11a4 4 0 100-8 4 4 0 000 8z",
  "user-circle": "M12 22a10 10 0 100-20 10 10 0 000 20z M12 11a4 4 0 100-8 4 4 0 000 8z M5.98 20.17A7 7 0 0112 17a7 7 0 016.02 3.17",
  "user-plus": "M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2 M9 7a4 4 0 100 8 4 4 0 000-8z M19 8v6 M22 11h-6",
  "team": "M12 5a3 3 0 100 6 3 3 0 000-6z M3 20a6 6 0 0112 0v1H3v-1z M21 20a4 4 0 00-8 0v1h8v-1z M18 8a3 3 0 100 6 3 3 0 000-6z",
  "settings": "M12 15a3 3 0 100-6 3 3 0 000 6z M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z",
  "gear": "M12 15a3 3 0 100-6 3 3 0 000 6z M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z",
  "sliders": "M4 21v-7 M4 10V3 M12 21v-9 M12 8V3 M20 21v-5 M20 12V3 M1 14h6 M9 8h6 M17 16h6",
  "toggle": "M16 3H8a7 7 0 000 14h8a7 7 0 000-14z M16 10a3 3 0 100 0",
  "bell": "M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9 M13.73 21a2 2 0 01-3.46 0",
  "notification": "M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9 M13.73 21a2 2 0 01-3.46 0",
  "alert-triangle": "M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z M12 9v4 M12 17h.01",
  "info": "M12 22a10 10 0 100-20 10 10 0 000 20z M12 16v-4 M12 8h.01",
  "check-circle": "M22 11.08V12a10 10 0 11-5.93-9.14 M22 4L12 14.01l-3-3",
  "x-circle": "M22 12a10 10 0 11-20 0 10 10 0 0120 0z M15 9l-6 6 M9 9l6 6",
  "search": "M21 21l-4.35-4.35 M17 11A6 6 0 105 11a6 6 0 0012 0z",
  "filter": "M22 3H2l8 9.46V19l4 2v-8.54L22 3z",
  "sort": "M3 6h18 M7 12h10 M11 18h4",
  "refresh": "M23 4v6h-6 M1 20v-6h6 M3.51 9a9 9 0 0114.85-3.36L23 10 M1 14l4.64 4.36A9 9 0 0020.49 15",
  "mail": "M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z M22 6l-10 7L2 6",
  "inbox": "M22 12h-6l-2 3h-4l-2-3H2 M5.45 5.11L2 12v6a2 2 0 002 2h16a2 2 0 002-2v-6l-3.45-6.89A2 2 0 0016.76 4H7.24a2 2 0 00-1.79 1.11z",
  "send": "M22 2L11 13 M22 2l-7 20-4-9-9-4 20-7z",
  "message": "M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2v10z",
  "calendar": "M3 9h18 M16 2v4 M8 2v4 M19 4H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V6a2 2 0 00-2-2z",
  "clock": "M12 22a10 10 0 100-20 10 10 0 000 20z M12 6v6l4 2",
  "schedule": "M3 9h18 M16 2v4 M8 2v4 M19 4H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V6a2 2 0 00-2-2z",
  "folder": "M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2v11z",
  "file": "M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z M14 2v6h6 M16 13H8 M16 17H8 M10 9H8",
  "document": "M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z M14 2v6h6 M16 13H8 M16 17H8 M10 9H8",
  "upload": "M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4 M17 8l-5-5-5 5 M12 3v12",
  "download": "M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4 M7 10l5 5 5-5 M12 15V3",
  "star": "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z",
  "heart": "M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z",
  "bookmark": "M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2v16z",
  "flag": "M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1v12z M4 22v-7",
  "lock": "M19 11H5a2 2 0 00-2 2v7a2 2 0 002 2h14a2 2 0 002-2v-7a2 2 0 00-2-2z M7 11V7a5 5 0 0110 0v4",
  "shield": "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
  "key": "M21 2l-2 2m-7.61 7.61a5.5 5.5 0 11-7.778 7.778 5.5 5.5 0 017.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4",
  "eye": "M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z M12 9a3 3 0 100 6 3 3 0 000-6z",
  "plus": "M12 5v14 M5 12h14",
  "minus": "M5 12h14",
  "edit": "M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7 M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z",
  "trash": "M3 6h18 M8 6V4h8v2 M19 6l-1 14H6L5 6",
  "copy": "M20 9h-9a2 2 0 00-2 2v9a2 2 0 002 2h9a2 2 0 002-2v-9a2 2 0 00-2-2z M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1",
  "link": "M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71 M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71",
  "arrow-up": "M12 19V5 M5 12l7-7 7 7",
  "arrow-down": "M12 5v14 M19 12l-7 7-7-7",
  "arrow-left": "M19 12H5 M12 19l-7-7 7-7",
  "arrow-right": "M5 12h14 M12 5l7 7-7 7",
  "chevron-right": "M9 18l6-6-6-6",
  "chevron-down": "M6 9l6 6 6-6",
  "globe": "M12 22a10 10 0 100-20 10 10 0 000 20z M2 12h20 M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z",
  "map": "M1 6v16l7-4 8 4 7-4V2l-7 4-8-4-7 4z M8 2v16 M16 6v16",
  "location": "M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0118 0z M12 13a3 3 0 100-6 3 3 0 000 6z",
  "package": "M16.5 9.4l-9-5.19 M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 002 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z M3.27 6.96L12 12.01l8.73-5.05 M12 22.08V12",
  "box": "M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 002 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z",
  "layers": "M12 2L2 7l10 5 10-5-10-5z M2 17l10 5 10-5 M2 12l10 5 10-5",
  "grid": "M3 3h7v7H3V3z M14 3h7v7h-7V3z M3 14h7v7H3v-7z M14 14h7v7h-7v-7z",
  "dollar": "M12 1v22 M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6",
  "credit-card": "M1 4h22v16H1V4z M1 10h22",
  "wallet": "M20 7H4a2 2 0 00-2 2v10a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2z M16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2 M12 14a1 1 0 100-2 1 1 0 000 2z",
  "receipt": "M14 2H6a2 2 0 00-2 2v16l4-2 2 2 2-2 4 2V4a2 2 0 00-2-2z M12 11H8 M16 7H8",
  "zap": "M13 2L3 14h9l-1 8 10-12h-9l1-8z",
  "fire": "M8.5 14.5A2.5 2.5 0 0011 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 01-7 7 7 7 0 01-7-7c0-1.53.4-2.973 1.1-4.2A2.5 2.5 0 008.5 14.5z",
  "rocket": "M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 00-2.91-.09z M12 15l-3-3a22 22 0 012-3.95A12.88 12.88 0 0122 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 01-4 2z M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0 M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5",
  "target": "M22 12a10 10 0 11-20 0 10 10 0 0120 0z M15 12a3 3 0 11-6 0 3 3 0 016 0z M12 12h.01",
  "trophy": "M8 21h8 M12 17v4 M7 4H4v6a8 8 0 0016 0V4h-3 M7 4h10",
  "cpu": "M9 9h6v6H9V9z M5 9H2 M5 15H2 M22 9h-3 M22 15h-3 M9 5V2 M15 5V2 M9 22v-3 M15 22v-3 M5 5h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2z",
  "server": "M2 8h20v8H2V8z M2 16h20v8H2v-8z M2 0h20v8H2V0z M6 4h.01 M6 12h.01 M6 20h.01",
  "database": "M12 2C6.48 2 2 4.24 2 7v10c0 2.76 4.48 5 10 5s10-2.24 10-5V7c0-2.76-4.48-5-10-5z M2 12c0 2.76 4.48 5 10 5s10-2.24 10-5 M2 7c0 2.76 4.48 5 10 5s10-2.24 10-5",
  "code": "M16 18l6-6-6-6 M8 6l-6 6 6 6",
  "terminal": "M4 17l6-6-6-6 M12 19h8",
  "image": "M19 3H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V5a2 2 0 00-2-2z M8.5 8.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3z M21 15l-5-5L5 21",
  "camera": "M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2v11z M12 17a4 4 0 100-8 4 4 0 000 8z",
  "video": "M23 7l-7 5 7 5V7z M1 5h15v14H1V5z",
  "mic": "M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z M19 10v2a7 7 0 01-14 0v-2 M12 19v4 M8 23h8",
  "sun": "M12 17a5 5 0 100-10 5 5 0 000 10z M12 1v2 M12 21v2 M4.22 4.22l1.42 1.42 M18.36 18.36l1.42 1.42 M1 12h2 M21 12h2 M4.22 19.78l1.42-1.42 M18.36 5.64l1.42-1.42",
  "moon": "M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z",
  "wifi": "M5 12.55a11 11 0 0114.08 0 M1.42 9a16 16 0 0121.16 0 M8.53 16.11a6 6 0 016.95 0 M12 20h.01",
  "battery": "M17 7H7a2 2 0 00-2 2v6a2 2 0 002 2h10a2 2 0 002-2V9a2 2 0 00-2-2z M22 11v2",
  "cloud": "M18 10h-1.26A8 8 0 109 20h9a5 5 0 000-10z",
  "play": "M5 3l14 9-14 9V3z",
  "play-circle": "M12 22a10 10 0 100-20 10 10 0 000 20z M10 8l6 4-6 4V8z",
  "app-store": "M12 2a10 10 0 100 20A10 10 0 0012 2z M8 12l4-7 4 7H8z M6 17h12",
  "apple": "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z M9 12l2 2 4-4",
  "android": "M17 16l-5-8-5 8h10z M7 6l5 2 5-2 M12 4v2",
  "smartphone": "M17 2H7a2 2 0 00-2 2v16a2 2 0 002 2h10a2 2 0 002-2V4a2 2 0 00-2-2z M12 18h.01",
  "menu": "M3 12h18 M3 6h18 M3 18h18",
  "x": "M18 6L6 18 M6 6l12 12",
  "close": "M18 6L6 18 M6 6l12 12",
  "check": "M20 6L9 17l-5-5",
  "external-link": "M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6 M15 3h6v6 M10 14L21 3",
  "share": "M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8 M16 6l-4-4-4 4 M12 2v13",
  "twitter": "M23 3a10.9 10.9 0 01-3.14 1.53 4.48 4.48 0 00-7.86 3v1A10.66 10.66 0 013 4s-4 9 5 13a11.64 11.64 0 01-7 2c9 5 20 0 20-11.5a4.5 4.5 0 00-.08-.83A7.72 7.72 0 0023 3z",
  "github": "M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 00-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0020 4.77 5.07 5.07 0 0019.91 1S18.73.65 16 2.48a13.38 13.38 0 00-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 005 4.77a5.44 5.44 0 00-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 009 18.13V22",
  "linkedin": "M16 8a6 6 0 016 6v7h-4v-7a2 2 0 00-2-2 2 2 0 00-2 2v7h-4v-7a6 6 0 016-6z M2 9h4v12H2z M4 6a2 2 0 100-4 2 2 0 000 4z",
  "award": "M12 15a7 7 0 100-14 7 7 0 000 14z M8.21 13.89L7 23l5-3 5 3-1.21-9.12",
  "activity": "M22 12h-4l-3 9L9 3l-3 9H2",
  "feather": "M20.24 12.24a6 6 0 00-8.49-8.49L5 10.5V19h8.5z M16 6L2 20 M17 13H9",
  "dumbbell": "M6.5 6.5h11 M17.5 6.5v11 M6.5 17.5h11 M6.5 6.5v11",
  "weight": "M12 2a3 3 0 100 6 3 3 0 000-6z M12 8v14 M5 12H2 M22 12h-3",
  "fitness": "M18 8h1a4 4 0 010 8h-1 M2 8h16v9a4 4 0 01-4 4H6a4 4 0 01-4-4V8z M6 1v3 M10 1v3 M14 1v3",
  "barbell": "M6 5v14 M18 5v14 M3 8h3 M18 8h3 M3 16h3 M18 16h3 M6 12h12"
};

function getIconPath(iconName) {
  return ICON_PATHS[iconName] || ICON_PATHS["star"];
}

// ── Build in Figma ────────────────────────────────────────────
function buildDesign(data) {
  var frame = figma.createFrame();
  frame.name = data.pageName || "AI Generated Design";
  frame.resize(data.width || 1440, data.height || 900);
  frame.fills = [{ type: "SOLID", color: hexToRgb(data.backgroundColor || "#FFFFFF") }];
  frame.clipsContent = true;

  var fontSet = {};
  var fontList = [];

  function collectFonts(nodes) {
    if (!nodes) return;
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.type === "text") {
        var fam = n.fontFamily || "Inter";
        var sty = n.fontStyle || "Regular";
        var k = fam + "|" + sty;
        if (!fontSet[k]) { fontSet[k] = true; fontList.push({ family: fam, style: sty }); }
      }
      if (n.children) collectFonts(n.children);
    }
  }
  collectFonts(data.components);
  ["Regular", "Medium", "Bold"].forEach(function (s) {
    var k = "Inter|" + s;
    if (!fontSet[k]) { fontSet[k] = true; fontList.push({ family: "Inter", style: s }); }
  });

  var fontPromises = fontList.map(function (f) {
    return figma.loadFontAsync(f).catch(function () { return figma.loadFontAsync({ family: "Inter", style: "Regular" }); });
  });

  return Promise.all(fontPromises)
    .then(function () { return buildNodes(data.components || [], frame); })
    .then(function () {
      figma.currentPage.appendChild(frame);
      figma.viewport.scrollAndZoomIntoView([frame]);
    });
}

function buildNodes(nodes, parent) {
  if (!nodes || nodes.length === 0) return Promise.resolve();
  var idx = 0;
  function next() {
    if (idx >= nodes.length) return Promise.resolve();
    var comp = nodes[idx++];
    return makeNode(comp).then(function (node) {
      if (node) parent.appendChild(node);
      return next();
    });
  }
  return next();
}

function makeNode(comp) {
  if (!comp || !comp.type) return Promise.resolve(null);

  switch (comp.type) {
    case "frame": {
      var f = figma.createFrame();
      f.name = comp.name || "Frame";
      f.resize(Math.max(comp.width || 100, 1), Math.max(comp.height || 100, 1));
      f.x = comp.x || 0; f.y = comp.y || 0;
      f.fills = comp.fill ? [{ type: "SOLID", color: hexToRgb(comp.fill) }] : [];
      if (comp.cornerRadius) f.cornerRadius = comp.cornerRadius;
      if (comp.opacity !== undefined) f.opacity = comp.opacity;
      if (comp.stroke) { f.strokes = [{ type: "SOLID", color: hexToRgb(comp.stroke) }]; f.strokeWeight = comp.strokeWeight || 1; f.strokeAlign = "INSIDE"; }
      if (comp.shadow) f.effects = [makeShadow(comp.shadow)];
      if (comp.children && comp.children.length > 0) {
        return buildNodes(comp.children, f).then(function () { return f; });
      }
      return Promise.resolve(f);
    }
    case "rectangle": {
      var r = figma.createRectangle();
      r.name = comp.name || "Rect";
      r.resize(Math.max(comp.width || 100, 1), Math.max(comp.height || 4, 1));
      r.x = comp.x || 0; r.y = comp.y || 0;
      r.fills = [{ type: "SOLID", color: hexToRgb(comp.fill || "#E5E7EB") }];
      if (comp.cornerRadius) r.cornerRadius = comp.cornerRadius;
      if (comp.opacity !== undefined) r.opacity = comp.opacity;
      if (comp.stroke) { r.strokes = [{ type: "SOLID", color: hexToRgb(comp.stroke) }]; r.strokeWeight = comp.strokeWeight || 1; }
      if (comp.shadow) r.effects = [makeShadow(comp.shadow)];
      return Promise.resolve(r);
    }
    case "text": {
      var t = figma.createText();
      t.name = comp.name || "Text";
      var fam = comp.fontFamily || "Inter";
      var sty = comp.fontStyle || "Regular";
      return figma.loadFontAsync({ family: fam, style: sty })
        .catch(function () { return figma.loadFontAsync({ family: "Inter", style: "Regular" }); })
        .then(function () {
          try { t.fontName = { family: fam, style: sty }; } catch (e) { t.fontName = { family: "Inter", style: "Regular" }; }
          t.characters = String(comp.text || "");
          t.fontSize = comp.fontSize || 14;
          t.fills = [{ type: "SOLID", color: hexToRgb(comp.color || "#000000") }];
          t.x = comp.x || 0; t.y = comp.y || 0;
          if (comp.width && comp.width > 0) { t.textAutoResize = "HEIGHT"; t.resize(comp.width, t.height); }
          var am = { left: "LEFT", center: "CENTER", right: "RIGHT" };
          t.textAlignHorizontal = am[comp.textAlign] || "LEFT";
          if (comp.lineHeight && comp.lineHeight > 0) t.lineHeight = { value: comp.lineHeight, unit: "PIXELS" };
          if (comp.opacity !== undefined) t.opacity = comp.opacity;
          return t;
        });
    }
    case "ellipse": {
      var el = figma.createEllipse();
      el.name = comp.name || "Ellipse";
      el.resize(Math.max(comp.width || 40, 1), Math.max(comp.height || 40, 1));
      el.x = comp.x || 0; el.y = comp.y || 0;
      el.fills = comp.fill ? [{ type: "SOLID", color: hexToRgb(comp.fill) }] : [];
      if (comp.opacity !== undefined) el.opacity = comp.opacity;
      if (comp.stroke) { el.strokes = [{ type: "SOLID", color: hexToRgb(comp.stroke) }]; el.strokeWeight = comp.strokeWeight || 1; }
      return Promise.resolve(el);
    }
    case "line": {
      var ln = figma.createLine();
      ln.name = comp.name || "Line";
      ln.x = comp.x || 0; ln.y = comp.y || 0;
      ln.resize(Math.max(comp.width || 100, 1), 0);
      ln.strokes = [{ type: "SOLID", color: hexToRgb(comp.stroke || "#E2E8F0") }];
      ln.strokeWeight = comp.strokeWeight || 1;
      return Promise.resolve(ln);
    }
    case "icon": {
      // Render as a Figma vector node using SVG path data
      var iconName = comp.icon || "star";
      var pathData = getIconPath(iconName);
      var iconW = Math.max(comp.width || 24, 1);
      var iconH = Math.max(comp.height || 24, 1);
      var iconColor = comp.color || "#FFFFFF";

      // Build multi-path SVG: each space-separated "M..." segment becomes its own <path>
      function buildIconSvg(paths, color) {
        var segments = paths.split(/ (?=M)/);
        var pathTags = segments.map(function (d) {
          return "<path d=\"" + d.trim() + "\" fill=\"none\" stroke=\"" + color + "\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>";
        }).join("");
        return "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\">" + pathTags + "</svg>";
      }

      try {
        var svgStr = buildIconSvg(pathData, iconColor);
        var vec = figma.createNodeFromSvg(svgStr);
        vec.name = comp.name || ("icon-" + iconName);
        vec.x = comp.x || 0;
        vec.y = comp.y || 0;
        vec.resize(iconW, iconH);
        return Promise.resolve(vec);
      } catch (e) {
        // Fallback: render as colored ellipse if SVG fails
        var fallback = figma.createEllipse();
        fallback.name = comp.name || ("icon-" + iconName);
        fallback.resize(iconW, iconH);
        fallback.x = comp.x || 0;
        fallback.y = comp.y || 0;
        fallback.fills = [{ type: "SOLID", color: hexToRgb(iconColor) }];
        return Promise.resolve(fallback);
      }
    }
  }
}

function makeShadow(s) {
  return {
    type: "DROP_SHADOW", color: { r: 0, g: 0, b: 0, a: s.opacity || 0.1 },
    offset: { x: s.x || 0, y: s.y || 4 }, radius: s.blur || 8, spread: s.spread || 0,
    visible: true, blendMode: "NORMAL"
  };
}

function hexToRgb(hex) {
  if (!hex || typeof hex !== "string") return { r: 0.9, g: 0.9, b: 0.9 };
  var clean = hex.replace("#", "").replace(/[^0-9a-fA-F]/g, "");
  if (clean.length === 3) clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
  if (clean.length !== 6) return { r: 0.9, g: 0.9, b: 0.9 };
  var n = parseInt(clean, 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
}

// ── Figma Layer Parser ─────────────────────────────────────────

function rgbToHex(r, g, b) {
  return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1).toUpperCase();
}

function getFillColor(node) {
  if (node.fills && Array.isArray(node.fills)) {
    for (var i = 0; i < node.fills.length; i++) {
      if (node.fills[i].type === "SOLID" && node.fills[i].visible !== false) {
        var c = node.fills[i].color;
        var r = Math.round(c.r * 255);
        var g = Math.round(c.g * 255);
        var b = Math.round(c.b * 255);
        return rgbToHex(r, g, b);
      }
    }
  }
  return null;
}

function serializeNode(node) {
  var obj = {
    type: node.type,
    name: node.name,
    x: node.x,
    y: node.y,
    width: node.width,
    height: node.height
  };

  var fill = getFillColor(node);
  if (fill) obj.backgroundColor = fill;

  if (node.cornerRadius !== undefined && node.cornerRadius !== figma.mixed) {
    obj.cornerRadius = node.cornerRadius;
  }

  if (node.opacity !== undefined && node.opacity < 1) {
    obj.opacity = node.opacity;
  }

  if (node.type === "TEXT") {
    obj.text = node.characters;
    if (node.fontSize !== figma.mixed) obj.fontSize = node.fontSize;
    if (node.fontName !== figma.mixed) {
      obj.fontFamily = node.fontName.family;
      obj.fontStyle = node.fontName.style;
    }
  }

  if (node.children && node.children.length > 0) {
    obj.children = [];
    for (var i = 0; i < node.children.length; i++) {
      // limit depth of parsing to save string size if needed, but going fully deep is better for Gemini.
      if (node.children[i].visible !== false) {
        obj.children.push(serializeNode(node.children[i]));
      }
    }
  }

  return obj;
}
