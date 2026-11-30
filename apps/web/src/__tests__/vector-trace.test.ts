import{describe,it,expect}from'vitest';
import{traceInk,contoursPath,traceSvg}from'../lib/vector-trace.js';
describe('observed lettering vectors',()=>{
 it('keeps a letter counter as an inner contour',()=>{const width=20,height=20,mask=new Uint8ClampedArray(width*height);for(let y=2;y<18;y++)for(let x=2;x<18;x++)if(x<6||x>13||y<6||y>13)mask[y*width+x]=255;const contours=traceInk({width,height,mask});expect(contours).toHaveLength(2);expect(contoursPath(contours).match(/M/g)).toHaveLength(2);expect(traceSvg(width,height,contoursPath(contours),[0,0,0,1],'<script>')).toContain('fill-rule="evenodd"');expect(traceSvg(width,height,'M0 0Z',[0,0,0,1],'<script>')).not.toContain('<script>');});
 it('ignores isolated dust instead of inventing letters',()=>{const mask=new Uint8ClampedArray(100);mask[5]=255;expect(traceInk({width:10,height:10,mask})).toHaveLength(0);});
});
