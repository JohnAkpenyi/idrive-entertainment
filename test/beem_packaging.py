"""Run offline with python3 test/beem_packaging.py. Uses inert fixtures only."""
import hashlib
import io
import json
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root/'tools'))
import beem
import build


class CatalogTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.usb = Path(self.temp.name)
        self.out = self.usb/'out'
        self.out.mkdir()
        self.catalog = json.loads((root/'tools/upstream.json').read_text())
        self.rows = {c['id']:c for c in self.catalog['components']}
        for key in [beem.SERVICE, beem.ENGINE, beem.CDM]:
            item = self.rows[key]
            a = item['artifact']
            manifest = dict(id=key,requires=item['requires'],files=[{'path':'build-provenance.json'}])
            with tarfile.open(self.usb/a['name'],'w:gz') as f:
                for name,data in [('component.json',manifest),('files/build-provenance.json',{'beemNet':{'widevineVersion':'test'}})]:
                    raw = json.dumps(data).encode()
                    header = tarfile.TarInfo(name)
                    header.size = len(raw)
                    f.addfile(header,io.BytesIO(raw))
            data = (self.usb/a['name']).read_bytes()
            a.update(size=len(data),sha256=hashlib.sha256(data).hexdigest())
        self.component = self.usb/self.rows[beem.CDM]['artifact']['name']

    def test_usb_youtube_dependency_preserves_browser_requirements(self):
        app=self.rows['mgu_browser']
        previous=dict(app['requires'])
        self.assertNotIn('entertainment-yt',previous)
        self.catalog['components'].append(dict(id='entertainment-yt',version='0.1.0',optional=True))
        build.require_native(self.catalog)
        self.assertEqual(app['requires'],{**previous,'entertainment-yt':'0.1.0'})

    def test_default_skips_even_present_component(self):
        app = beem.prepare(self.catalog,self.out,self.usb,'')
        self.assertFalse((self.out/self.component.name).exists())
        self.assertNotIn(beem.CDM,app['requires'])
        # The component stays listed as an optional, vendor-pinned tool.
        row=self.rows[beem.CDM]
        self.assertIn(beem.CDM,[r['id'] for r in self.catalog['components']])
        self.assertTrue(row.get('optional'))
        self.assertEqual(row['artifact']['url'],'https://github.com/waliworld/Beem-Net/releases/download/catalog/'+'beem-net-cdm@1.0.0.tgz')
        service=self.rows[beem.SERVICE]
        with tarfile.open(self.out/service['artifact']['name']) as package:
            self.assertEqual(json.load(package.extractfile('component.json'))['requires'],service['requires'])
            self.assertNotIn(beem.CDM,service['requires'])

    def test_authorised_usb_preserves_original_packages(self):
        app = beem.prepare(self.catalog,self.out,self.usb,'',True)
        for row in self.catalog['components']:
            if row is app:
                continue
            name=row['artifact']['name']
            self.assertEqual((self.out/name).read_bytes(),(self.usb/name).read_bytes())
            self.assertEqual(row['artifact']['url'],name)
        for row in (app,self.rows[beem.SERVICE]):
            self.assertEqual(row['requires'][beem.CDM],self.rows[beem.CDM]['version'])

    def test_wrong_checksum_and_release_destination_rejected(self):
        with self.assertRaises(ValueError):
            beem.prepare(self.catalog,self.out,None,'https://example.invalid/',True)
        self.component.write_bytes(b'invalid')
        with self.assertRaises(ValueError):
            beem.prepare(self.catalog,self.out,self.usb,'',True)
        self.assertFalse(any(self.out.iterdir()))

if __name__=='__main__':
    unittest.main()
