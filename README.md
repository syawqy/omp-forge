# omp-forge

Oh My Pi plugin for image generation, sprite tools, and reference search.

## Tools

| Tool | Description |
|------|-------------|
| `generate_image` | Text-to-image via OpenAI-compatible API |
| `edit_image` | Image-to-image with mask/prompt |
| `verify_image` | Validate generated images |
| `search_references` | DDG image search with site filters |
| `download_reference` | Download + analyze reference images |

## Install

```bash
omp plugin install syawqy/omp-forge
```

Or manually:
```bash
git clone https://github.com/syawqy/omp-forge.git ~/.omp/agent/extensions/forge
cd ~/.omp/agent/extensions/forge && npm install
omp config set extensions '["/home/ubuntu/.omp/agent/extensions/forge/index.ts"]'
```

## Config

```bash
export IMAGE_API_KEY="your-api-key"
export IMAGE_BASE_URL="https://api.example.com/v1"  # must include /v1
export IMAGE_MODEL="gpt-image-2"
```

## License

MIT
