"""Build and check the exact npm payload without installing dependencies."""
import json
import os
from pathlib import Path
import subprocess
import tarfile
import tempfile


def require(ok, message):
    if not ok:
        raise ValueError(message)


def main():
    root = Path(__file__).resolve().parents[2]
    os.chdir(root)
    npm = 'npm.cmd' if os.name == 'nt' else 'npm'
    subprocess.run(['git', 'rev-parse', 'HEAD', 'HEAD^{tree}'], check=True)
    subprocess.run(['node', '--version'], check=True)
    subprocess.run([npm, '--version'], check=True)

    meta = json.loads(Path('package.json').read_bytes())
    require(meta['name'] == 'poi-plugin-request-verifier', 'Unexpected package name')
    require(meta.get('private', False) is False, 'Stable package must be publishable')
    require(meta['publishConfig'] == {'access': 'public', 'registry': 'https://registry.npmjs.org/'}, 'Unexpected publish target')
    require(meta['poiPlugin']['id'] == meta['name'], 'Plugin ID must match its package name')
    require(meta['license'] == 'MIT', 'Review the package license')
    expected = {'package.json', *meta['files']}
    required = {'LICENSE', 'README.md', 'README.en.md', 'README.zh-CN.md', 'CHANGELOG.md',
                'NOTICE.md', 'ACKNOWLEDGEMENTS.md', 'index.cjs'}
    require(required <= expected and meta['main'] == 'index.cjs', 'Missing entry point or docs')
    tracked = subprocess.check_output(['git', 'ls-files', '-z']).decode().split('\0')
    generated = {str(f.with_suffix('.cjs').as_posix()) for f in Path('views').glob('*.jsx') if f.as_posix() in tracked}
    require(expected <= set(tracked) | generated, 'All packaged files must be tracked')
    for name in expected:
        require(not name.startswith('.') and '..' not in Path(name).parts, name)
        require(Path(name).is_file() and not Path(name).is_symlink(), name)

    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run([npm, 'pack', '--offline', '--ignore-scripts', '--silent',
                        '--pack-destination', tmp], check=True)
        archive, = Path(tmp).glob('*.tgz')
        with tarfile.open(archive) as tar:
            members = tar.getmembers()
            names = {m.name for m in members}
            require(len(members) == len(names), 'Duplicate package entry')
            require(names == {'package/' + n for n in expected}, 'Package differs from files list')
            for member in members:
                require(member.isfile(), member.name)
                name = member.name[len('package/'):]
                data = tar.extractfile(member).read()
                require(data == Path(name).read_bytes(), f'Content changed in {name}')
                dest = Path(tmp, 'payload', name)
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(data)
                if name.endswith('.json'):
                    json.loads(data)
                elif name.endswith('.cjs'):
                    subprocess.run(['node', '--check', dest], check=True)
        print(f'Checked {len(names)} packaged files', flush=True)
        subprocess.run(['node', root / '.github/ci/smoke.cjs'], cwd=Path(tmp, 'payload'), check=True)


if __name__ == '__main__':
    main()
