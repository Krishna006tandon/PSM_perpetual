import * as pdfjsLib from 'pdfjs-dist';

pdfjsLib.GlobalWorkerOptions.workerSrc = `${window.location.origin}/pdf.worker.min.js`;

/**
 * Renders every page of an uploaded PDF URL into PNG data URLs
 * so multi-page PDF drawings appear inline in both Live Preview and Print/Save-to-PDF.
 */
export async function renderPdfPagesToImages(pdfUrl, scale = 1.6, maxPages = 20) {
  const loadingTask = pdfjsLib.getDocument({ url: pdfUrl, withCredentials: false });
  const pdf = await loadingTask.promise;
  const pageCount = Math.min(pdf.numPages, maxPages);
  const images = [];

  for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    canvas.width = viewport.width;
    canvas.height = viewport.height;

    await page.render({ canvasContext: context, viewport }).promise;
    images.push(canvas.toDataURL('image/png'));
  }

  return images;
}

/**
 * Renders all PDF entries in nodeMarkedPids and returns a map: { [pid._id]: string[] }
 */
export async function renderAllMarkedPdfPids(nodeMarkedPids = [], backendOrigin = '') {
  const result = {};
  const pdfItems = (nodeMarkedPids || []).filter((pid) => {
    const mime = (pid.mimeType || '').toLowerCase();
    const name = (pid.originalFileName || pid.attachmentPath || '').toLowerCase();
    return mime === 'application/pdf' || name.endsWith('.pdf');
  });

  await Promise.all(
    pdfItems.map(async (pid) => {
      try {
        const url = `${backendOrigin}${pid.attachmentPath}`;
        const imgs = await renderPdfPagesToImages(url);
        if (imgs.length > 0) {
          result[String(pid._id)] = imgs;
        }
      } catch (err) {
        console.error(`Failed to render PDF pages for ${pid.originalFileName}:`, err);
      }
    })
  );

  return result;
}
