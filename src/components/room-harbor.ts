import { CanvasTexture, SRGBColorSpace } from 'three';

export function surface(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return { g: canvas.getContext('2d')!, map };
}

export function paintHarbor(g: CanvasRenderingContext2D, day: boolean) {
  const { width, height } = g.canvas;
  let seed = 808;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const sky = g.createLinearGradient(0, 0, 0, 470);
  const colors = day ? ['#2589d8', '#76d4ff', '#f7ead0', '#ffba7e'] : ['#171047', '#6445be', '#e063aa', '#ffad6f'];
  colors.forEach((color, i) => sky.addColorStop(i / 3, color));
  g.fillStyle = sky;
  g.fillRect(0, 0, width, height);
  for (let i = 0; i < 340; i++) {
    const x = random() * width, y = random() * 240, r = random() * 2;
    if (day) continue;
    g.fillStyle = '#fff4d9';
    g.fillRect(x, y, r, r);
    if (i % 22 === 0) {
      g.fillRect(x - 4, y, 9, 1);
      g.fillRect(x, y - 4, 1, 9);
    }
  }
  const halo = g.createRadialGradient(623, 213, 86, 623, 213, 390);
  halo.addColorStop(0, '#ffda8faa');
  halo.addColorStop(1, '#ffaa8000');
  g.fillStyle = halo;
  g.fillRect(0, 0, width, 640);
  g.fillStyle = '#fff1c1';
  g.beginPath();
  g.arc(623, 213, 98, 0, Math.PI * 2);
  g.fill();
  for (let i = 0; i < 45; i++) {
    const x = random() * width, y = random() * 275 + 40;
    g.fillStyle = day ? '#fffcf69c' : (i % 3 ? '#ffb29e66' : '#663d9177');
    g.beginPath();
    g.ellipse(x, y, random() * 150 + 10, random() * 6 + 1, -.032, 0, Math.PI * 2);
    g.fill();
  }
  for (let layer = 0; layer < 3; layer++) {
    g.fillStyle = (day ? ['#9badbd', '#6889a2', '#406481'] : ['#a35b96', '#653e87', '#403070'])[layer];
    g.beginPath();
    g.moveTo(0, 500);
    for (let x = 0; x <= width; x += 5) {
      g.lineTo(x, 310 + 44 * layer + 56 * Math.sin(x / 145 + layer) + 14 * Math.cos(x / 34) + random() * 9);
    }
    g.lineTo(width, 500);
    g.fill();
  }
  const water = g.createLinearGradient(0, 460, 0, height);
  water.addColorStop(0, day ? '#ffdeaf' : '#ff8782');
  water.addColorStop(1, day ? '#368cc5' : '#292566');
  g.fillStyle = water;
  g.fillRect(0, 460, width, height - 460);
  for (let i = 0; i < 1300; i++) {
    const x = random() * width;
    g.fillStyle = Math.abs(x - 623) < random() * 180 ? '#ffe49ccc' : '#5e53a254';
    g.fillRect(x, 460 + random() * 180, 2 + random() * 36, random() * 3);
  }
  for (let layer = 0; layer < 3; layer++) {
    const base = 456 + layer * 13;
    for (let x = 0; x < width;) {
      const w = Math.floor(10 + random() * (26 + 11 * layer));
      const h = Math.round((.22 + random() ** 2) * Math.min(295, 54 + Math.abs(x - 623) * .52) * (.67 + layer * .2));
      const top = base - h;
      g.fillStyle = (day ? ['#7282a0', '#4c6083', '#233a5b'] : ['#58357c', '#302565', '#121638'])[layer];
      g.fillRect(x, top, w, h);
      g.fillRect(x + w / 4, top - 6, w / 2, 8);
      if (h > 130) {
        g.fillRect(x + w * .5, top - 36, 2, 36);
        g.fillStyle = '#ff6471';
        g.fillRect(x + w * .5, top - 36, 3, 4);
      }
      g.fillStyle = '#fda28147';
      g.fillRect(x, top, w * .23, h);
      const tint = ['#ffae72', '#61e6ff', '#f885b6', '#fff0ba'][Math.floor(random() * 4)];
      for (let y = top + 6; y < base - 3; y += 8) {
        for (let col = 4; col < w - 2; col += 6) {
          g.fillStyle = random() > (day ? .92 : .66) ? tint : '#7a89bb33';
          g.fillRect(x + col, y, 3, 4);
        }
      }
      g.fillStyle = tint + '66';
      for (let i = 0; i < 13; i++) g.fillRect(x + random() * 8, base + random() * 138, random() * 10, 2);
      x += w + Math.floor(random() * 5);
    }
  }
  g.strokeStyle = day ? '#273e63' : '#171233';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(0, 420);
  g.lineTo(width, 420);
  g.stroke();
  for (let i = 0; i < 4; i++) {
    const x = 90 + i * 355;
    g.fillStyle = g.strokeStyle;
    g.fillRect(x - 4, 316, 8, 175);
    g.beginPath();
    g.moveTo(x, 324);
    g.quadraticCurveTo(x + 177, 493, x + 355, 324);
    g.stroke();
    g.fillStyle = '#ffe2a5';
    for (let j = 0; j < 355; j += 10) {
      const t = j / 355;
      g.fillRect(x + j, 322 + 338 * t * (1 - t), 3, 3);
    }
  }
  g.fillStyle = '#ffffff0d';
  for (const x of [120, 720, 1160]) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + 116, 0);
    g.lineTo(x - 155, height);
    g.lineTo(x - 271, height);
    g.fill();
  }
}
