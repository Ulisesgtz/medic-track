// Where tesseract.js downloads its worker, WASM core and Spanish data from. They are fixed here (not left to the
// library's defaults) so a version bump cannot change them silently. They must match frontend/public/_headers
// (script-src and connect-src); ocrAssets.test.ts checks it, along with the versions in node_modules.
export const OCR_WORKER_PATH = 'https://cdn.jsdelivr.net/npm/tesseract.js@v7.0.0/dist/worker.min.js'
export const OCR_CORE_PATH = 'https://cdn.jsdelivr.net/npm/tesseract.js-core@v7.0.0/'
export const OCR_LANG_PATH = 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/spa/4.0.0_best_int'
