const ORANGE = '#ff6900';

/** Знак «Додо Пиццы»: птица додо на оранжевом квадрате, нарисована кривыми в поле 100 × 100. */
export function dodoMark(c: CanvasRenderingContext2D, x: number, y: number, size: number) {
  c.save(); c.translate(x, y); c.scale(size / 100, size / 100);
  c.fillStyle = ORANGE; c.beginPath(); c.roundRect(0, 0, 100, 100, 20); c.fill();
  c.beginPath(); c.roundRect(0, 0, 100, 100, 20); c.clip();
  c.lineWidth = 5; c.strokeStyle = '#1d1a18'; c.lineJoin = c.lineCap = 'round';
  // шея и грудь
  c.fillStyle = '#ff8a3c'; c.beginPath(); c.moveTo(20, 104); c.bezierCurveTo(12, 74, 30, 64, 25, 42); c.bezierCurveTo(22, 20, 40, 10, 56, 15);
  c.bezierCurveTo(64, 18, 62, 34, 57, 42); c.bezierCurveTo(54, 56, 72, 62, 78, 104); c.closePath(); c.fill(); c.stroke();
  // клюв крючком
  c.fillStyle = '#fff'; c.beginPath(); c.moveTo(53, 17); c.bezierCurveTo(72, 12, 91, 22, 90, 42); c.bezierCurveTo(90, 52, 84, 56, 80, 50); c.bezierCurveTo(78, 40, 66, 42, 55, 42); c.bezierCurveTo(48, 34, 48, 24, 53, 17); c.closePath(); c.fill(); c.stroke();
  c.beginPath(); c.moveTo(56, 34); c.quadraticCurveTo(72, 28, 84, 40); c.lineWidth = 3.5; c.stroke();
  c.fillStyle = '#1d1a18'; c.beginPath(); c.arc(43, 27, 4, 0, 7); c.fill();
  // крыло
  c.lineWidth = 5; c.fillStyle = '#fff'; c.beginPath(); c.moveTo(34, 66); c.bezierCurveTo(48, 58, 58, 72, 86, 62); c.bezierCurveTo(88, 68, 84, 72, 80, 73); c.bezierCurveTo(84, 78, 78, 82, 73, 81); c.bezierCurveTo(74, 88, 66, 90, 60, 87); c.bezierCurveTo(46, 90, 33, 82, 34, 66); c.closePath(); c.fill(); c.stroke();
  c.restore();
}

/** Надпись «ДОДО ПИЦЦА» со знаком слева. */
export function dodoTitle(c: CanvasRenderingContext2D, w: number, h: number) {
  c.fillStyle = '#8d9196'; c.fillRect(0, 0, w, h);
  dodoMark(c, h * 0.1, h * 0.05, h * 0.9);
  c.font = `900 ${h * 0.68}px "Arial Rounded MT Bold", "Arial Black", Arial, sans-serif`; c.textAlign = 'left'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  c.strokeStyle = '#e2453a'; c.lineWidth = h * 0.13; c.strokeText('ДОДО ПИЦЦА', h * 1.25, h * 0.55, w - h * 1.45);
  c.fillStyle = '#fff'; c.fillText('ДОДО ПИЦЦА', h * 1.25, h * 0.55, w - h * 1.45);
}

/** Фасад пиццерии: вывеска и витрина с оранжевыми плакатами. */
export function dodoFront(): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = 1536; cv.height = 512;
  const c = cv.getContext('2d')!, top = 205;
  dodoTitle(c, 1536, top);
  c.fillStyle = '#7b8087'; c.fillRect(0, top, 1536, 307);
  const bay = 1536 / 6, face = '900 40px Arial, sans-serif';
  for (let i = 0; i < 6; i++) {
    const x = i * bay + 7, w = bay - 14, y = top + 10, h = 290;
    c.fillStyle = '#33424d'; c.fillRect(x, y, w, h);
    c.fillStyle = 'rgba(255,214,150,.55)'; c.fillRect(x + 12, y + 16, w - 24, 46); // тёплый свет внутри
    c.fillStyle = 'rgba(255,255,255,.16)'; c.beginPath(); c.moveTo(x, y + 90); c.lineTo(x + 70, y); c.lineTo(x + 120, y); c.lineTo(x + 50, y + 90); c.fill();
    if (i === 5) { // дверь
      c.fillStyle = '#22303a'; c.fillRect(x + 22, y + 30, w - 44, h - 30); c.strokeStyle = ORANGE; c.lineWidth = 9; c.strokeRect(x + 22, y + 30, w - 44, h - 26);
      c.fillStyle = ORANGE; c.fillRect(x + w - 60, y + 120, 12, 90); dodoMark(c, x + 82, y + 70, 76); continue;
    }
    c.fillStyle = ORANGE; c.fillRect(x, y + 92, w, h - 92);
    if (i % 2 === 0) { // пицца
      const px = x + w / 2, py = y + 192;
      c.fillStyle = '#d98a32'; c.beginPath(); c.arc(px, py, 82, 0, 7); c.fill(); c.fillStyle = '#ffd25a'; c.beginPath(); c.arc(px, py, 68, 0, 7); c.fill();
      c.fillStyle = '#c4332a'; for (let k = 0; k < 7; k++) { c.beginPath(); c.arc(px + Math.cos(k * 2.4) * (12 + k * 6.5), py + Math.sin(k * 2.4) * (12 + k * 6.5), 11, 0, 7); c.fill(); }
      c.strokeStyle = '#d98a32'; c.lineWidth = 3; for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 4; c.beginPath(); c.moveTo(px + Math.cos(a) * 68, py + Math.sin(a) * 68); c.lineTo(px - Math.cos(a) * 68, py - Math.sin(a) * 68); c.stroke(); }
    } else {
      c.fillStyle = '#fff'; c.beginPath(); c.roundRect(x + 24, y + 108, w - 48, 170, 18); c.fill();
      dodoMark(c, x + w / 2 - 44, y + 118, 88); c.fillStyle = '#1d1a18'; c.font = face; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(i === 1 ? 'ПИЦЦА' : 'КОФЕ', x + w / 2, y + 244, w - 60);
    }
  }
  return cv;
}
