"""Pin Beem-Net's service. Keep vendor software out of ordinary builds."""
import gzip
import hashlib
import io
import json
import os
import tarfile
import urllib.request
from pathlib import Path

CDM = 'beem-net-cdm'
SERVICE = 'mgu-browser'
ENGINE = 'mgu-browser-engine'


def verified(row, directory=None):
    info = row['artifact']
    if directory:
        source = Path(directory) / info['name']
        if source.is_symlink() or not source.is_file():
            raise ValueError('Missing local component ' + info['name'])
        stream = source.open('rb')
    else:
        if row['id'] != SERVICE:
            raise ValueError('Only the open source browser service can be fetched here')
        stream = urllib.request.urlopen(info['url'], timeout=60)
    with stream:
        data = stream.read(info['size'] + 1)
    if len(data) != info['size'] or hashlib.sha256(data).hexdigest() != info['sha256']:
        raise ValueError('Unexpected archive for ' + row['id'])
    return data


def optional_service(data):
    # The same service supports optional provisioning. Match the upstream
    # no-CDM build by changing metadata only. Never alter runtime code.
    output = io.BytesIO()
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:gz') as src:
        manifest = json.load(src.extractfile('component.json'))
        if manifest['id'] != SERVICE or manifest['requires'].pop(CDM) != '1.0.0':
            raise ValueError('Unexpected Beem-Net dependency')
        provenance = json.load(src.extractfile('files/build-provenance.json'))
        provenance['beemNet'].pop('widevineVersion')
        encode = lambda v: (json.dumps(v, indent=2) + '\n').encode()
        path = 'build-provenance.json'
        payload = encode(provenance)
        entry = next(item for item in manifest['files'] if item['path'] == path)
        entry['sha256'] = hashlib.sha256(payload).hexdigest()
        edits = {'component.json': encode(manifest), 'files/'+path: payload}
        with gzip.GzipFile(fileobj=output, mode='wb', mtime=0) as gz, tarfile.open(fileobj=gz, mode='w') as dest:
            for member in src.getmembers():
                if not member.isfile() or 'widevinecdm' in member.name.lower():
                    raise ValueError('Unexpected Beem-Net package entry')
                content = edits.get(member.name)
                if content is None:
                    content = src.extractfile(member).read()
                member.size = len(content)
                dest.addfile(member, io.BytesIO(content))
    return output.getvalue()


def prepare(catalog, out, usb, base, licensed=False):
    rows = {r['id']:r for r in catalog['components']}
    service, app = rows[SERVICE], rows['mgu_browser']
    if licensed and (not usb or base):
        raise ValueError('Licensed components are restricted to private USB builds')
    data = verified(service, usb or os.getenv('BEEM_CACHE'))
    if licensed:
        # Explicit local input only. Keep the original vendor archive intact.
        archive = verified(rows[CDM], usb)
        name = rows[CDM]['artifact']['name']
        (out/name).write_bytes(archive)
        rows[CDM]['artifact']['url'] = name
    else:
        # Keep vendor bytes out of the build and release assets. The component
        # stays listed as an optional tool, pinned to the vendor's published
        # channel, so an owner can opt in with one Store install. Nothing
        # installs it automatically.
        rows[CDM]['optional']=True
        for row in (service, app):
            row['requires'].pop(CDM)
        data = optional_service(data)
    if usb:
        engine = rows[ENGINE]
        name = engine['artifact']['name']
        (out/name).write_bytes(verified(engine, usb))
        engine['artifact']['url'] = name
    info = service['artifact']
    (out/info['name']).write_bytes(data)
    info.update(size=len(data),sha256=hashlib.sha256(data).hexdigest(),
                url=base+info['name'].replace('@','%40') if base else info['name'])
    return app
