// ============================================================
// AI Design Generator — Figma Plugin Backend
// ============================================================

var GEMINI_API_KEY = "AIzaSyAxao9nJiLM5sQ9TRt4nGPGGf9_U0dSV0A";
var GEMINI_MODEL = "gemini-2.5-flash";
var GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/" + GEMINI_MODEL + ":generateContent?key=" + GEMINI_API_KEY;

figma.showUI(__html__, { width: 420, height: 600, title: "AI Design Generator" });

figma.ui.onmessage = function (msg) {
  if (msg.type === "generate-prompt") {
    var prompt = msg.prompt;
    var width = msg.width;
    var height = msg.height;
    figma.ui.postMessage({ type: "status", step: 1, text: "Asking Gemini to design..." });
    callGemini(prompt, width, height)
      .then(function (designData) {
        figma.ui.postMessage({ type: "status", step: 2, text: "Building in Figma..." });
        return buildDesign(designData);
      })
      .then(function () { figma.ui.postMessage({ type: "success" }); })
      .catch(function (err) { figma.ui.postMessage({ type: "error", message: err.message || "Something went wrong." }); });
  }
  if (msg.type === "cancel") { figma.closePlugin(); }
};

// ── Gemini API ────────────────────────────────────────────────
function callGemini(prompt, canvasWidth, canvasHeight) {
  var systemPrompt = buildSystemPrompt(canvasWidth, canvasHeight);
  var userMsg = "Design: " + prompt + "\nCanvas: " + canvasWidth + "x" + canvasHeight + "px\n\n" +
    "REQUIREMENTS:\n" +
    "- Pick a DISTINCT color palette — NOT always dark navy. Use purple, teal, warm, green or light palettes.\n" +
    "- Every card/frame MUST have children with real content (numbers, labels, icons as colored rects)\n" +
    "- KPI cards: icon rect + big number text + label text + trend text as children\n" +
    "- Buttons: frame with colored rect child + centered text child\n" +
    "- Real data: $48,291 / 1,284 users / +12.4% / 94.2%\n" +
    "- Return ONLY raw JSON. Make it stunning.";

  return fetch(GEMINI_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: userMsg }] }],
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
    try { parsed = JSON.parse(raw); } catch (e) { throw new Error("JSON parse failed. Simplify your prompt."); }
    parsed.width = canvasWidth;
    parsed.height = canvasHeight;
    return parsed;
  });
}

