# bgrmv.com

A static, client-side photo background remover. Upload the contents of this folder to the hosting account's public web root using FTP. No server runtime, build step, SSH, or Python/Node installation is required.

## Files

- `index.html` — accessible page structure and controls
- `style.css` — responsive light/dark interface
- `app.js` — browser inference, queue, editor, downloads and privacy cleanup
- `i18n.js` — Turkish, English, German, Spanish and French interface copy

## AI model and privacy

The site uses Transformers.js 4.3.2 with the MIT-licensed browser re-export `studioludens/birefnet-lite-512`. The original 1024×1024 ONNX model can load and then fail during `OrtRun()` because of large intermediate tensors in browser memory; the 512×512 re-export is built for browser inference. Its model file is about 94 MB for WebGPU and 183 MB for the CPU fallback. The browser loads and caches it automatically when the first photo is processed; visitors do not install a package or manually download a file. A current browser and internet connection are needed. User photos remain local. Use HTTPS for deployment; WebGPU is tried first and WASM is the fallback.

The model and processor are pinned to Hugging Face revision `962e679` so a later change to the repository's `main` branch is not silently picked up. User-selected image bytes are checked against JPEG/PNG/WEBP signatures; unsupported and disguised formats are rejected. Images above 16 megapixels or 20 MB are rejected to reduce browser memory exhaustion risk. Browser storage failures are handled without stopping the interface.

The controls support up to five photos in the current batch, PNG downloads, a two-minute in-memory expiry, and canvas erase/restore editing. The editor's restore brush samples pixels from the original photo.

On first visit, the interface follows the first supported language in the browser's preferred-language list and falls back to English. A language selected manually in the menu is remembered for later visits.

## Notes

- `.htaccess` is provided for Apache shared hosting. It redirects HTTP to HTTPS, adds security headers and a restrictive Content Security Policy, and denies requests for common hidden/backup/database files. It requires `mod_rewrite`, `mod_headers`, and Apache 2.4 authorization support; the directives are guarded so missing modules do not cause an error. The HTTPS redirect assumes an active certificate for `bgrmv.com`. Other hosting platforms need equivalent headers and redirect rules in their control panel.
- The JavaScript library is version-pinned on jsDelivr; the model is revision-pinned on Hugging Face. If either service is unavailable, AI processing cannot start. Third-party delivery is still a supply-chain dependency; for stronger control, self-host audited runtime/model files or use a trusted CDN with immutable assets.
- The site has no server-side upload endpoint, account system, or database. This keeps image processing local, but it cannot stop someone with access to the hosting panel, FTP credentials, DNS, or CDN account from replacing site files. Use FTPS where available, a unique password and MFA for hosting/DNS/CDN accounts, restrict FTP access to the web root, and keep an offline backup.
- The browser-ready BiRefNet 512 model trades some fine edge detail on very large photos for a much lower inference memory footprint; it retains the BiRefNet Lite weights and is MIT licensed.
- Processing quality varies by photo. Hair, transparent materials, shadows and fine texture may still need manual correction.
