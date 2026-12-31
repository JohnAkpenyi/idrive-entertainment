from pathlib import Path
import json
d=Path(__file__).resolve().parents[1]/'apps/mgu_browser'
pages={}
for kind in ['movie','tv','sports','recent']:
 s=(d/('Sports.html.txt' if kind=='sports' else 'Cinema.html.txt')).read_text()
 s=s.replace("default-src 'none';","default-src 'none'; connect-src 'self';")
 s=s.replace('frame.allowFullscreen=true;',"""frame.allowFullscreen=true;frame.sandbox='allow-scripts allow-same-origin allow-presentation';frame.referrerPolicy='no-referrer';""")
 s=s.replace('</style>',"""button:focus,select:focus,input:focus,button:focus:not(:focus-visible){outline:3px solid #93ebd4!important;outline-offset:-3px}
 .tile:focus .poster{box-shadow:inset 0 0 0 3px #93ebd4}
 .tile:focus{outline-offset:1px}
 header button[aria-label=Search]{color:#93ebd4}
 @media(min-aspect-ratio:2/1){:root{font-size:17px}.hero{min-height:54vh;padding:1em var(--pad)}.hero h1{font-size:2.2em}.copy p{-webkit-line-clamp:1}header{height:3.35em}.actions{margin-top:.7em}.meta{margin:.45em 0}}
 </style>""")
 picker=(d/'InputPanel.js.txt').read_text().replace('window.dismissInput=close;', 'window.dismissInput=close;window.isPicking=()=>!!picker;window.isTyping=()=>!!field;')
 bridge=';'+picker+'\n'+(d/'bridge.txt').read_text()
 init="start()" if kind=='sports' else "rpc({op:'init'}).then(items=>start('"+kind+"',Array.isArray(items)?items:items.items||[],items.resume))"
 s=s.replace('</script>',bridge+'\n'+init+';\n</script>')
 pages[kind]=s
(d/'pages.js').write_text("'use strict';module.exports="+json.dumps(pages,ensure_ascii=True)+";\n")
