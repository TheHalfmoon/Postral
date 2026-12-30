"""Bundle only the allowlisted files and create a reproducible ZIP archive."""
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys
import zipfile

here = Path(__file__).resolve().parent
root = here.parent.parent
out = here / 'dist'
archive = Path(sys.argv[1] if len(sys.argv) > 1 else Path(os.getenv('POSTRAL_WORK', root/'.postral-work'))/'Postral-Draft.zip').resolve()
archive.parent.mkdir(parents=True, exist_ok=True)
out.mkdir(exist_ok=True)
assets = [here / f for f in ('manifest.json', 'popup.css', 'popup.html')]
assets += [root / 'prototype' / f for f in ('icon.svg', 'NOTICES.txt')]
assets.append(root / 'native/icons/icon.png')
names = sorted([f.name for f in assets] + ['popup.js'])
if any(f.name not in names or f.is_symlink() for f in out.iterdir()):
    sys.exit('Unexpected file in dist. Use a clean build directory.')
for asset in assets:
    shutil.copyfile(asset, out / asset.name)
deps = Path(os.getenv('POSTRAL_UI_DEPS', root/'prototype')).resolve() / 'node_modules'
subprocess.run(['node', '-e', """
const deps = process.argv[1]
const bundler = require(deps + '/esbuild')
const result = bundler.buildSync({
  entryPoints:['popup.js'], outfile:'dist/popup.js', bundle:true,
  minify:true, target:'chrome112', nodePaths:[deps], metafile:true
})
for (const file of ['prototype/count.length.ts', 'twitter-text/']) {
  if (!Object.keys(result.metafile.inputs).some(k=>k.includes(file))) throw Error(file)
}
""", str(deps)], cwd=here, check=True)
with zipfile.ZipFile(archive, 'w') as z:
    for name in names:
        info = zipfile.ZipInfo(name)
        info.create_system = 3
        info.external_attr = 0o100644 << 16
        z.writestr(info, (out / name).read_bytes())
with zipfile.ZipFile(archive) as z:
    assert z.testzip() is None
    assert z.namelist() == names
print(archive, archive.stat().st_size, hashlib.sha256(archive.read_bytes()).hexdigest())
