'use strict';
// Fixed QR for https://www.crunchyroll.com/ (M, four-module quiet zone).
// Never encode a browser URL, account information or a verification token.
const rows=[
    '0000000000000000000000000000000000000',
    '0000000000000000000000000000000000000',
    '0000000000000000000000000000000000000',
    '0000000000000000000000000000000000000',
    '0000111111101010000001100011111110000',
    '0000100000100001000010011010000010000',
    '0000101110100001010111001010111010000',
    '0000101110101111101110010010111010000',
    '0000101110101001111011100010111010000',
    '0000100000101101011101010010000010000',
    '0000111111101010101010101011111110000',
    '0000000000001001001001011000000000000',
    '0000100010111000111111001111110010000',
    '0000010011010111100000100011111110000',
    '0000101110110010111100000111100010000',
    '0000011011001010010111110000110110000',
    '0000101011101011010001010100000100000',
    '0000111101011010011011100110111110000',
    '0000010111111110100010101110111010000',
    '0000011011001001101001100100000110000',
    '0000001000110101011111000101000100000',
    '0000110101011001000001100111110110000',
    '0000000001101001111101100010101010000',
    '0000000100011010110111100010000110000',
    '0000111010111101010001101111110010000',
    '0000000000001100011011111000100010000',
    '0000111111101001100010111010111010000',
    '0000100000100101001001111000100110000',
    '0000101110101010111110111111110110000',
    '0000101110100111010001100101000100000',
    '0000101110100010010100100100011110000',
    '0000100000100111110110001000110110000',
    '0000111111101010100000001011100100000',
    '0000000000000000000000000000000000000',
    '0000000000000000000000000000000000000',
    '0000000000000000000000000000000000000',
    '0000000000000000000000000000000000000'
];
function phoneCode(){
    // Render four pixels per module to keep the edges sharp after GPU scaling.
    const scale=4,size=rows.length*scale;
    const rgba=Buffer.alloc(size*size*4,255);
    rows.forEach((row,y)=>{
        for(let x=0;x<size;x++)if(row[x]==='1'){
            for(let j=0;j<scale;j++)for(let i=0;i<scale;i++){
                const offset=((y*scale+j)*size+x*scale+i)*4;
                rgba.fill(0,offset,offset+3)
            }
        }
    });
    return {size,rgba}
}
// A title is only a hint for the toolbar. Never interact with the check.
function verification(title){
    return typeof title==='string'&&/^(just a moment|attention required|security (check|verification)|performing security verification|verify (you are|you're) human|checking your browser)\b/i.test(title.trim())
}
function videoAdvice(status){
    if(status==='Protected video unavailable · Widevine missing')
        return 'Widevine is missing. Protected titles cannot play here, even after sign-in.';
    if(status==='Widevine detected · Playback depends on the service')
        return 'Widevine detected. Crunchyroll decides whether this browser can play a title.';
    if(!status)return 'Checking this browser for protected video support…';
    return status
}
module.exports={phoneCode,verification,videoAdvice};
