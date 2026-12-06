# Using Esptool-JS in a Typescript environment

Typescript example shows basic usage of esptool-js in static html js website with Webserial. The main code is in `src/index.ts` which is called in the `index.html`. 

We are using Parcel to bundle resulting files for simplicity here.

**NOTE:** This example is linked to the documentation generated from the source code. You could remove such dependency if necessary by remove `./docs/index.html` from `src/index.html` if you need so. NPM commands used below will generate documentation as well.

## Online firmware picker

The WebUI can download firmware from the company's firmware host and prepare it for flashing. The picker only
appears after a device is connected. Pick a project and a version (the dropdown lists `latest` plus the known
versions; `自定义版本…` accepts any version), choose the flash method and click **Confirm** to download it:

- **Update firmware** downloads `update.bin` and writes it to `0x10000`.
- **Full flash** downloads `merged.bin` and writes it to `0x0`.

Selecting options does not download anything by itself: the firmware is downloaded only when **Confirm** is clicked,
verified against `version.json` (size + SHA-256) and the ESP image chip id, and inserted into the flash table with the
write address preset. Changing a selection clears the applied firmware and asks for confirmation again. Firmware is
served from the browser HTTP cache on later visits. The tool is designed to run on the same origin
as the firmware host (`https://dl.acenova.tech`); `.proxyrc.json` provides the same behaviour for `npm run dev`.

See [ONLINE-FIRMWARE.md](./ONLINE-FIRMWARE.md) for the project catalog, deployment/CORS notes, local development
and troubleshooting. To add another product to the dropdown, follow [ADDING-PROJECTS.md](./ADDING-PROJECTS.md).

## Testing it locally

```
npm install
npm run dev
```

Then open http://localhost:1234 in Chrome or Edge. The `npm run dev` step will call Parcel which start a local http server serving `index.html` with compiled `index.ts`.

## Generate build to publish

Build the library from the repository root first, so `lib/` exists:

```
npm install
npm run build
cd examples/typescript
npm install
npm run build
```

`npm run dev` and `npm run build` generate API docs at the repository root, then copy them into `dist/docs`. `npm run build` writes the static site to `dist/` with relative URLs (`--public-url ./`) so it can be served from a subdirectory.

The Pages workflow publishes `dist/` to the `gh-pages` branch. Set Pages to deploy from the `gh-pages` branch and the `/ (root)` folder. The site is https://espressif.github.io/esptool-js/ and the API reference is https://espressif.github.io/esptool-js/docs/. A pull request from the same repository publishes a preview at `https://espressif.github.io/esptool-js/pr-preview/pr-<number>/`.