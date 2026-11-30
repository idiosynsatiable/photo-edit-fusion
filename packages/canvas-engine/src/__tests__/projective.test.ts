import{describe,it,expect}from'vitest';
import{projectPoint,quadHomography,validQuad}from'../projective.js';
import type{Quad}from'@pef/shared';
describe('perspective geometry',()=>{
 it('maps every unit-square corner exactly to the target frame',()=>{const q:Quad=[{x:20,y:15},{x:170,y:3},{x:210,y:90},{x:0,y:110}],H=quadHomography(q);for(const[i,p]of[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}].entries()){const a=projectPoint(H,p);expect(a.x).toBeCloseTo(q[i]!.x,5);expect(a.y).toBeCloseTo(q[i]!.y,5);}});
 it('preserves straight edges and rejects crossed or collapsed corners',()=>{const q:Quad=[{x:0,y:0},{x:2,y:0},{x:2,y:1},{x:0,y:1}],p=projectPoint(quadHomography(q),{x:.5,y:.5});expect(p).toEqual({x:1,y:.5});expect(validQuad([q[0],q[2],q[1],q[3]])).toBe(false);expect(()=>quadHomography([q[0],q[0],q[1],q[2]])).toThrow('clockwise');});
});
