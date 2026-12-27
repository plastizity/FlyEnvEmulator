from pathlib import Path
import re
src=Path('Planet-Flight-Offline.html').read_text('utf8')
modules=re.search(r'<script type="importmap">.*?</script>',src,re.S)[0]
lic=Path('vendor/THREE-LICENSE.txt').read_text('utf8')
Path('plate.html').write_text(Path('gallery.src.html').read_text('utf-8-sig').replace('<!--MODULES-->','<!--'+lic+'-->'+modules),'utf8')