function buildSystemPrompt(W, H) {
  return "You are a world-class UI designer. Return ONLY a raw JSON object — no markdown, no backticks.\n\n" +
    "SCHEMA:\n" +
    "{ \"pageName\":\"str\", \"width\":n, \"height\":n, \"backgroundColor\":\"#hex\", \"components\":[...nodes] }\n\n" +
    "NODE TYPES:\n\n" +
    "FRAME (container with children — use for cards, buttons, navbars, sidebars):\n" +
    "{ \"type\":\"frame\", \"name\":\"str\", \"x\":n, \"y\":n, \"width\":n, \"height\":n, \"fill\":\"#hex\",\n" +
    "  \"cornerRadius\":n, \"opacity\":n, \"stroke\":\"#hex\", \"strokeWeight\":n,\n" +
    "  \"shadow\":{\"x\":0,\"y\":8,\"blur\":24,\"spread\":0,\"opacity\":0.12},\n" +
    "  \"children\":[...nodes with x/y RELATIVE to this frame's top-left] }\n\n" +
    "RECTANGLE (flat shape, no children):\n" +
    "{ \"type\":\"rectangle\", \"name\":\"str\", \"x\":n, \"y\":n, \"width\":n, \"height\":n,\n" +
    "  \"fill\":\"#hex\", \"cornerRadius\":n, \"opacity\":n }\n\n" +
    "TEXT:\n" +
    "{ \"type\":\"text\", \"name\":\"str\", \"x\":n, \"y\":n, \"width\":n, \"height\":n,\n" +
    "  \"text\":\"str\", \"fontSize\":n, \"fontFamily\":\"Inter\", \"fontStyle\":\"Regular|Medium|Bold\",\n" +
    "  \"color\":\"#hex\", \"textAlign\":\"left|center|right\", \"lineHeight\":n }\n\n" +
    "ELLIPSE:\n" +
    "{ \"type\":\"ellipse\", \"name\":\"str\", \"x\":n, \"y\":n, \"width\":n, \"height\":n, \"fill\":\"#hex\", \"opacity\":n }\n\n" +
    "LINE:\n" +
    "{ \"type\":\"line\", \"x\":n, \"y\":n, \"width\":n, \"stroke\":\"#hex\", \"strokeWeight\":n }\n\n" +
    "═══ CRITICAL RULES ═══\n\n" +
    "1. CHILDREN ARE RELATIVE TO PARENT FRAME. x=20,y=20 inside a card means 20px from card's edge.\n\n" +
    "2. USE FRAME (not rectangle) for ANY element that has children.\n\n" +
    "3. EVERY CARD MUST HAVE CONTENT CHILDREN. Example KPI card:\n" +
    "   {\"type\":\"frame\",\"x\":260,\"y\":90,\"width\":220,\"height\":130,\"fill\":\"#1E1A3E\",\"cornerRadius\":12,\n" +
    "    \"shadow\":{\"y\":8,\"blur\":20,\"opacity\":0.2},\n" +
    "    \"children\":[\n" +
    "      {\"type\":\"rectangle\",\"x\":20,\"y\":20,\"width\":38,\"height\":38,\"fill\":\"#3D2080\",\"cornerRadius\":8},\n" +
    "      {\"type\":\"text\",\"x\":20,\"y\":24,\"width\":38,\"height\":30,\"text\":\"💰\",\"fontSize\":18,\"color\":\"#A78BFA\",\"textAlign\":\"center\"},\n" +
    "      {\"type\":\"text\",\"x\":20,\"y\":68,\"width\":180,\"height\":36,\"text\":\"$48,291\",\"fontSize\":28,\"fontStyle\":\"Bold\",\"color\":\"#FFFFFF\"},\n" +
    "      {\"type\":\"text\",\"x\":20,\"y\":106,\"width\":150,\"height\":18,\"text\":\"Total Revenue\",\"fontSize\":13,\"color\":\"#94A3B8\"},\n" +
    "      {\"type\":\"text\",\"x\":120,\"y\":106,\"width\":90,\"height\":18,\"text\":\"+12.4%\",\"fontSize\":12,\"color\":\"#22C55E\",\"textAlign\":\"right\"}\n" +
    "    ]}\n\n" +
    "4. COLOR PALETTES — choose ONE per design, pick based on context:\n" +
    "   DARK PURPLE (creative/AI): bg=#0D0D1A, sidebar=#13132A, card=#1A1A35, accent=#8B5CF6, text=#E2E8F0\n" +
    "   DARK TEAL (tech/SaaS):     bg=#061018, sidebar=#0A1A28, card=#0F2035, accent=#0EA5E9, text=#E2E8F0\n" +
    "   DARK GREEN (finance):      bg=#071210, sidebar=#0A1F1A, card=#0F2820, accent=#10B981, text=#E2E8F0\n" +
    "   WARM DARK (marketing):     bg=#120A04, sidebar=#1E100A, card=#28160C, accent=#F97316, text=#FEF3C7\n" +
    "   LIGHT CLEAN (enterprise):  bg=#F1F5F9, sidebar=#FFFFFF, card=#FFFFFF, accent=#6366F1, text=#1E293B, muted=#64748B\n" +
    "   LIGHT VIOLET (modern):     bg=#F5F3FF, sidebar=#EDE9FE, card=#FFFFFF, accent=#7C3AED, text=#1E1B4B, muted=#6B7280\n" +
    "   DARK ROSE (bold/startup):  bg=#0F0408, sidebar=#1A0810, card=#220D14, accent=#F43F5E, text=#FFE4E6\n\n" +
    "5. LAYOUT — no overlapping:\n" +
    "   Dashboard: sidebar x=0,w=240,h=" + H + "; topbar x=240,y=0,w=" + (W - 240) + ",h=60\n" +
    "   KPI row: y=80, 4 cards each w=" + Math.floor((W - 280) / 4) + ",h=130, gap=20, starting x=260\n" +
    "   Content row: y=230, chart w=" + Math.floor((W - 280) * 0.62) + ", side panel w=" + Math.floor((W - 280) * 0.35) + "\n" +
    "   Table: y=530, w=" + (W - 280) + "\n\n" +
    "6. ALL TEXT needs explicit width. Inside a 220px wide card: text width max 180.\n\n" +
    "7. REAL CONTENT: $48,291 / 3,847 users / +12.4% / 94.2% uptime / 1.3s load\n" +
    "   Nav: Dashboard / Analytics / Reports / Customers / Settings\n\n" +
    "8. SHADOWS on all cards and elevated elements.\n\n" +
    "9. SIDEBAR must have: logo text + 4-5 nav item frames (each with colored rect + text children)\n\n" +
    "10. Return ONLY the raw JSON. Be bold and beautiful.";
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
    default: return Promise.resolve(null);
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
