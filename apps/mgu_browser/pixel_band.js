'use strict';
// Wide displays often have large static margins around a 16:9 video.
// Only omit them if every byte matches the previous picture, including
// transient controls, subtitles and Web content. An early mismatch is cheap.
function band(previous,bytes,w,h,y,rows){
    const full={y,rows};
    if(!previous||previous.width!==w||previous.height!==h||rows<32)return full;
    const margin=Math.floor((w-16*h/9)/32)*16-16;
    if(margin<64)return full;
    const stride=w*4,n=margin*4,prev=previous.rgba;
    for(let r=0;r<rows;r++){
        const a=20+r*stride,b=(r+y)*stride,end=stride-n;
        if(bytes.compare(prev,b,b+n,a,a+n)||bytes.compare(prev,b+end,b+stride,a+end,a+stride))return full;
    }
    return {x:margin,width:w-2*margin,y,rows}
}
function pack(im,rect){
    const stride=im.w*4,offset=rect.y*stride;
    if(!rect.width||rect.width===im.w)return Buffer.from(im.data.buffer,im.data.byteOffset+offset,rect.rows*stride);
    const row=rect.width*4,out=Buffer.allocUnsafe(row*rect.rows);
    for(let r=0,start=offset+rect.x*4;r<rect.rows;r++,start+=stride)im.data.copy(out,r*row,start,start+row);
    return out
}
module.exports={band,pack};
