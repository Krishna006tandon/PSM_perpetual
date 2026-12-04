/**
 * Sorts study nodes consistently by numeric `order`, then natural/numeric
 * `nodeNumber` (so "2" comes before "10"), then `createdAt` / `_id`.
 */
const compareNodes = (a, b) => {
  const orderA = typeof a?.order === 'number' ? a.order : Number.MAX_SAFE_INTEGER;
  const orderB = typeof b?.order === 'number' ? b.order : Number.MAX_SAFE_INTEGER;
  if (orderA !== orderB) return orderA - orderB;

  const numA = (a?.nodeNumber ?? '').toString().trim();
  const numB = (b?.nodeNumber ?? '').toString().trim();
  if (numA && numB) {
    const cmp = numA.localeCompare(numB, undefined, { numeric: true, sensitivity: 'base' });
    if (cmp !== 0) return cmp;
  } else if (numA || numB) {
    return numA ? -1 : 1;
  }

  const timeA = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
  const timeB = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
  if (timeA !== timeB) return timeA - timeB;

  return String(a?._id || '').localeCompare(String(b?._id || ''));
};

const sortNodes = (nodes = []) => [...nodes].sort(compareNodes);

module.exports = { compareNodes, sortNodes };
