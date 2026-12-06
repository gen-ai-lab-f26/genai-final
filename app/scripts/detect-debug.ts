/** Draw detected systems (blue) and measure boundaries (red) on fixture pages. npx tsx scripts/detect-debug.ts <fixture> <outdir> */
import { writeFileSync } from 'fs';
import path from 'path';
import { PNG } from 'pngjs';
import { detectPage } from '../src/lib/detect/staff';
import { rasterize } from './detect-report';
const [key, outDir] = process.argv.slice(2);
rasterize(path.join(__dirname, '..', 'fixtures', 'scores', key + '.pdf')).forEach((g, i) => {
  const d = detectPage(g);
  const png = new PNG({ width: g.width, height: g.height });
  for (let p = 0; p < g.data.length; p++) { png.data[p*4]=png.data[p*4+1]=png.data[p*4+2]=g.data[p]; png.data[p*4+3]=255; }
  const set = (x: number, y: number, c: number[]) => { if (x<0||y<0||x>=g.width||y>=g.height) return; const o=(y*g.width+x)*4; png.data[o]=c[0];png.data[o+1]=c[1];png.data[o+2]=c[2]; };
  for (const s of d.systems) for (const m of s.measures) {
    const x0=Math.round(m.bbox.x*g.width), x1=Math.round((m.bbox.x+m.bbox.w)*g.width), y0=Math.round(m.bbox.y*g.height)-8, y1=Math.round((m.bbox.y+m.bbox.h)*g.height)+8;
    for (let y=y0;y<=y1;y++){ for(const dx of [0,1]) { set(x0+dx,y,[255,0,0]); set(x1-dx,y,[255,0,0]); } }
    for (let x=x0;x<=x1;x++){ set(x,y0,[0,0,255]); set(x,y1,[0,0,255]); }
  }
  writeFileSync(path.join(outDir, `${key}-dbg-${i+1}.png`), PNG.sync.write(png));
});
