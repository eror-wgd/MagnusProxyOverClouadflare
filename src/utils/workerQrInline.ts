// Compact, zero-dependency QR Code SVG generator (Byte mode, ECC-L, Versions 1-10)
// Embedded inside the standalone Cloudflare Worker HTML so the Ready Proxy Page renders
// real scannable QR codes offline without any external CDN/API dependencies.
export const WORKER_INLINE_QR_JS = `
function renderQrSvg(text, size) {
  size = size || 176;
  var bytes = [];
  for (var i = 0; i < text.length; i++) {
    var c = text.charCodeAt(i);
    if (c < 128) bytes.push(c);
    else if (c < 2048) bytes.push(192 | (c >> 6), 128 | (c & 63));
    else bytes.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
  }
  // Version capacities (ECC-L byte mode) and EC codewords/blocks for V1..V10
  var VDATA = [
    null,
    [17, 7, 1, 19, 0, []],
    [32, 10, 1, 34, 0, []],
    [53, 15, 1, 55, 0, []],
    [78, 20, 1, 80, 0, []],
    [106, 26, 1, 108, 0, []],
    [134, 18, 2, 68, 0, [6, 34]],
    [154, 20, 2, 78, 0, [6, 22, 38]],
    [192, 24, 2, 97, 0, [6, 24, 42]],
    [230, 30, 2, 116, 0, [6, 26, 46]],
    [271, 18, 2, 68, 2, [6, 28, 50]]
  ];
  var ver = 1;
  while (ver <= 10 && bytes.length > VDATA[ver][0]) ver++;
  if (ver > 10) return '';
  var spec = VDATA[ver];
  var ecPerBlock = spec[1], b1Count = spec[2], b1Data = spec[3], b2Count = spec[4], align = spec[5];
  var b2Data = b1Data + 1;
  var totalData = b1Count * b1Data + b2Count * b2Data;
  var modCount = ver * 4 + 17;

  // GF(256) tables
  var EXP = new Uint8Array(512), LOG = new Uint8Array(256), x = 1;
  for (var i = 0; i < 255; i++) {
    EXP[i] = x; EXP[i + 255] = x; LOG[x] = i;
    x = (x << 1) ^ (x & 128 ? 0x11d : 0);
  }
  function gfMul(a, b) { return a && b ? EXP[LOG[a] + LOG[b]] : 0; }
  function rsPoly(deg) {
    var p = [1];
    for (var i = 0; i < deg; i++) {
      var np = new Array(p.length + 1).fill(0);
      var r = EXP[i];
      for (var j = 0; j < p.length; j++) {
        np[j] ^= p[j];
        np[j + 1] ^= gfMul(p[j], r);
      }
      p = np;
    }
    return p;
  }
  function rsCompute(data, ecLen) {
    var gen = rsPoly(ecLen);
    var res = new Array(ecLen).fill(0);
    for (var i = 0; i < data.length; i++) {
      var factor = data[i] ^ res[0];
      res.shift();
      res.push(0);
      if (factor) {
        for (var j = 0; j < ecLen; j++) res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
    return res;
  }

  // Bit buffer
  var bits = [];
  function pushBits(val, len) {
    for (var i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  }
  pushBits(4, 4); // Byte mode
  pushBits(bytes.length, ver < 10 ? 8 : 16);
  for (var i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);
  var maxBits = totalData * 8;
  for (var i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  var padBytes = [0xec, 0x11], pi = 0;
  while (bits.length < maxBits) { pushBits(padBytes[pi % 2], 8); pi++; }

  var codewords = [];
  for (var i = 0; i < bits.length; i += 8) {
    var b = 0;
    for (var j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    codewords.push(b);
  }

  // Split into blocks and compute RS ECC
  var dataBlocks = [], ecBlocks = [], offset = 0;
  for (var b = 0; b < b1Count + b2Count; b++) {
    var len = b < b1Count ? b1Data : b2Data;
    var blk = codewords.slice(offset, offset + len);
    offset += len;
    dataBlocks.push(blk);
    ecBlocks.push(rsCompute(blk, ecPerBlock));
  }
  var finalBytes = [];
  var maxLen = Math.max(b1Data, b2Count ? b2Data : b1Data);
  for (var i = 0; i < maxLen; i++) {
    for (var b = 0; b < dataBlocks.length; b++) {
      if (i < dataBlocks[b].length) finalBytes.push(dataBlocks[b][i]);
    }
  }
  for (var i = 0; i < ecPerBlock; i++) {
    for (var b = 0; b < ecBlocks.length; b++) finalBytes.push(ecBlocks[b][i]);
  }

  // Build matrix
  var grid = [], isFunc = [];
  for (var r = 0; r < modCount; r++) {
    grid.push(new Int8Array(modCount));
    isFunc.push(new Uint8Array(modCount));
  }
  function setFunc(r, c, val) {
    if (r >= 0 && r < modCount && c >= 0 && c < modCount) {
      grid[r][c] = val ? 1 : 0;
      isFunc[r][c] = 1;
    }
  }
  function drawFinder(top, left) {
    for (var r = -1; r <= 7; r++) {
      for (var c = -1; c <= 7; c++) {
        var dist = Math.max(Math.abs(r - 3), Math.abs(c - 3));
        setFunc(top + r, left + c, dist !== 2 && dist !== 4);
      }
    }
  }
  drawFinder(0, 0);
  drawFinder(0, modCount - 7);
  drawFinder(modCount - 7, 0);
  for (var i = 8; i < modCount - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }
  setFunc(modCount - 8, 8, 1);

  for (var i = 0; i < align.length; i++) {
    for (var j = 0; j < align.length; j++) {
      var ar = align[i], ac = align[j];
      if (isFunc[ar][ac]) continue;
      for (var dr = -2; dr <= 2; dr++) {
        for (var dc = -2; dc <= 2; dc++) {
          setFunc(ar + dr, ac + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }

  // Reserve format & version areas
  for (var i = 0; i < 9; i++) {
    if (i !== 6) { setFunc(8, i, 0); setFunc(i, 8, 0); }
  }
  for (var i = 0; i < 8; i++) {
    setFunc(8, modCount - 1 - i, 0);
    setFunc(modCount - 1 - i, 8, 0);
  }
  if (ver >= 7) {
    for (var i = 0; i < 6; i++) {
      for (var j = 0; j < 3; j++) {
        setFunc(i, modCount - 11 + j, 0);
        setFunc(modCount - 11 + j, i, 0);
      }
    }
  }

  // Place data bits
  var bitIdx = 0, totalBits = finalBytes.length * 8;
  for (var col = modCount - 1; col >= 1; col -= 2) {
    if (col === 6) col = 5;
    for (var vert = 0; vert < modCount; vert++) {
      for (var j = 0; j < 2; j++) {
        var c = col - j;
        var upward = ((col + 1) & 2) === 0;
        var r = upward ? modCount - 1 - vert : vert;
        if (!isFunc[r][c]) {
          var bit = 0;
          if (bitIdx < totalBits) {
            bit = (finalBytes[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
          grid[r][c] = bit;
        }
      }
    }
  }

  // Evaluate mask 0..7
  function applyMask(m, copy) {
    for (var r = 0; r < modCount; r++) {
      for (var c = 0; c < modCount; c++) {
        var v = grid[r][c];
        if (!isFunc[r][c]) {
          var inv = false;
          if (m === 0) inv = (r + c) % 2 === 0;
          else if (m === 1) inv = r % 2 === 0;
          else if (m === 2) inv = c % 3 === 0;
          else if (m === 3) inv = (r + c) % 3 === 0;
          else if (m === 4) inv = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
          else if (m === 5) inv = ((r * c) % 2) + ((r * c) % 3) === 0;
          else if (m === 6) inv = (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
          else inv = (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
          if (inv) v ^= 1;
        }
        copy[r][c] = v;
      }
    }
    // Format info for ECC-L (01) + mask m
    var data = (1 << 3) | m;
    var rem = data;
    for (var i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    var fmt = ((data << 10) | rem) ^ 0x5412;
    for (var i = 0; i <= 5; i++) copy[8][i] = (fmt >> i) & 1;
    copy[8][7] = (fmt >> 6) & 1;
    copy[8][8] = (fmt >> 7) & 1;
    copy[7][8] = (fmt >> 8) & 1;
    for (var i = 9; i < 15; i++) copy[14 - i][8] = (fmt >> i) & 1;
    for (var i = 0; i < 8; i++) copy[8][modCount - 1 - i] = (fmt >> i) & 1;
    for (var i = 8; i < 15; i++) copy[modCount - 15 + i][8] = (fmt >> i) & 1;
    copy[modCount - 8][8] = 1;
    if (ver >= 7) {
      var vrem = ver;
      for (var i = 0; i < 12; i++) vrem = (vrem << 1) ^ ((vrem >> 11) * 0x1f25);
      var vbits = (ver << 12) | vrem;
      for (var i = 0; i < 18; i++) {
        var vb = (vbits >> i) & 1;
        copy[Math.floor(i / 3)][modCount - 11 + (i % 3)] = vb;
        copy[modCount - 11 + (i % 3)][Math.floor(i / 3)] = vb;
      }
    }
  }
  function penalty(mat) {
    var score = 0;
    for (var r = 0; r < modCount; r++) {
      var runR = 0, prevR = -1, runC = 0, prevC = -1;
      for (var c = 0; c < modCount; c++) {
        if (mat[r][c] === prevR) runR++; else { if (runR >= 5) score += 3 + (runR - 5); prevR = mat[r][c]; runR = 1; }
        if (mat[c][r] === prevC) runC++; else { if (runC >= 5) score += 3 + (runC - 5); prevC = mat[c][r]; runC = 1; }
      }
      if (runR >= 5) score += 3 + (runR - 5);
      if (runC >= 5) score += 3 + (runC - 5);
    }
    for (var r = 0; r < modCount - 1; r++) {
      for (var c = 0; c < modCount - 1; c++) {
        var s = mat[r][c] + mat[r + 1][c] + mat[r][c + 1] + mat[r + 1][c + 1];
        if (s === 0 || s === 4) score += 3;
      }
    }
    return score;
  }

  var bestMask = 0, bestScore = 1e9, bestMat = null;
  for (var m = 0; m < 8; m++) {
    var mat = [];
    for (var r = 0; r < modCount; r++) mat.push(new Int8Array(modCount));
    applyMask(m, mat);
    var sc = penalty(mat);
    if (sc < bestScore) { bestScore = sc; bestMask = m; bestMat = mat; }
  }

  var q = 2, vb = modCount + q * 2;
  var paths = [];
  for (var r = 0; r < modCount; r++) {
    for (var c = 0; c < modCount; c++) {
      if (bestMat[r][c]) paths.push('M' + (c + q) + ',' + (r + q) + 'h1v1h-1z');
    }
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + vb + ' ' + vb + '" width="' + size + '" height="' + size + '" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#ffffff"/><path d="' + paths.join('') + '" fill="#0f172a"/></svg>';
}
`;
