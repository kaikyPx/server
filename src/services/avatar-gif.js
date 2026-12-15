'use strict';

// Validação estrutural limitada: mantém os bytes originais e não decodifica LZW.
// Restringe dimensões e trabalho de composição para avatares exibidos em listas.
function isSafeGif(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 14 || buffer.length > 512 * 1024) return false;
  if (!['GIF87a', 'GIF89a'].includes(buffer.toString('ascii', 0, 6))) return false;
  const width = buffer.readUInt16LE(6), height = buffer.readUInt16LE(8);
  if (!width || !height || width > 1024 || height > 1024) return false;
  let offset = 13, frames = 0;
  const tableBytes = flags => flags & 0x80 ? 3 * (1 << ((flags & 7) + 1)) : 0;
  const globalTable = tableBytes(buffer[10]);
  offset += globalTable;
  function subBlocks(requireData = false) {
    let hasData = false;
    while (offset < buffer.length) {
      const size = buffer[offset++];
      if (!size) return !requireData || hasData;
      if (offset + size > buffer.length) return false;
      hasData = true;
      offset += size;
    }
    return false;
  }
  while (offset < buffer.length) {
    const type = buffer[offset++];
    if (type === 0x3b) return frames > 0 && offset === buffer.length;
    if (type === 0x21) {
      if (offset >= buffer.length) return false;
      const label = buffer[offset++];
      if (label === 0xf9) {
        if (offset + 6 > buffer.length || buffer[offset] !== 4 || buffer[offset + 5] !== 0) return false;
        offset += 6;
      } else if (!subBlocks()) return false;
      continue;
    }
    if (type !== 0x2c || offset + 9 > buffer.length) return false;
    const x = buffer.readUInt16LE(offset), y = buffer.readUInt16LE(offset + 2);
    const w = buffer.readUInt16LE(offset + 4), h = buffer.readUInt16LE(offset + 6);
    const localTable = tableBytes(buffer[offset + 8]);
    if (!w || !h || x + w > width || y + h > height || (!globalTable && !localTable)) return false;
    if (++frames > 300 || frames * width * height > 100_000_000) return false;
    offset += 9 + localTable;
    if (offset >= buffer.length || buffer[offset] < 2 || buffer[offset] > 8) return false;
    offset++;
    if (!subBlocks(true)) return false;
  }
  return false;
}
module.exports = { isSafeGif };
