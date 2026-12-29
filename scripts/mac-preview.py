"""Cross-package the two macOS development bundles from a fresh Electron ASAR.
Run npm run package:mac-preview after caching the pinned upstream Darwin ZIPs.
"""
import hashlib
import json
import plistlib
import struct
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

electron = Path('node_modules/electron')
runtime = json.loads((electron / 'package.json').read_bytes())['version']
version = json.loads(Path('package.json').read_bytes())['version']
checks = json.loads((electron / 'checksums.json').read_bytes())
source = Path('release/preview/win-unpacked/resources')
asar = source / 'app.asar'
unpacked = source / 'app.asar.unpacked'
png = Path('dist/icon.png').read_bytes()
icon = b'icns' + struct.pack('>I', len(png)+16) + b'ic09' + struct.pack('>I', len(png)+8) + png
base = 'Gnode.app/Contents/'
resources = base + 'Resources/'

def add(out, name, data, mode=0o644):
    info = ZipInfo(name)
    info.create_system = 3
    info.external_attr = (0o100000 | mode) << 16
    out.writestr(info, data, compress_type=ZIP_DEFLATED)

for arch in ['arm64', 'x64']:
    filename = f'electron-v{runtime}-darwin-{arch}.zip'
    src = Path('.cache') / filename
    with src.open('rb') as stream:
        if hashlib.file_digest(stream, 'sha256').hexdigest() != checks[filename]:
            raise ValueError('Unexpected Electron runtime')
    path = source.parents[1] / f'Gnode-macOS-{arch}-preview.zip'
    with ZipFile(src) as template, ZipFile(path, 'w', compression=ZIP_DEFLATED, compresslevel=3) as output:
        for entry in template.infolist():
            name = entry.filename.replace('Electron.app/', 'Gnode.app/', 1)
            if name.startswith(base + '_CodeSignature/') or name in (resources+'default_app.asar',resources+'electron.icns'):
                continue
            data = template.read(entry)
            if name == base + 'Info.plist':
                info = plistlib.loads(data)
                info.pop('ElectronAsarIntegrity',None)
                info.update(CFBundleDisplayName='Gnode',CFBundleName='Gnode',CFBundleIdentifier='org.gnode.desktop',
                            CFBundleVersion=version,CFBundleShortVersionString=version,
                            NSMicrophoneUsageDescription='Speak in Gnode calls and record voice messages.',
                            NSCameraUsageDescription='Share video in calls and scan QR codes.',
                            CFBundleURLTypes=[dict(CFBundleURLName='Gnode invitations', CFBundleURLSchemes=['gnode'])])
                data = plistlib.dumps(info)
            entry.filename = name
            output.writestr(entry,data)
        add(output,resources+'electron.icns',icon)
        add(output,resources+'app.asar',asar.read_bytes())
        for file in unpacked.rglob('*'):
            if not file.is_file(): continue
            rel = file.relative_to(source).as_posix()
            if '/prebuilds/' in rel and f'/darwin-{arch}/' not in rel: continue
            add(output,resources+rel,file.read_bytes(),0o755 if file.suffix=='.node' else 0o644)
        add(output,'Prepare Gnode.command',Path('scripts/sign-preview.sh').read_bytes().replace(b'\r\n',b'\n'),0o755)
    with ZipFile(path) as test:
        assert test.testzip() is None
        assert test.read(resources+'app.asar')==asar.read_bytes()
        assert plistlib.loads(test.read(base+'Info.plist'))['CFBundleIdentifier']=='org.gnode.desktop'
        for dep in ['sodium-native','udx-native']:
            assert any(f'/{dep}/prebuilds/darwin-{arch}/' in n and n.endswith('.node') for n in test.namelist())
        assert test.getinfo(base+'MacOS/Electron').external_attr >> 16 & 0o111
    print('Verified',path)
