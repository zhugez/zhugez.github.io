import * as THREE from 'three';

type Section = [x: number, y: number, z: number, width: number, depth?: number];

export function sculpture() {
  const positions: number[] = [], colors: number[] = [], faces: number[] = [];
  const axis = new THREE.Vector3(), normal = new THREE.Vector3(), binormal = new THREE.Vector3();
  function sweep(tint: string, sides: number, ...path: Section[]) {
    const color = new THREE.Color(tint);
    const start = positions.length / 3;
    const first = path[0], last = path[path.length - 1];
    const guide = Math.abs(last[2] - first[2]) > Math.abs(last[1] - first[1]) + Math.abs(last[0] - first[0])
      ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
    path.forEach(([x, y, z, w, h = w], i) => {
      const a = path[i - 1] ?? path[i], b = path[i + 1] ?? path[i];
      axis.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      normal.crossVectors(axis, guide).normalize();
      binormal.crossVectors(axis, normal);
      for (let j = 0; j < sides; j++) {
        const t = j * Math.PI * 2 / sides, u = Math.cos(t) * w, v = Math.sin(t) * h;
        positions.push(x + normal.x * u + binormal.x * v, y + normal.y * u + binormal.y * v, z + normal.z * u + binormal.z * v);
        const shade = .78 + .22 * i / (path.length - 1);
        colors.push(color.r * shade, color.g * shade, color.b * shade);
        const k = start + i * sides + j, n = start + i * sides + (j + 1) % sides;
        if (i) faces.push(k - sides, n - sides, n, k - sides, n, k);
      }
    });
    const end = start + (path.length - 1) * sides;
    for (let i = 1; i < sides - 1; i++) faces.push(start, start + i + 1, start + i, end, end + i, end + i + 1);
  }
  function finish() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(faces);
    geo.computeVertexNormals();
    return geo;
  }
  return { sweep, finish };
}

export function trainingGuardian() {
  const { sweep: s, finish } = sculpture();
  const gold = '#ffc46c', blue = '#263567', red = '#e13945', ivory = '#fff3d2', wood = '#904739';
  s(wood, 12, [0,0,0,.32], [0,.07,0,.34], [0,.14,0,.18], [0,.18,0,.075], [0,1.19,0,.06]);
  for (const y of [.1,.39,.44,.49]) s(gold, 12, [0,y,0,y < .2 ? .27 : .081], [0,y+.026,0,y < .2 ? .22 : .081]);
  s(blue, 12, [0,.47,0,.23,.17], [0,.76,0,.18,.12], [0,1.06,0,.33,.18], [0,1.15,0,.14]);
  for (const d of [-1,1]) {
    s(wood, 9, [0,1,0,.085], [.52*d,1,0,.07], [.59*d,1,0,.049]);
    for (let n = 0; n < 4; n++) {
      const x = d*(.42-n*.033), y = .86+n*.077;
      s(n === 3 ? red : blue, 8, [x,y,0,.126,.156], [x-.015*d,y+.076,0,.113,.139]);
      s(gold, 8, [x,y,0,.129,.159], [x,y+.014,0,.128,.158]);
      const a = .13 + n*.024;
      s(n%2 ? '#464989' : blue, 6, [a*d,.46+n*.058,0,.113,.186], [.15*d,.64+n*.058,0,.084,.128]);
    }
    s(red, 7, [.53*d,1,0,.05], [.56*d,.79,.025,.023], [.54*d,.66,.041,.063], [.49*d,.53,.05,.01]);
    s(gold, 8, [.56*d,.79,.025,.036], [.56*d,.83,.023,.034]);
    s(red, 6, [0,1.12,-.09,.064], [.23*d,1.21,-.19,.06], [.46*d,1.12,-.24,.052], [.65*d,1.25,-.21,.006]);
  }
  for (const [i,r] of [.24,.22,.193,.15,.131,.074,.04].entries()) {
    const z = .162 + i*.015;
    s([gold,wood,ivory,red,ivory,red,gold][i], 32, [0,.91,z,r], [0,.91,z+.023,r*.99]);
  }
  s(blue, 16, [0,1.12,0,.236], [0,1.39,0,.218], [0,1.51,0,.112], [0,1.53,0,.041]);
  s(ivory, 10, [0,1.105,.15,.045], [0,1.21,.104,.171,.126], [0,1.38,.093,.19,.117], [0,1.44,.1,.11,.074]);
  s(gold, 16, [0,1.398,0,.27], [0,1.43,0,.243], [0,1.454,0,.212]);
  for (const d of [-1,1]) {
    s(gold, 8, [0,1.41,.23,.032], [.16*d,1.49,.214,.059], [.27*d,1.61,.17,.033], [.31*d,1.75,.136,.002]);
    s(blue, 6, [.024*d,1.244,.226,.006], [.078*d,1.272,.21,.021], [.16*d,1.322,.17,.004]);
    s(red, 5, [.055*d,1.18,.215,.004], [.106*d,1.224,.203,.016], [.155*d,1.242,.174,.004]);
  }
  s(red, 5, [0,1.326,.21,.012], [0,1.425,.24,.049], [0,1.55,.23,.002]);
  return finish();
}

