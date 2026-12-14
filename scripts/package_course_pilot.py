"""Раздача AI Frontier из трёх распакованных лабораторий или рабочих каталогов."""

from pathlib import Path, PurePosixPath
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile

from build_course_handout import OUT, ROOT, build, course_roots

INVENTORY = Path(__file__).with_name('course-inventory.txt')


def entries(folders, inventory=INVENTORY):
    """Список этой редакции исключает случайные файлы читателя и локальные прогоны."""
    seen = set()
    for line in inventory.read_text(encoding='utf-8').splitlines():
        if not line or line.startswith('#'):
            continue
        name = PurePosixPath(line)
        if (name.is_absolute() or len(name.parts) < 2 or '..' in name.parts
                or name.parts[0] not in folders or name in seen or chr(92) in line):
            raise ValueError(f'Недопустимый путь в списке комплекта: {line}')
        seen.add(name)
        root = folders[name.parts[0]]
        file = root.joinpath(*name.parts[1:])
        if file.is_symlink() or not file.is_file() or not file.resolve().is_relative_to(root.resolve()):
            raise FileNotFoundError(f'Для этой редакции нужен файл {line}. Распакуйте три полных комплекта рядом.')
        yield name.as_posix(), file
    for folder in folders:
        if PurePosixPath(folder, 'package.json') not in seen:
            raise ValueError(f'Пропущен пакет {folder}')


def package_engineer(rag_root: Path, agents_root: Path) -> Path:
    folders = {'llm-manual-lab': ROOT, 'rag-manual-lab': rag_root, 'agents-manual-lab': agents_root}
    selected = list(entries(folders))
    OUT.parent.mkdir(exist_ok=True)
    archive = OUT.parent / 'AI-Frontier-инженер.zip'
    with TemporaryDirectory(dir=archive.parent) as tmp:
        candidate = Path(tmp) / archive.name
        with ZipFile(candidate, 'w', compression=ZIP_DEFLATED, compresslevel=6) as output:
            output.writestr('СТАРТ.md', '# Практикум AI Frontier\n\n'
                            '[Карта маршрута](llm-manual-lab/docs/series-route.md)\n\n'
                            'Это занятие со счётом поставщика. В комплект входят три полные лаборатории '
                            'с ответами. Для независимой защиты берите отдельные выдачи. Нужен Node.js 24.\n')
            for name, file in selected:
                if name in ('llm-manual-lab/docs/series-route.md', 'llm-manual-lab/docs/series-index.md'):
                    content = file.read_text(encoding='utf-8')
                    for sibling in ('rag-manual-lab', 'agents-manual-lab'):
                        content = content.replace(f'https://github.com/ilyautov/{sibling}/blob/main/',
                                                  f'../../{sibling}/')
                    output.writestr(name, content)
                else:
                    output.write(file, name)
        with ZipFile(candidate) as check:
            if check.testzip() or len(check.namelist()) != 1 + len(selected):
                raise ValueError('Повреждён архив раздачи')
            check.extractall(tmp)
        for folder in folders:
            print(f'Проверяю {folder}', flush=True)
            subprocess.run(['npm', 'test'], cwd=Path(tmp) / folder, check=True)
        candidate.replace(archive)
    return archive


if __name__ == '__main__':
    roots = course_roots()
    page = build(*roots)
    packed = package_engineer(*roots)
    OUT.write_text(page, encoding='utf-8')
    print(OUT)
    print(packed)
