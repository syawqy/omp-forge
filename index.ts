/**
 * Forge — OpenAI-compatible image gen/edit + reference search for Oh My Pi.
 */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { generateImage, editImage, verifyImage, searchReferences, downloadReference } from "./image-tools";

export default function forgeExtension(pi: ExtensionAPI) {
  const z = pi.zod;
  pi.setLabel("Forge — Image Gen + Ref Search");

  pi.registerTool({
    name: "search_references",
    label: "Search Design References",
    description: "Search reference images on curated design sites. Categories: uiux, game, general, color, font, landing, icon, mobile.",
    parameters: z.object({
      query: z.string().describe("Search query"),
      category: z.string().optional().describe("Site filter: uiux | game | general | color | font | landing | icon | mobile"),
      max_results: z.number().optional().describe("Max results (default 6)"),
    }),
    async execute(_id, params, signal) {
      if (signal?.aborted) return { content: [{ type: "text" as const, text: "Cancelled" }] };
      const p = params as Record<string, unknown>;
      return { content: [{ type: "text" as const, text: await searchReferences({ query: p.query as string, category: p.category as string | undefined, max_results: (p.max_results as number) || 6 }) }] };
    },
  });

  pi.registerTool({
    name: "download_reference",
    label: "Download Reference Image",
    description: "Download a reference image, save locally, analyze dimensions + color palette.",
    parameters: z.object({
      url: z.string().describe("Image URL to download"),
      filename: z.string().describe("Output filename (e.g. 'ref_dashboard.png')"),
      save_dir: z.string().optional().describe("Save directory (default: references/)"),
    }),
    async execute(_id, params, signal) {
      if (signal?.aborted) return { content: [{ type: "text" as const, text: "Cancelled" }] };
      const p = params as Record<string, unknown>;
      return { content: [{ type: "text" as const, text: await downloadReference({ url: p.url as string, filename: p.filename as string, save_dir: (p.save_dir as string) || "references" }) }] };
    },
  });

  pi.registerTool({
    name: "generate_image",
    label: "Generate Image",
    description: "Generate image from text prompt via OpenAI-compatible API (/v1/images/generations). Auto-compresses to WebP.",
    parameters: z.object({
      prompt: z.string().describe("Image description"),
      filename: z.string().describe("Output filename — saved as .webp"),
      save_dir: z.string().optional().describe("Directory (default: assets/images/)"),
      quality: z.number().optional().describe("WebP quality 1-100 (default 80)"),
      max_size: z.number().optional().describe("Max px (default 512)"),
      size: z.string().optional().describe("API size (default: 1024x1024)"),
      style_reference: z.string().optional().describe("Base frame prompt for animation consistency"),
    }),
    async execute(_id, params, signal) {
      if (signal?.aborted) return { content: [{ type: "text" as const, text: "Cancelled" }] };
      const p = params as Record<string, unknown>;
      return { content: [{ type: "text" as const, text: await generateImage({ prompt: p.prompt as string, filename: p.filename as string, save_dir: (p.save_dir as string) || "assets/images", quality: (p.quality as number) || 80, max_size: (p.max_size as number) || 512, size: (p.size as string) || "1024x1024", style_reference: p.style_reference as string | undefined }) }] };
    },
  });

  pi.registerTool({
    name: "edit_image",
    label: "Edit Image (img2img)",
    description: "Edit image via OpenAI-compatible img2img API (/v1/images/edits). Best for animation frames, style variations.",
    parameters: z.object({
      source_image: z.string().describe("Source image path"),
      prompt: z.string().describe("What to change"),
      filename: z.string().describe("Output filename"),
      save_dir: z.string().optional().describe("Save directory (default: assets/images/)"),
      mask: z.string().optional().describe("Mask PNG. Transparent=editable"),
      quality: z.number().optional().describe("WebP quality (default 80)"),
      max_size: z.number().optional().describe("Max px (default 512)"),
      size: z.string().optional().describe("API size (default: 1024x1024)"),
    }),
    async execute(_id, params, signal) {
      if (signal?.aborted) return { content: [{ type: "text" as const, text: "Cancelled" }] };
      const p = params as Record<string, unknown>;
      return { content: [{ type: "text" as const, text: await editImage({ source_image: p.source_image as string, prompt: p.prompt as string, filename: p.filename as string, save_dir: (p.save_dir as string) || "assets/images", mask: p.mask as string | undefined, quality: (p.quality as number) || 80, max_size: (p.max_size as number) || 512, size: (p.size as string) || "1024x1024" }) }] };
    },
  });

  pi.registerTool({
    name: "verify_image",
    label: "Verify Image",
    description: "Verify image: dimensions, colors, transparency.",
    parameters: z.object({
      image_path: z.string().describe("Image path"),
      expected: z.string().describe("What it should show"),
    }),
    async execute(_id, params, signal) {
      if (signal?.aborted) return { content: [{ type: "text" as const, text: "Cancelled" }] };
      const p = params as Record<string, unknown>;
      return { content: [{ type: "text" as const, text: await verifyImage({ image_path: p.image_path as string, expected: p.expected as string }) }] };
    },
  });

  pi.on("session_start", async (_event, ctx) => {
    const ok = !!process.env.IMAGE_API_KEY;
    ctx.ui.notify(ok ? "Forge loaded (image API ready)" : "Forge loaded (IMAGE_API_KEY not set)", ok ? "info" : "warning");
  });
}
