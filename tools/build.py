"""Build an SDK-free MGU Store catalogue locally or for a GitHub release."""
import argparse,hashlib,json,os,re,subprocess,sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]
def require_native(catalog):
    components={row['id']:row for row in catalog['components']}
    tool=components['entertainment-yt']
    components['mgu_browser']['requires'][tool['id']]=tool['version']

def main():
    a=argparse.ArgumentParser()
    mode=a.add_mutually_exclusive_group(required=True)
    mode.add_argument('--github',help='owner/repository')
    mode.add_argument('--usb',type=Path,help='directory of verified upstream tool archives')
    a.add_argument('--personal',type=Path,help='local sealed configuration, USB only')
    a.add_argument('--out',type=Path,required=True)
    a.add_argument('--native-youtube',action='store_true',help='USB only. Install the native YouTube tool with Entertainment')
    a.add_argument('--licensed-cdm',action='store_true',help='USB only. Include the pinned, separately authorised Beem-Net component from the input directory')
    args=a.parse_args()
    if args.native_youtube and not args.usb:a.error('Automatic native YouTube installation requires a USB build')
    if args.licensed_cdm and not args.usb:a.error('Licensed components require a private USB build')
    if args.personal and not args.usb:a.error('Personal builds require USB mode')
    if args.github and not re.fullmatch(r'[A-Za-z0-9._-]+/[A-Za-z0-9._-]+',args.github):a.error('Invalid repository')
    spec=json.loads((root/'apps/mgu_browser/app.json').read_text())
    out=args.out.resolve()
    if out.exists() and any(out.iterdir()):a.error('Choose an empty output folder')
    out.mkdir(parents=True,exist_ok=True)
    subprocess.run([sys.executable,str(root/'tools/pages.py')],check=True)
    cmd=[sys.executable,str(root/'tools/package_app.py'),'--release-package','--app','mgu_browser',
         '--source','apps/mgu_browser','--version',spec['version']]
    if args.personal:cmd+=['--personal',str(args.personal.resolve())]
    subprocess.run(cmd,env=dict(os.environ,MGU_OUT=str(out)),check=True)
    catalog=json.loads((root/'tools/upstream.json').read_text())
    catalog.pop('commit',None)
    if args.github and os.getenv('GITHUB_SHA'):catalog['commit']=os.environ['GITHUB_SHA']
    artifact=next(out.glob('mgu_browser@*.tgz'))
    url=artifact.name if args.usb else 'https://github.com/'+args.github+'/releases/download/catalog/'+artifact.name.replace('@','%40')
    from beem import prepare
    base=url.rsplit('/',1)[0]+'/' if args.github else ''
    app=prepare(catalog,out,args.usb,base,args.licensed_cdm)
    app.update(title='Entertainment',description=spec['description'],author='Entertainment edition · Based on MGU Browser by Leon Pllana',
               version=spec['version'],artifact=dict(name=artifact.name,url=url,size=artifact.stat().st_size,sha256=hashlib.sha256(artifact.read_bytes()).hexdigest()))
    from native_package import package
    catalog['components'][-1:-1]=package(out,base)
    if args.native_youtube:
        require_native(catalog)
    (out/'catalog.json').write_text(json.dumps(catalog,indent=2,ensure_ascii=False)+'\n')
if __name__=='__main__':main()
