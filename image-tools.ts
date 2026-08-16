/**
 * Image generation client — OpenAI-compatible API.
 * Works with any provider using /v1/images/* endpoints.
 * Config: IMAGE_API_KEY, IMAGE_BASE_URL, IMAGE_MODEL.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { join, basename } from "path";

function getConfig() {
  return {
    apiKey: process.env.IMAGE_API_KEY || "",
    baseUrl: process.env.IMAGE_BASE_URL || "https://api.openai.com/v1",
    model: process.env.IMAGE_MODEL || "gpt-image-2",
  };
}

async function downloadImageContent(imgData: Record<string, unknown>): Promise<Buffer> {
  if ("url" in imgData) {
    const url = imgData.url as string;
    if (url.startsWith("data:")) return Buffer.from(url.split(",", 2)[1] || "", "base64");
    const resp = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!resp.ok) throw new Error(`Download failed: ${resp.status}`);
    return Buffer.from(await resp.arrayBuffer());
  }
  if ("b64_json" in imgData) return Buffer.from(imgData.b64_json as string, "base64");
  throw new Error("No url or b64_json in response");
}

async function compressToWebp(input: Buffer, outputPath: string, quality = 80, maxSize = 512): Promise<boolean> {
  try {
    const sharp = (await import("sharp")).default;
    let img = sharp(input);
    const meta = await img.metadata();
    if (meta.width && meta.width > maxSize) img = img.resize({ width: maxSize, height: maxSize, fit: "inside", withoutEnlargement: true });
    await img.webp({ quality, effort: 6 }).toFile(outputPath);
    return true;
  } catch {}
  return false;
}

async function saveImage(content: Buffer, saveDir: string, stem: string, filename: string, quality = 80, maxSize = 512): Promise<string> {
  mkdirSync(saveDir, { recursive: true });
  const orig = content.length;
  const webpPath = join(saveDir, `${stem}.webp`);
  const saved = await compressToWebp(content, webpPath, quality, maxSize);
  if (saved && existsSync(webpPath)) {
    const sz = require("fs").statSync(webpPath).size;
    return `OK: Saved ${stem}.webp (${sz.toLocaleString()} bytes, ${((1 - sz / orig) * 100).toFixed(0)}% smaller) -> ${webpPath}\nUse: new Image(); img.src = '${webpPath}';`;
  }
  const pngPath = join(saveDir, filename);
  writeFileSync(pngPath, content);
  return `OK: Saved ${filename} (${orig.toLocaleString()} bytes) -> ${pngPath}\nUse: new Image(); img.src = '${pngPath}';`;
}

export async function generateImage(args: { prompt: string; filename: string; save_dir?: string; quality?: number; max_size?: number; style_reference?: string; size?: string }): Promise<string> {
  const { apiKey, baseUrl, model } = getConfig();
  if (!apiKey) return "ERROR: IMAGE_API_KEY not set";
  const { prompt, filename, save_dir = "assets/images", quality = 80, max_size = 512, style_reference, size = "1024x1024" } = args;
  const stem = basename(filename).replace(/\.[^.]+$/, "");
  let fullPrompt = prompt;
  if (style_reference) fullPrompt = `${prompt}. CRITICAL: Use the EXACT SAME character design as this reference: ${style_reference}. Same colors, same outfit, same proportions, same art style. Only the POSE/FRAME should change.`;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 300_000);
  try {
    const resp = await fetch(`${baseUrl}/images/generations`, { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" }, body: JSON.stringify({ model, prompt: fullPrompt, n: 1, size }), signal: ac.signal });
    if (!resp.ok) { const body = await resp.text(); return `ERROR: API ${resp.status}: ${body.slice(0, 300)}`; }
    const data = (await resp.json()) as { data?: Record<string, unknown>[] };
    if (!data.data?.length) return "ERROR: No image data in response";
    return await saveImage(await downloadImageContent(data.data[0]), save_dir, stem, filename, quality, max_size);
  } catch (e: any) { return e?.name === "AbortError" ? "ERROR: Timeout (300s)" : `ERROR: generate_image: ${e?.message || e}`; }
  finally { clearTimeout(timer); }
}

export async function editImage(args: { source_image: string; prompt: string; filename: string; save_dir?: string; mask?: string; quality?: number; max_size?: number; size?: string }): Promise<string> {
  const { apiKey, baseUrl, model } = getConfig();
  if (!apiKey) return "ERROR: IMAGE_API_KEY not set";
  const { source_image, prompt, filename, save_dir = "assets/images", mask, quality = 80, max_size = 512, size = "1024x1024" } = args;
  const stem = basename(filename).replace(/\.[^.]+$/, "");
  if (!existsSync(source_image)) return `ERROR: Source not found: ${source_image}`;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 300_000);
  try {
    const fd = new FormData();
    fd.append("model", model); fd.append("prompt", prompt); fd.append("n", "1"); fd.append("size", size);
    fd.append("image", new Blob([readFileSync(source_image)], { type: "image/png" }), basename(source_image));
    if (mask && existsSync(mask)) fd.append("mask", new Blob([readFileSync(mask)], { type: "image/png" }), basename(mask));
    const resp = await fetch(`${baseUrl}/images/edits`, { method: "POST", headers: { Authorization: `Bearer ${apiKey}` }, body: fd, signal: ac.signal });
    if (!resp.ok) { const body = await resp.text(); return `ERROR: API ${resp.status}: ${body.slice(0, 300)}`; }
    const data = (await resp.json()) as { data?: Record<string, unknown>[] };
    if (!data.data?.length) return "ERROR: No image data";
    return await saveImage(await downloadImageContent(data.data[0]), save_dir, stem, filename, quality, max_size);
  } catch (e: any) { return e?.name === "AbortError" ? "ERROR: Timeout (300s)" : `ERROR: edit_image: ${e?.message || e}`; }
  finally { clearTimeout(timer); }
}

export async function verifyImage(args: { image_path: string; expected: string }): Promise<string> {
  const { image_path, expected } = args;
  if (!existsSync(image_path)) return `ERROR: Not found: ${image_path}`;
  try {
    let info: Record<string, any> = {};
    try {
      const sharp = (await import("sharp")).default;
      const img = sharp(image_path);
      const meta = await img.metadata();
      info = { format: meta.format, mode: meta.channels === 4 ? "RGBA" : "RGB", size: `${meta.width}x${meta.height}`, bytes: require("fs").statSync(image_path).size };
      if (meta.channels === 4) { const { dominant } = await img.stats(); if (dominant) info.color = `rgb(${dominant.r},${dominant.g},${dominant.b})`; }
    } catch { info = { bytes: require("fs").statSync(image_path).size }; }
    return `Image: ${image_path}\n  ${info.format || "?"} ${info.mode || "?"} ${info.size || "?"} ${info.bytes?.toLocaleString() || "?"} bytes\n${info.color ? `  Color: ${info.color}\n` : ""}\nExpected: ${expected}`;
  } catch (e: any) { return `ERROR: ${e?.message || e}`; }
}

/* ========== search_references ========== */

