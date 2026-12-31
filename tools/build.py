"""Build an SDK-free MGU Store catalogue locally or for a GitHub release."""
import argparse,hashlib,json,os,re,shutil,subprocess,sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]
def sha(p):
    with p.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()
def main():
    a=argparse.ArgumentParser()
    mode=a.add_mutually_exclusive_group(required=True)
    mode.add_argument('--github',help='owner/repository')
    mode.add_argument('--usb',type=Path,help='directory of verified upstream tool archives')
    a.add_argument('--personal',type=Path,help='local sealed configuration, USB only')
    a.add_argument('--out',type=Path,required=True)
    args=a.parse_args()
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
    *tools,app=catalog['components']
    if args.usb:
        for tool in tools:
            info=tool['artifact']
            archive=args.usb/info['name']
            if archive.stat().st_size!=info['size'] or sha(archive)!=info['sha256']:
                raise SystemExit('Upstream archive mismatch')
            shutil.copyfile(archive,out/archive.name)
            info['url']=archive.name
    artifact=next(out.glob('mgu_browser@*.tgz'))
    url=artifact.name if args.usb else 'https://github.com/'+args.github+'/releases/download/catalog/'+artifact.name.replace('@','%40')
    app.update(title='Entertainment',description=spec['description'],author='Entertainment edition · Based on MGU Browser by Leon Pllana',
               version=spec['version'],artifact=dict(name=artifact.name,url=url,size=artifact.stat().st_size,sha256=sha(artifact)))
    from native_package import package
    base=url.rsplit('/',1)[0]+'/' if args.github else ''
    catalog['components'][-1:-1]=package(out,base)
    (out/'catalog.json').write_text(json.dumps(catalog,indent=2,ensure_ascii=False)+'\n')
if __name__=='__main__':main()
