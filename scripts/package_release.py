"""Create the small reader/lab archive; Git history stays in the repository."""

from pathlib import Path
import json
import sys
import zipfile


ROOT = Path(__file__).resolve().parents[1]
DEFAULT = ROOT / 'dist' / 'llm-manual-lab.zip'
target = Path(sys.argv[1]).expanduser().resolve() if len(sys.argv) > 1 else DEFAULT


def release_files():
    """Package only the reviewed volume I inventory, even outside a Git checkout."""
    inventory = ROOT / 'scripts' / 'course-inventory.txt'
    seen = set()
    for line in inventory.read_text(encoding='utf-8').splitlines():
        if not line.startswith('llm-manual-lab/'):
            continue
        rel = Path(line.removeprefix('llm-manual-lab/'))
        path = ROOT / rel
        if (rel.is_absolute() or '..' in rel.parts or rel in seen or chr(92) in line
                or path.resolve() != path or not path.is_file()):
            raise ValueError(f'Invalid volume I inventory entry: {line}')
        seen.add(rel)
        yield path
    if Path('package.json') not in seen:
        raise ValueError('Missing volume I package.json in course-inventory.txt')


files = list(release_files())
target.parent.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(target, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
    for path in files:
        archive.write(path, 'llm-manual-lab/' + path.relative_to(ROOT).as_posix())

with zipfile.ZipFile(target) as archive:
    assert archive.testzip() is None
    assert len(archive.namelist()) == len(files)
    assert not any('/.git/' in name for name in archive.namelist())

print(json.dumps({'archive': str(target), 'files': len(files),
                  'bytes': target.stat().st_size}, ensure_ascii=False))