const SITES: Record<string, { label: string; domains: string[] }> = {
  uiux: { label: "UI/UX", domains: ["dribbble.com", "behance.net", "mobbin.com", "collectui.com"] },
  game: { label: "Game Art", domains: ["artstation.com", "itch.io", "opengameart.org", "kenney.nl", "lospec.com"] },
  general: { label: "General", domains: ["pinterest.com", "unsplash.com", "pexels.com"] },
  color: { label: "Colors", domains: ["coolors.co", "colorhunt.co", "paletton.com"] },
  font: { label: "Typography", domains: ["fonts.google.com", "fontpair.co", "type-scale.com"] },
  landing: { label: "Landing Pages", domains: ["saaslandingpage.com", "landingfolio.com", "onepagelove.com", "godly.website"] },
  icon: { label: "Icons", domains: ["lucide.dev", "heroicons.com", "iconoir.com", "undraw.co"] },
  mobile: { label: "Mobile", domains: ["mobbin.com", "screenlane.com", "uigarage.net"] },
};

export async function searchReferences(args: { query: string; category?: string; max_results?: number }): Promise<string> {
  const { query, category, max_results = 6 } = args;
  let q = query;
  if (category && SITES[category]) {
    const siteFilter = SITES[category].domains.slice(0, 2).map(d => `site:${d}`).join(" OR ");
    q = `${query} ${siteFilter}`;
  }
  try {
    const puppeteer = await import("puppeteer-core");
    const browser = await puppeteer.default.launch({
      executablePath: "/usr/bin/google-chrome",
      headless: "new" as any,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
    });
    try {
      const page = await browser.newPage();
      await page.setUserAgent("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36");
      // Navigate to DuckDuckGo images
      const url = `https://duckduckgo.com/?q=${encodeURIComponent(q)}&ia=images&iax=images`;
      await page.goto(url, { waitUntil: "networkidle2", timeout: 20_000 });
      // Wait for image tiles to load
      await page.waitForSelector('img[data-src]', { timeout: 8_000 }).catch(() => {});
      // Extract image data from the page
      const results = await page.evaluate((max: number) => {
        const items: Array<{ title: string; image: string; source: string; thumbnail: string }> = [];
        // DDG image tiles
        const tiles = document.querySelectorAll('[data-testid="imgtile"], .tile--img, .image-cell, .js-image-cell');
        tiles.forEach((tile) => {
          if (items.length >= max) return;
          const img = tile.querySelector('img');
          const link = tile.querySelector('a');
          if (!img) return;
          const src = img.getAttribute('data-src') || img.src || '';
          if (!src || src.startsWith('data:')) return;
          const title = img.alt || (link?.title) || '';
          const source = link?.href || '';
          items.push({ title: title.slice(0, 80), image: src, source, thumbnail: src });
        });
        // Fallback: grab any large images
        if (items.length === 0) {
          document.querySelectorAll('img').forEach((img) => {
            if (items.length >= max) return;
            const src = img.getAttribute('data-src') || img.src || '';
            if (!src || src.startsWith('data:') || src.includes('logo') || src.includes('icon')) return;
            if (img.naturalWidth < 50 || img.naturalHeight < 50) return;
            items.push({ title: img.alt || '', image: src, source: '', thumbnail: src });
          });
        }
        return items;
      }, max_results);
      await browser.close();
      if (!results.length) {
        const sites = Object.values(SITES).map(v => `  ${v.label}: ${v.domains.join(", ")}`).join("\n");
        return `No images found for "${query}" via DDG.\n\nDirect links:\n${sites.map(s => `  • ${s}`).join("\n")}`;
      }
      const out = [`Found ${results.length} images for "${query}":\n`];
      results.forEach((r: any, i: number) => {
        out.push(`${i + 1}. ${r.title || "Untitled"}`);
        out.push(`   Image: ${r.image}`);
        if (r.source) out.push(`   Source: ${r.source}`);
        out.push("");
      });
      out.push(`Download first: download_reference(url="${results[0]?.image || ""}", filename="ref_1.png")`);
      return out.join("\n");
    } catch (e: any) {
      await browser.close().catch(() => {});
      throw e;
    }
  } catch (e: any) { return `ERROR: search_references: ${e?.message || e}`; }
}

