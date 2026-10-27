/* =============================================================
   Background picker - lets the user change the app's background
   (photo upload or a preset) from inside the UI itself, instead of
   it being fixed forever in styles.css (background-image: url(...)
   on body). Choice persists in localStorage so it survives refresh.

   Loaded FIRST in index.html's script list (right after api.js), and
   applies the saved choice immediately at load time - not waiting for
   DOMContentLoaded - so there's no visible flash of the default photo
   before the user's choice kicks in.
   ============================================================= */

const Background = {
  STORAGE_KEY: "aurum_custom_background_v1",
  FONT_STORAGE_KEY: "aurum_custom_font_color_v1",

  // Curated luxury jewelry aesthetic presets
  presets: [
    { id: "default",   label: "App",          swatch: "#f6f7fb", isDark: false },
    { id: "pearl",     label: "Soft Pearl",   swatch: "linear-gradient(135deg,#f8f9fc,#e2e8f0)", isDark: false },
    { id: "champagne", label: "Champagne",    swatch: "linear-gradient(135deg,#faf5ea,#ecd9a5)", isDark: false },
    { id: "white",     label: "Studio White", swatch: "#ffffff", isDark: false },
  ],

  getFontColor() {
    try {
      return localStorage.getItem(Background.FONT_STORAGE_KEY) || "";
    } catch (e) { return ""; }
  },

  applyFontColor(color) {
    if (!color) {
      document.documentElement.style.removeProperty("--color-text");
      document.documentElement.style.removeProperty("--color-text-soft");
      document.documentElement.style.removeProperty("--color-text-muted");
      document.body.style.color = "";
      return;
    }
    document.documentElement.style.setProperty("--color-text", color);
    document.body.style.color = color;

    // Derived softer color tones for secondary/muted text
    const hex = color.replace("#", "");
    if (hex.length === 6) {
      const r = parseInt(hex.substr(0, 2), 16);
      const g = parseInt(hex.substr(2, 2), 16);
      const b = parseInt(hex.substr(4, 2), 16);
      document.documentElement.style.setProperty("--color-text-soft", `rgba(${r}, ${g}, ${b}, 0.82)`);
      document.documentElement.style.setProperty("--color-text-muted", `rgba(${r}, ${g}, ${b}, 0.62)`);
    } else {
      document.documentElement.style.setProperty("--color-text-soft", color);
      document.documentElement.style.setProperty("--color-text-muted", color);
    }
  },

  useCustomFontColor(color, persist = true) {
    if (!color) return;
    if (Background._brightness(color) > 200) {
      if (persist && typeof showToast === "function") {
        showToast("That text color is too light to read on this background");
      }
      return;
    }
    Background.applyFontColor(color);
    if (persist) {
      try {
        localStorage.setItem(Background.FONT_STORAGE_KEY, color);
        if (typeof showToast === "function") {
          showToast(`✓ Applied font color (${color})`);
        }
      } catch (e) {}
    }
  },

  resetFontColor() {
    try {
      localStorage.removeItem(Background.FONT_STORAGE_KEY);
    } catch (e) {}
    Background.applyFontColor(null);
    if (typeof showToast === "function") {
      showToast("✓ Font color reset to default");
    }
    Background.openPicker();
  },

  _read() {
    try {
      const raw = localStorage.getItem(Background.STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  },

  _write(value) {
    try {
      localStorage.setItem(Background.STORAGE_KEY, JSON.stringify(value));
      return true;
    } catch (e) {
      console.warn("[Background] failed to save choice", e);
      return false;
    }
  },

  _brightness(color) {
    const hex = String(color || "").replace("#", "");
    if (hex.length !== 6) return 255;
    const r = parseInt(hex.substr(0, 2), 16) || 0;
    const g = parseInt(hex.substr(2, 2), 16) || 0;
    const b = parseInt(hex.substr(4, 2), 16) || 0;
    return (r * 299 + g * 587 + b * 114) / 1000;
  },

  // Dark washes and the old jewelry photo sit behind the page title and
  // hide it. Those choices are dropped so the app color shows instead.
  _isUnreadable(saved) {
    if (!saved || saved.type === "default") return false;
    if (saved.isDark) return true;
    const value = String(saved.value || "").toLowerCase();
    if (value.includes("jwellery")) return true;
    return /#0a1128|#1c2d5a|#04221a|#0d382c|#0f172a|#1e2a5e|#2a3a7a|navy/.test(value);
  },

  _clearPage() {
    document.body.style.backgroundImage = "";
    document.body.style.backgroundColor = "";
    document.body.classList.remove("dark-bg");
    const content = document.getElementById("content");
    if (!content) return;
    content.style.backgroundImage = "";
    content.style.backgroundColor = "";
    content.style.backgroundSize = "";
    content.style.backgroundPosition = "";
    content.style.backgroundRepeat = "";
    content.style.backgroundAttachment = "";
  },

  _paintContent(saved) {
    const content = document.getElementById("content");
    if (!content) return;
    content.style.backgroundImage = "";
    content.style.backgroundColor = "";
    content.style.backgroundSize = "";
    content.style.backgroundPosition = "";
    content.style.backgroundRepeat = "";
    content.style.backgroundAttachment = "";
    if (!saved || saved.type === "default") return;
    if (saved.type === "image") {
      content.style.backgroundImage = `url(${saved.value})`;
      content.style.backgroundSize = "cover";
      content.style.backgroundPosition = "center";
      content.style.backgroundRepeat = "no-repeat";
      return;
    }
    if (saved.type === "gradient") {
      content.style.backgroundImage = saved.value;
      content.style.backgroundSize = "cover";
      return;
    }
    if (saved.type === "color") {
      content.style.backgroundImage = "none";
      content.style.backgroundColor = saved.value;
    }
  },

  _apply(saved) {
    if (!saved || saved.type === "default" || Background._isUnreadable(saved)) {
      if (saved && Background._isUnreadable(saved)) {
        try { localStorage.removeItem(Background.STORAGE_KEY); } catch (e) {}
      }
      Background._clearPage();
      return;
    }

    document.body.classList.remove("dark-bg");

    if (saved.type === "image") {
      document.body.style.backgroundImage = `url(${saved.value})`;
      document.body.style.backgroundColor = "";
      Background._paintContent(saved);
      return;
    }
    if (saved.type === "gradient") {
      document.body.style.backgroundImage = saved.value;
      document.body.style.backgroundColor = "";
      Background._paintContent(saved);
      return;
    }
    if (saved.type === "color") {
      document.body.style.backgroundImage = "none";
      document.body.style.backgroundColor = saved.value;
      Background._paintContent(saved);
    }
  },

  applyStored() {
    Background._apply(Background._read());
    const savedFont = Background.getFontColor();
    if (savedFont && Background._brightness(savedFont) > 200) {
      try { localStorage.removeItem(Background.FONT_STORAGE_KEY); } catch (e) {}
      Background.applyFontColor(null);
      return;
    }
    if (savedFont) Background.applyFontColor(savedFont);
  },

  _resizeImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Could not read that file"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("That file doesn't look like an image"));
        img.onload = () => {
          const MAX = 1920;
          let { width, height } = img;
          if (width > MAX || height > MAX) {
            const scale = MAX / Math.max(width, height);
            width = Math.round(width * scale);
            height = Math.round(height * scale);
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);

          // Calculate average brightness
          let isDark = false;
          try {
            const imgData = ctx.getImageData(0, 0, Math.min(width, 100), Math.min(height, 100)).data;
            let sum = 0, count = 0;
            for (let i = 0; i < imgData.length; i += 16) {
              sum += (imgData[i] * 0.299 + imgData[i+1] * 0.587 + imgData[i+2] * 0.114);
              count++;
            }
            isDark = (sum / count) < 130;
          } catch (e) {}

          resolve({ dataUrl: canvas.toDataURL("image/jpeg", 0.8), isDark });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  },

  async handleFileInput(input) {
    const file = input.files && input.files[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showToast("⚠ Please choose an image file");
      return;
    }
    try {
      const { dataUrl, isDark } = await Background._resizeImage(file);
      if (isDark) {
        showToast("That photo is too dark — the page text would disappear");
        return;
      }
      const saved = { type: "image", value: dataUrl, isDark: false };
      Background._apply(saved);
      const ok = Background._write(saved);
      showToast(ok ? "✓ Background updated" : "⚠ Background applied, but couldn't be saved for next time (storage full)");
      closeModal();
    } catch (e) {
      showToast("⚠ " + e.message);
    }
  },

  usePreset(id) {
    const preset = Background.presets.find(p => p.id === id);
    if (!preset) return;
    const isGradient = preset.swatch.startsWith("linear-gradient");
    const isImage = preset.swatch.startsWith("url");
    const saved = id === "default"
      ? { type: "default", isDark: false }
      : { type: isImage ? "image" : (isGradient ? "gradient" : "color"), value: preset.swatch, isDark: !!preset.isDark };
    Background._apply(saved);
    const ok = Background._write(saved);
    showToast(ok ? `✓ Background set to ${preset.label}` : "⚠ Applied, but couldn't be saved for next time (storage full)");
    closeModal();
  },

  useCustomColor(color) {
    if (!color) return;
    const hex = color.replace("#", "");
    const r = parseInt(hex.substr(0, 2), 16) || 0;
    const g = parseInt(hex.substr(2, 2), 16) || 0;
    const b = parseInt(hex.substr(4, 2), 16) || 0;
    const brightness = (r * 299 + g * 587 + b * 114) / 1000;
    if (brightness < 160) {
      try { localStorage.removeItem(Background.STORAGE_KEY); } catch (e) {}
      Background._apply(null);
      showToast("That color is too dark — text would disappear. Kept the app background.");
      closeModal();
      return;
    }

    const saved = { type: "color", value: color, isDark: false };
    Background._apply(saved);
    const ok = Background._write(saved);
    showToast(ok ? `✓ Applied custom color (${color})` : "⚠ Applied, but couldn't be saved");
    closeModal();
  },

  openPicker() {
    const current = Background._read();
    const modalEl = document.getElementById("modal");
    if (modalEl) {
      modalEl.style.maxWidth = "440px";
      modalEl.style.width = "calc(100vw - 28px)";
      modalEl.style.margin = "auto";
      modalEl.style.borderRadius = "16px";
      modalEl.style.maxHeight = "90vh";
      modalEl.style.overflowY = "auto";
    }

    const swatchHtml = Background.presets.map(p => {
      const isDefault = p.id === "default";
      const isActive = isDefault
        ? (!current || current.type === "default")
        : (current && current.value === p.swatch);

      const bgStyle = `background: ${p.swatch};`;

      return `
        <div style="display:flex;flex-direction:column;align-items:center;gap:6px;width:100%;">
          <button type="button" onclick="Background.usePreset('${p.id}')"
            style="width:58px;height:58px;border-radius:14px;border:2.5px solid ${isActive ? "var(--color-primary)" : "var(--color-border)"};
                   ${bgStyle} cursor:pointer;position:relative;padding:0;box-shadow:0 2px 8px rgba(0,0,0,0.08);transition:transform 0.15s, border-color 0.15s;"
            onmouseover="this.style.transform='scale(1.06)'" onmouseout="this.style.transform='none'"
            title="${p.label}">
            ${isActive ? `<span style="position:absolute;top:4px;right:4px;background:var(--color-primary);color:#fff;border-radius:50%;width:18px;height:18px;display:grid;place-items:center;font-size:10px;font-weight:700;box-shadow:0 1px 4px rgba(0,0,0,0.3);">✓</span>` : ""}
          </button>
          <div style="font-size:11.5px;font-weight:600;text-align:center;color:var(--color-text);">${p.label}</div>
        </div>
      `;
    }).join("");

    const currentColorHex = current && current.type === "color" && current.value.startsWith("#") ? current.value : "#f6f7fb";
    const currentFontColor = Background.getFontColor();

    const html = `
      <div style="padding:20px 20px 22px;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:16px;">
          <div>
            <h2 style="margin:0;font-size:17px;font-weight:700;color:var(--color-text);">🖼️ Choose Background</h2>
            <div style="font-size:12px;color:var(--color-text-muted);margin-top:3px;">Light backgrounds only, so the page text stays easy to read.</div>
          </div>
          <button class="modal-close" aria-label="Close" onclick="closeModal()" style="font-size:22px;padding:2px 8px;cursor:pointer;background:transparent;border:none;color:var(--color-text-muted);">&times;</button>
        </div>

        <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:12px;margin-bottom:18px;justify-items:center;">
          ${swatchHtml}
        </div>

        <!-- Custom Solid Color Picker -->
        <div style="margin-bottom:12px;padding:12px 14px;border-radius:12px;border:1px solid var(--color-border);background:var(--color-surface-2);display:flex;align-items:center;justify-content:space-between;gap:12px;">
          <div style="display:flex;align-items:center;gap:10px;">
            <span style="font-size:20px;">🎨</span>
            <div>
              <div style="font-weight:600;font-size:13px;color:var(--color-text);">Custom Solid Color</div>
              <div style="font-size:11px;color:var(--color-text-muted);">Pick background color for instant preview</div>
            </div>
          </div>
          <input type="color" id="bgCustomPicker" value="${currentColorHex}"
            onchange="Background.useCustomColor(this.value)"
            style="width:44px;height:38px;border:2px solid var(--color-border);border-radius:8px;padding:2px;cursor:pointer;background:#fff;"
            title="Pick custom background color">
        </div>

        <!-- Custom Font Color Picker -->
        <div style="margin-bottom:8px;padding:12px 14px;border-radius:12px;border:1px solid var(--color-border);background:var(--color-surface-2);display:flex;align-items:center;justify-content:space-between;gap:12px;">
          <div style="display:flex;align-items:center;gap:10px;">
            <span style="font-size:20px;">🖋️</span>
            <div>
              <div style="font-weight:600;font-size:13px;color:var(--color-text);">Custom Font Color</div>
              <div style="font-size:11px;color:var(--color-text-muted);">Pick any font/text color</div>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            ${currentFontColor ? `
              <button type="button" onclick="Background.resetFontColor()"
                style="padding:3px 7px;font-size:11px;background:transparent;border:1px solid var(--color-border);border-radius:6px;cursor:pointer;color:var(--color-text-muted);"
                title="Reset to default font color">↺ Reset</button>
            ` : ""}
            <input type="color" id="fontCustomPicker" value="${currentFontColor || '#1a1f36'}"
              oninput="Background.useCustomFontColor(this.value, false)"
              onchange="Background.useCustomFontColor(this.value, true)"
              style="width:44px;height:38px;border:2px solid var(--color-border);border-radius:8px;padding:2px;cursor:pointer;background:#fff;"
              title="Pick custom font color">
          </div>
        </div>

        <!-- Quick text color swatches -->
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;padding:0 6px;">
          <span style="font-size:11px;color:var(--color-text-muted);">Quick text colors:</span>
          <div style="display:flex;gap:7px;">
            <button type="button" onclick="Background.useCustomFontColor('#1a1f36', true); document.getElementById('fontCustomPicker').value='#1a1f36';" title="Default Dark (#1a1f36)" style="width:20px;height:20px;border-radius:50%;background:#1a1f36;border:1.5px solid #cbd5e1;cursor:pointer;padding:0;"></button>
            <button type="button" onclick="Background.useCustomFontColor('#ffffff', true); document.getElementById('fontCustomPicker').value='#ffffff';" title="Pure White (#ffffff)" style="width:20px;height:20px;border-radius:50%;background:#ffffff;border:1.5px solid #cbd5e1;cursor:pointer;padding:0;"></button>
            <button type="button" onclick="Background.useCustomFontColor('#d4af37', true); document.getElementById('fontCustomPicker').value='#d4af37';" title="Gold Luxury (#d4af37)" style="width:20px;height:20px;border-radius:50%;background:#d4af37;border:1.5px solid #cbd5e1;cursor:pointer;padding:0;"></button>
            <button type="button" onclick="Background.useCustomFontColor('#38bdf8', true); document.getElementById('fontCustomPicker').value='#38bdf8';" title="Sky Ice (#38bdf8)" style="width:20px;height:20px;border-radius:50%;background:#38bdf8;border:1.5px solid #cbd5e1;cursor:pointer;padding:0;"></button>
            <button type="button" onclick="Background.useCustomFontColor('#0f172a', true); document.getElementById('fontCustomPicker').value='#0f172a';" title="Deep Charcoal (#0f172a)" style="width:20px;height:20px;border-radius:50%;background:#0f172a;border:1.5px solid #cbd5e1;cursor:pointer;padding:0;"></button>
          </div>
        </div>

        <label class="btn btn-primary" style="width:100%;justify-content:center;padding:11px 16px;font-size:13px;font-weight:600;border-radius:10px;cursor:pointer;display:flex;align-items:center;gap:8px;">
          📷 Upload Custom Photo
          <input type="file" accept="image/*" style="display:none;" onchange="Background.handleFileInput(this)">
        </label>
        <div style="font-size:11px;color:var(--color-text-muted);margin-top:10px;text-align:center;">
          Photos are automatically optimized to keep page loads fast.
        </div>
      </div>
    `;
    document.getElementById("modal").innerHTML = html;
    document.getElementById("modalBackdrop").hidden = false;
  },
};

Background.applyStored();

if (typeof window !== "undefined") window.Background = Background;