export function mantle() {
  const { sweep: s, finish } = sculpture();
  const ruby = '#cd344e', wine = '#762345', gold = '#ffc779', indigo = '#263965';
  s(indigo, 24, [0,.26,0,.18,.153], [0,.35,0,.246,.17], [0,.415,0,.184,.151], [0,.454,0,.126,.111]);
  s(gold, 24, [0,.344,0,.249,.174], [0,.357,0,.25,.174]);
  s(ruby, 24, [0,.368,0,.178,.168], [0,.419,0,.185,.163], [0,.473,-.015,.15,.135], [0,.51,-.018,.14,.13]);
  s(wine, 24, [0,.376,0,.174,.16], [0,.398,0,.193,.175], [0,.414,0,.184,.168]);
  for (const side of [-1,1]) {
    s(gold, 6, [side*.187,.343,0,.012], [side*.126,.334,.14,.012], [0,.276,.163,.008]);
    s(indigo, 8, [side*.108,.04,0,.068,.14], [side*.16,-.18,-.048,.083,.13], [side*.197,-.33,-.114,.046,.102], [side*.22,-.43,-.19,.006]);
    s(gold, 6, [side*.171,.04,.021,.009], [side*.221,-.18,-.009,.013], [side*.232,-.33,-.064,.01], [side*.22,-.431,-.19,.004]);
    const band: Section[] = [];
    for (let i = 0; i <= 18; i++) {
      const t = i/18;
      const x = side*(.068 + .25*t + .055*Math.sin(8*t));
      const y = .441 - (side === 1 ? .66 : .46)*t + .07*Math.sin(t*6);
      band.push([x,y,-.125-.92*t,.041+.028*t,.018]);
    }
    s(side === 1 ? ruby : '#ed623e', 8, ...band);
    s(gold, 8, ...band.slice(-4,-2).map(([x,y,z,w]): Section => [x,y,z,w+.002,.021]));
    s(gold, 6, ...band.map(([x,y,z,w]): Section => [x+side*w*.87,y,z,.007]));
  }
  s(wine, 24, [0,-.015,0,.17,.144], [0,.069,0,.163,.137]);
  for (const y of [-.015,.055]) s(gold, 24, [0,y,0,.173,.147], [0,y+.009,0,.172,.146]);
  s(gold, 4, [0,.315,.158,.057], [0,.315,.184,.045]);
  s('#45c6c8', 4, [0,.315,.185,.033], [0,.315,.204,.009]);
  const wind = { value: new THREE.Vector3() };
  const material = new THREE.MeshToonMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wind = wind;
    shader.vertexShader = 'uniform vec3 wind;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float t = max(0., -position.z - .17);
      transformed.x += t*(wind.z + .115*sin(7.*wind.x - 8.*t));
      transformed.y += t*(wind.y*.62 + .12*sin(9.*wind.x - 9.*t + position.x*4.));
      transformed.z += t*(.45 - .39*wind.y);`);
  };
  const mesh = new THREE.Mesh(finish(), material);
  mesh.name = 'vermilion_mantle';
  return { mesh, wind: wind.value };
}

export function moth() {
  const { sweep: s, finish } = sculpture();
  s('#5b386f', 9, [0,-.14,0,.025], [0,.018,0,.15], [0,.14,0,.092], [0,.17,0,.02]);
  for (const d of [-1,1]) {
    s('#fff2a0', 8, [.036*d,0,.14,.012], [.072*d,.038,.131,.034], [.11*d,.083,.105,.006]);
    s('#ce76ae', 6, [.04*d,.097,0,.034], [.15*d,.212,-.044,.021], [.116*d,.26,0,.002]);
    for (let i = 0; i < 3; i++) {
      const h = .21 - i*.14;
      const tip = (.45-i*.063)*d;
      s(['#ffbc61','#f67879','#9c73ca'][i], 8, [.11*d,.05,0,.03,.035], [.23*d,h*.55,-.05,.081,.036], [.32*d,h*.83,-.082,.06,.023], [tip,h,-.12,.003]);
      s('#fff1ab', 5, [.12*d,.054,.014,.009], [.23*d,h*.55,-.012,.007], [tip,h,-.118,.002]);
      if (i === 0) {
        s('#392865', 12, [.292*d,.149,-.054,.051], [.292*d,.149,-.022,.041]);
        s('#78ecff', 10, [.292*d,.149,-.02,.028], [.292*d,.149,-.009,.018]);
      }
    }
  }
  return finish();
}