export async function downloadReference(args: { url: string; filename: string; save_dir?: string }): Promise<string> {
  const { url, filename, save_dir = "references" } = args;
  try {
    mkdirSync(save_dir, { recursive: true });
    const resp = await fetch(url, { signal: AbortSignal.timeout(30_000), headers: { "User-Agent": "OMP-Forge/1.0" } });
    if (!resp.ok) return `ERROR: HTTP ${resp.status}`;
    const ct = resp.headers.get("content-type") || "";
    const buf = Buffer.from(await resp.arrayBuffer());
    if (buf.length < 1000) return "ERROR: Too small, not an image";
    let ext = "png"; if (ct.includes("webp")) ext = "webp"; else if (ct.includes("jpeg") || ct.includes("jpg")) ext = "jpg"; else if (ct.includes("gif")) ext = "gif";
    const stem = filename.replace(/\.[^.]+$/, "");
    const outPath = join(save_dir, `${stem}.${ext}`);
    writeFileSync(outPath, buf);
    let analysis = "";
    try {
      const sharp = (await import("sharp")).default;
      const img = sharp(buf); const meta = await img.metadata(); const stats = await img.stats();
      analysis = `\n  ${meta.width}x${meta.height} ${meta.format}`;
      if (stats.dominant) analysis += ` | dominant: rgb(${stats.dominant.r},${stats.dominant.g},${stats.dominant.b})`;
    } catch {}
    return `Saved -> ${outPath} (${buf.length.toLocaleString()} bytes)${analysis}`;
  } catch (e: any) { return `ERROR: ${e?.message || e}`; }
}
