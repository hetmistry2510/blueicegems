/* =============================================================
   Background picker — lets the user change the app's background
   (photo upload or a preset) from inside the UI itself, instead of
   it being fixed forever in styles.css (background-image: url(...)
   on body). Choice persists in localStorage so it survives refresh.

   Loaded FIRST in index.html's script list (right after api.js), and
   applies the saved choice immediately at load time — not waiting for
   DOMContentLoaded — so there's no visible flash of the default photo
   before the user's choice kicks in. Because of that early load, this
   file intentionally does NOT depend on _loadJSON/_saveJSON from
   client-portal.js (which loads much later); it reads/writes
   localStorage directly with its own minimal, self-contained helpers.
   ============================================================= */

const Background = {
  STORAGE_KEY: "aurum_custom_background_v1",

  // A few on-brand presets alongside "your own photo" and "the original
  // jewelry photo" (styles.css's built-in default), so there's always a
  // good-looking option even without uploading anything.
  presets: [
    { id: "default", label: "Original", swatch: "linear-gradient(135deg,#f5ecd7,#d4af37)" },
    { id: "navy",    label: "Deep Navy", swatch: "linear-gradient(135deg,#1e2a5e,#2a3a7a)" },
    { id: "pearl",   label: "Soft Pearl", swatch: "linear-gradient(135deg,#f6f7fb,#e5e8ef)" },
    { id: "champagne", label: "Champagne", swatch: "linear-gradient(135deg,#f5e8a8,#d4af37)" },
    { id: "plain",   label: "Plain White", swatch: "#ffffff" },
  ],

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

  // Applies a saved { type, value } to the page. Called once at load
  // time (below) and again immediately whenever the user picks something
  // new in the picker, so the change is visible before the modal even closes.
  _apply(saved) {
    if (!saved || saved.type === "default") {
      document.body.style.backgroundImage = "";
      document.body.style.backgroundColor = "";
      return;
    }
    if (saved.type === "image") {
      document.body.style.backgroundImage = `url(${saved.value})`;
      document.body.style.backgroundColor = "";
      return;
    }
    if (saved.type === "gradient") {
      document.body.style.backgroundImage = saved.value;
      document.body.style.backgroundColor = "";
      return;
    }
    if (saved.type === "color") {
      document.body.style.backgroundImage = "none";
      document.body.style.backgroundColor = saved.value;
    }
  },

  applyStored() {
    Background._apply(Background._read());
  },

  // Downscale + recompress an uploaded photo before storing it. Raw
  // phone-camera photos can be 5-10MB+, which alone can blow through
  // localStorage's ~5-10MB per-origin limit (especially once card
  // photos, invoice photos, and everything else this app already
  // stores there are added up) and make every page load noticeably
  // slower. Capping the longest edge at 1920px and re-encoding as
  // ~80%-quality JPEG keeps a background image visually sharp while
  // usually landing well under 500KB.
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
          canvas.getContext("2d").drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL("image/jpeg", 0.8));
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
      const dataUrl = await Background._resizeImage(file);
      const saved = { type: "image", value: dataUrl };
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
    const saved = id === "default"
      ? { type: "default" }
      : { type: isGradient ? "gradient" : "color", value: preset.swatch };
    Background._apply(saved);
    const ok = Background._write(saved);
    showToast(ok ? `✓ Background set to ${preset.label}` : "⚠ Applied, but couldn't be saved for next time (storage full)");
    closeModal();
  },

  openPicker() {
    const current = Background._read();
    const swatchHtml = Background.presets.map(p => {
      const isGradient = p.swatch.startsWith("linear-gradient");
      const isDefault = p.id === "default";
      const isActive = isDefault
        ? (!current || current.type === "default")
        : (current && current.type === (isGradient ? "gradient" : "color") && current.value === p.swatch);
      return `
        <button type="button" onclick="Background.usePreset('${p.id}')"
          style="width:100%;aspect-ratio:1;border-radius:10px;border:2px solid ${isActive ? "var(--color-primary)" : "var(--color-border)"};
                 background:${p.swatch};cursor:pointer;position:relative;padding:0;"
          title="${p.label}">
          ${isActive ? `<span style="position:absolute;top:4px;right:4px;background:white;border-radius:50%;width:18px;height:18px;display:grid;place-items:center;font-size:11px;">✓</span>` : ""}
        </button>
        <div style="font-size:10.5px;text-align:center;color:var(--color-text-muted);margin-top:3px;">${p.label}</div>
      `;
    }).join("");

    const html = `
      <div class="modal-content" style="max-width:420px;">
        <button class="modal-close" aria-label="Close" onclick="closeModal()">×</button>
        <h2 style="margin:0 0 4px;font-size:16px;">🖼️ Background</h2>
        <div style="font-size:12.5px;color:var(--color-text-muted);margin-bottom:16px;">Choose a photo or a preset — saved on this device.</div>

        <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin-bottom:20px;">
          ${swatchHtml}
        </div>

        <label class="btn btn-primary" style="width:100%;justify-content:center;cursor:pointer;">
          📷 Upload your own photo
          <input type="file" accept="image/*" style="display:none;" onchange="Background.handleFileInput(this)">
        </label>
        <div style="font-size:11px;color:var(--color-text-muted);margin-top:8px;text-align:center;">
          Large photos are automatically resized to keep things fast.
        </div>
      </div>
    `;
    document.getElementById("modal").innerHTML = html;
    document.getElementById("modalBackdrop").hidden = false;
  },
};

// Apply immediately at script-load time (not DOMContentLoaded) to avoid
// a flash of the default photo before the saved choice takes effect —
// see the file-level comment above for why this can't wait for other
// modules like client-portal.js to finish loading first.
Background.applyStored();

if (typeof window !== "undefined") window.Background = Background;