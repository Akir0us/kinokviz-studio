(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.KinokvizQR = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // Pure offline QR Code generator (Byte mode, ECC Level L, Versions 1..6: up to 134 bytes)
  const VER_SPECS = [
    null,
    { size: 21, totalCodewords: 26, ecCodewords: 7, blocks: [19] },
    { size: 25, totalCodewords: 44, ecCodewords: 10, blocks: [34] },
    { size: 29, totalCodewords: 70, ecCodewords: 15, blocks: [55] },
    { size: 33, totalCodewords: 100, ecCodewords: 20, blocks: [80] },
    { size: 37, totalCodewords: 134, ecCodewords: 26, blocks: [108] },
    { size: 41, totalCodewords: 172, ecCodewords: 18, blocks: [68, 68] }
  ];
  const ALIGN_POS = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34] };

  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  })();

  function gfMul(a, b) {
    return (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function rsGenerator(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], EXP[i]);
      }
      poly = next;
    }
    return poly;
  }

  function rsRemainder(data, ecLen) {
    const gen = rsGenerator(ecLen);
    const res = data.concat(new Array(ecLen).fill(0));
    for (let i = 0; i < data.length; i++) {
      const coef = res[i];
      if (coef !== 0) {
        for (let j = 0; j < gen.length; j++) {
          res[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return res.slice(data.length);
  }

  function encodeBytes(str) {
    if (typeof TextEncoder !== "undefined") return Array.from(new TextEncoder().encode(str));
    const arr = [];
    for (let i = 0; i < str.length; i++) arr.push(str.charCodeAt(i) & 0xff);
    return arr;
  }

  function buildMatrix(text) {
    const bytes = encodeBytes(String(text || ""));
    let ver = 1;
    while (ver < VER_SPECS.length) {
      const cap = VER_SPECS[ver].blocks.reduce((a, b) => a + b, 0) - 2;
      if (bytes.length <= cap) break;
      ver++;
    }
    if (ver >= VER_SPECS.length) ver = VER_SPECS.length - 1;
    const spec = VER_SPECS[ver];
    const totalData = spec.blocks.reduce((a, b) => a + b, 0);

    const bits = [];
    function pushBits(val, len) {
      for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    }
    pushBits(4, 4); // Byte mode
    pushBits(Math.min(bytes.length, totalData - 2), 8);
    for (let i = 0; i < Math.min(bytes.length, totalData - 2); i++) pushBits(bytes[i], 8);
    pushBits(0, Math.min(4, totalData * 8 - bits.length));
    while (bits.length % 8 !== 0) bits.push(0);

    const codewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      codewords.push(b);
    }
    const padBytes = [0xec, 0x11];
    let pIdx = 0;
    while (codewords.length < totalData) {
      codewords.push(padBytes[pIdx++ % 2]);
    }

    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (const bLen of spec.blocks) {
      const blk = codewords.slice(offset, offset + bLen);
      offset += bLen;
      dataBlocks.push(blk);
      ecBlocks.push(rsRemainder(blk, spec.ecCodewords));
    }
    const finalBytes = [];
    const maxD = Math.max.apply(null, spec.blocks);
    for (let i = 0; i < maxD; i++) {
      for (const db of dataBlocks) if (i < db.length) finalBytes.push(db[i]);
    }
    for (let i = 0; i < spec.ecCodewords; i++) {
      for (const eb of ecBlocks) if (i < eb.length) finalBytes.push(eb[i]);
    }

    const N = spec.size;
    const mat = Array.from({ length: N }, () => new Array(N).fill(-1));
    const reserved = Array.from({ length: N }, () => new Array(N).fill(false));

    function setMod(r, c, v, isRes) {
      if (r >= 0 && r < N && c >= 0 && c < N) {
        mat[r][c] = v ? 1 : 0;
        if (isRes) reserved[r][c] = true;
      }
    }
    function placeFinder(r0, c0) {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const in7 = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const dark = in7 && (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setMod(r0 + dr, c0 + dc, dark ? 1 : 0, true);
        }
      }
    }
    placeFinder(0, 0);
    placeFinder(0, N - 7);
    placeFinder(N - 7, 0);

    const ap = ALIGN_POS[ver];
    for (const r of ap) {
      for (const c of ap) {
        if ((r === 6 && c === 6) || (r === 6 && c === N - 7) || (r === N - 7 && c === 6)) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
            setMod(r + dr, c + dc, dark ? 1 : 0, true);
          }
        }
      }
    }
    for (let i = 8; i < N - 8; i++) {
      setMod(6, i, i % 2 === 0 ? 1 : 0, true);
      setMod(i, 6, i % 2 === 0 ? 1 : 0, true);
    }
    setMod(N - 8, 8, 1, true);
    for (let i = 0; i < 9; i++) {
      if (i !== 6) { reserved[8][i] = true; reserved[i][8] = true; }
    }
    for (let i = 0; i < 8; i++) {
      reserved[8][N - 1 - i] = true;
      reserved[N - 1 - i][8] = true;
    }

    const bitStream = [];
    for (const b of finalBytes) {
      for (let i = 7; i >= 0; i--) bitStream.push((b >> i) & 1);
    }
    let bitIdx = 0;
    let up = true;
    for (let col = N - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      for (let step = 0; step < N; step++) {
        const row = up ? N - 1 - step : step;
        for (const dc of [0, -1]) {
          const c = col + dc;
          if (!reserved[row][c]) {
            const bit = bitIdx < bitStream.length ? bitStream[bitIdx++] : 0;
            const mask = ((row + c) % 2 === 0) ? 1 : 0; // mask pattern 0
            mat[row][c] = bit ^ mask;
          }
        }
      }
      up = !up;
    }

    // Format info for ECC L (01) + Mask 0 (000) -> 01000 XOR 101010000010010 = 111011111000100 (MSB first)
    const fmt = "111011111000100";
    const coords1 = [[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
    const coords2 = [[N-1,8],[N-2,8],[N-3,8],[N-4,8],[N-5,8],[N-6,8],[N-7,8],[8,N-8],[8,N-7],[8,N-6],[8,N-5],[8,N-4],[8,N-3],[8,N-2],[8,N-1]];
    for (let i = 0; i < 15; i++) {
      const bit = Number(fmt[i]);
      mat[coords1[i][0]][coords1[i][1]] = bit;
      mat[coords2[i][0]][coords2[i][1]] = bit;
    }
    return mat;
  }

  function renderSvg(text, pxSize) {
    const mat = buildMatrix(text);
    const n = mat.length;
    const quiet = 3;
    const total = n + quiet * 2;
    const sz = pxSize || 220;
    let paths = "";
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (mat[r][c] === 1) paths += "M" + (c + quiet) + "," + (r + quiet) + "h1v1h-1z";
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + total + '" width="' + sz + '" height="' + sz + '" shape-rendering="crispEdges"><rect width="' + total + '" height="' + total + '" fill="#ffffff"/><path d="' + paths + '" fill="#0f172a"/></svg>';
  }

  return { buildMatrix: buildMatrix, renderSvg: renderSvg };
});
