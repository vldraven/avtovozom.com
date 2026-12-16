"""Add garage to the exact running image. Preserve source, secrets, media and old images."""
import argparse
import hashlib
import json
import re
import shutil
import subprocess
import time
import urllib.request
import urllib.error
from pathlib import Path

CONTAINER = 'avtovozom_backend'

def run(args, *, capture=True):
    result = subprocess.run(args, capture_output=capture, text=True)
    if result.returncode:
        # Docker/Compose may include environment values in diagnostic output.
        raise RuntimeError('Command failed: ' + ' '.join(args[:3]) + ', exit ' + str(result.returncode))
    return result.stdout.strip() if capture else ''

def safe_directory(value):
    path = Path(value)
    assert path.is_absolute() and len(path.parts) >= 3
    assert path.resolve() == path, 'Do not follow a deployment symlink'
    for component in [path, *path.parents]:
        assert not component.is_symlink(), 'Do not follow deployment symlinks'
    assert path.is_dir()
    return path

def active_hashes():
    code = "import hashlib,json;from pathlib import Path;print(json.dumps({n:hashlib.sha256((Path('/app/app')/n).read_bytes()).hexdigest() if (Path('/app/app')/n).is_file() else None for n in ['main.py','schemas.py','garage.py']}))"
    return json.loads(run(['docker','exec',CONTAINER,'python','-c',code]))

def health():
    try:
        with urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4) as response:
            assert response.status == 200
        with urllib.request.urlopen('http://127.0.0.1:8000/openapi.json', timeout=5) as response:
            paths = json.load(response)['paths']
        if not all(p in paths for p in ('/garage', '/garage/profile/avatar', '/garage/vehicles', '/staff/garage', '/cars', '/auth/login')):
            return False
        try:
            urllib.request.urlopen('http://127.0.0.1:8000/garage', timeout=4).close()
        except urllib.error.HTTPError as exc:
            return exc.code == 401
        return False
    except Exception:
        return False

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--project',required=True)
    parser.add_argument('--phase',choices=['prepare','activate'],default='prepare')
    args = parser.parse_args()
    project = safe_directory(args.project)
    folder = safe_directory(str(Path(__file__).resolve().parent))
    assert folder.is_relative_to(project/'.releases/garage')
    manifest = json.loads((folder/'manifest.json').read_text())
    sha = manifest['commit']
    assert re.fullmatch('[a-f0-9]{40}',sha)
    assert folder.name == sha
    for name, expected in manifest['new'].items():
        file = folder/name
        assert not file.is_symlink() and hashlib.sha256(file.read_bytes()).hexdigest() == expected
    old = json.loads(run(['docker','inspect',CONTAINER]))[0]
    labels = old['Config']['Labels']
    assert Path(labels['com.docker.compose.project.working_dir']).resolve() == project
    compose_project = labels['com.docker.compose.project']
    assert re.fullmatch('[a-z0-9][a-z0-9_-]*',compose_project)
    actual = active_hashes()
    if actual == manifest['new'] and health():
        print(json.dumps({'status':'already-active','commit':sha}))
        return
    assert actual['main.py'] == manifest['base']['main.py'], 'Running main.py changed; preserve that version and review the patch'
    assert actual['schemas.py'] == manifest['base']['schemas.py'], 'Running schemas.py changed; preserve it and review the patch'
    assert actual['garage.py'] is None, 'Preserve a pre-existing garage module'
    assert shutil.disk_usage(project).free >= 2 * 1024**3, 'Insufficient space; do not clean protected files'
    compose = project/'docker-compose.prod.yml'
    assert compose.is_file() and not compose.is_symlink()
    before = 'avtovozom-backend:before-garage-' + sha[:12]
    image = 'avtovozom-backend:garage-' + sha[:12]
    volume = compose_project + '_garage_private'
    assert run(['docker','volume','inspect','--format','{{.Name}}',volume]) == volume, 'Expected existing garage volume'
    run(['docker','image','tag',old['Image'],before])
    run(['docker','build','--pull=false','--build-arg','BASE_IMAGE='+before,'-t',image,str(folder)])
    # Run the real ASGI mount test with no service network, credentials, host volumes or live DB.
    smoke = (folder/'test_garage_mount.py').read_text() + """
from app.main import app, get_current_user
from app.db import Base, engine, get_db
from types import SimpleNamespace
GarageMount('test_production_routes_require_login').debug()
assert engine.url.drivername == 'sqlite'
Base.metadata.create_all(engine, tables=[t for name,t in Base.metadata.tables.items() if name.startswith('garage_')])
assert len([p for p in app.openapi()['paths'] if 'garage' in p]) == 12
app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=1)
client = TestClient(app)
response = client.get('/garage')
assert response.status_code == 200 and response.json() == {'vehicles': [], 'avatar_url': None}
client.close()
"""
    run(['docker','run','--rm','--read-only','--network','none','--cap-drop','ALL',
         '--tmpfs','/tmp:rw,noexec,nosuid,size=64m','--memory','512m',
         '-e','POSTGRES_HOST=','-e','DATABASE_URL=sqlite:////tmp/isolated.sqlite',
         '-e','MEDIA_ROOT=/tmp/media','-e','GARAGE_PRIVATE_ROOT=/tmp/garage',
         image,'python','-B','-c',smoke])
    print('Validated 12 garage routes, anonymous 401, synthetic account 200 and existing private volume')
    overlay = {'services':{'backend':{'image':image,'environment':{'GARAGE_PRIVATE_ROOT':'/app/private-garage'},'volumes':['garage_private:/app/private-garage']}},'volumes':{'garage_private':{'name':compose_project+'_garage_private'}}}
    overlay_path = folder/'compose.garage.json'
    overlay_path.write_text(json.dumps(overlay,indent=2))
    command = ['docker','compose','--project-directory',str(project),'-p',compose_project,'-f',str(compose),'-f',str(overlay_path)]
    run(command+['config','--services'])
    receipt = {'commit':sha,'oldImage':old['Image'],'oldImageTag':before,'newImageTag':image,'overlay':str(overlay_path),'sourceFilesModified':False,'secretsModified':False,'activated':False}
    receipt_path = folder/'release-receipt.json'
    if receipt_path.exists():
        prior = json.loads(receipt_path.read_text())
        assert not prior.get('activated'), 'Keep the completed release evidence'
    receipt_path.write_text(json.dumps(receipt,indent=2))
    if args.phase == 'prepare':
        print(json.dumps({'status':'prepared','commit':sha,'newImageTag':image,'sourceFilesModified':False}))
        return
    # Recheck immediately before changing the running service.
    assert active_hashes() == actual, 'Backend changed after preflight; stop'
    assert run(['docker','inspect','--format','{{.Id}}',CONTAINER]) == old['Id']
    try:
        run(command+['up','-d','--no-deps','--no-build','--pull','never','backend'])
        for _ in range(36):
            if health():
                receipt['activated'] = True
                receipt_path.write_text(json.dumps(receipt,indent=2))
                print(json.dumps({'status':'active','commit':sha,'health':'ok','sourceFilesModified':False}))
                return
            time.sleep(3)
        raise RuntimeError('New backend did not pass health and OpenAPI checks')
    except Exception:
        overlay['services']['backend']['image'] = before
        rollback = folder/'compose.rollback.json'
        rollback.write_text(json.dumps(overlay,indent=2))
        run(command[:-1]+[str(rollback),'up','-d','--no-deps','--no-build','--pull','never','backend'])
        receipt['rolledBack'] = True
        receipt_path.write_text(json.dumps(receipt,indent=2))
        raise

if __name__=='__main__':
    main()
